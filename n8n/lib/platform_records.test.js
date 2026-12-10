// Run: node --test n8n/lib/platform_records.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { readContractInput, planTeam, planProduct, queueOperations, logGroupGrants, contractResult, platformContextSql, runnerLoadSql, recordOperationResults } = require('./platform_records.js');

const teamPayload = { area: 'Corporate Functions', subgroup: 'Zz Probe', purpose: 'Test', memberMode: 'replace', dataLeader: 'ann_lee@cargill.com', dataOwner: 'bo_kim@cargill.com', architect: 'cy_ng@cargill.com', dataEngineers: 'di_ox@cargill.com', dataConsumers: '', dataAnalysts: '' };
const inp = (kind, payload, extra) => readContractInput(Object.assign({ submissionId: 'sub-1', kind, teamName: 'CORP_ZZ_PROBE', targetPlatform: 'AWS', payload: JSON.stringify(payload), naming: '{}', reviewer: 'Rev_Iewer@cargill.com' }, extra || {}));

test('contract input is parsed and normalised', () => {
  const i = inp('TEAM', teamPayload, { dryRun: 'true' });
  assert.equal(i.platform, 'AWS');
  assert.equal(i.reviewer, 'rev_iewer@cargill.com');
  assert.equal(i.payload.subgroup, 'Zz Probe');
  assert.equal(i.dryRun, true);
});

test('new team writes TEAM with its platform, members, request and audit', () => {
  const p = planTeam(inp('TEAM', teamPayload), {});
  assert.equal(p.valid, true, JSON.stringify(p.errors));
  assert.equal(p.mode, 'NEW');
  assert.equal(p.roster.length, 4);
  assert.match(p.sql[0], /'AWS' AS TARGET_PLATFORM/);
  assert.ok(p.sql.some(s => /AUDIT_EVENT/.test(s) && /TEAM_CREATED/.test(s)));
});

test('a team keeps its primary warehouse', () => {
  const p = planTeam(inp('TEAM', teamPayload), { TEAM_JSON: JSON.stringify({ id: 't1', platform: 'SNOWFLAKE', areaCode: 'CORP' }) });
  assert.equal(p.valid, false);
  assert.match(p.errors.join(' '), /keeps its primary warehouse/);
});

test('append keeps current members and replaces only the singles given', () => {
  const ctx = { TEAM_JSON: JSON.stringify({ id: 't1', platform: 'AWS', areaCode: 'CORP', purpose: 'x' }), MEMBERS_JSON: JSON.stringify([{ email: 'ann_lee@cargill.com', role: 'DATA_LEADER' }, { email: 'eve_po@cargill.com', role: 'DATA_CONSUMER' }]) };
  const p = planTeam(inp('TEAM', { memberMode: 'append', dataConsumers: 'fay_qu@cargill.com' }), ctx);
  assert.equal(p.valid, true, JSON.stringify(p.errors));
  assert.equal(p.mode, 'APPEND');
  assert.deepEqual(p.roster.map(m => m.email).sort(), ['ann_lee@cargill.com', 'eve_po@cargill.com', 'fay_qu@cargill.com']);
});

test('product: Confidential waits for the Data Owner; team must be on the platform', () => {
  const payload = { teamName: 'CORP_ZZ_PROBE', displayName: 'Incident Metrics', description: 'd', productOwner: 'ann_lee@cargill.com', classification: 'confidential', dataLayers: 'curated', sources: JSON.stringify([{ system: 'sap', instance: 'tcf', cdp: true }]) };
  const ctx = { TEAM_JSON: JSON.stringify({ id: 't1', platform: 'AWS', areaCode: 'CORP' }) };
  const p = planProduct(inp('PRODUCT', payload), ctx);
  assert.equal(p.valid, true, JSON.stringify(p.errors));
  assert.equal(p.approval, 'PENDING_APPROVAL');
  assert.equal(p.productName, 'CORP_ZZ_PROBE__INCIDENT_METRICS');
  assert.equal(contractResult('PRODUCT', p).status, 'pending_classification_approval');
  const wrong = planProduct(inp('PRODUCT', payload), { TEAM_JSON: JSON.stringify({ id: 't1', platform: 'DATABRICKS', areaCode: 'CORP' }) });
  assert.equal(wrong.valid, false);
});

test('operations queue and grant log refuse Proc identities for people', () => {
  const q = queueOperations('AWS', [{ stage: 'SBX', action: 'create_team_env', target: 'corp_zz_probe_snd_wg', spec: { a: "it's" } }], { teamId: 't1', submissionId: 's', requestId: 'r' });
  assert.equal(q.sql.length, 2);
  assert.match(q.sql[0], /it''s/);
  assert.throws(() => logGroupGrants('AWS', [{ group: 'CORP_SND_PROCDATAENGINEER', email: 'a_b@cargill.com', level: 'X', stage: 'SBX' }], { teamId: 't1' }), /Proc identity/);
  assert.match(logGroupGrants('AWS', [{ group: 'CORP_ZZ_PROBE_SND_DATACONSUMER', email: 'a_b@cargill.com', level: 'DATACONSUMER', stage: 'SBX' }], { teamId: 't1' })[0], /'PENDING', 'AWS'/);
});

test('context SQL strips unsafe characters from the team name', () => {
  assert.doesNotMatch(platformContextSql("X'; DROP TABLE T; --"), /DROP TABLE T;/);
});

test('runner runs only READY stages, approved products, and when enabled', () => {
  const q = runnerLoadSql('AWS');
  assert.match(q, /e.STATUS = 'READY'/);
  assert.match(q, /APPROVAL_STATUS IN \('AUTO_APPROVED', 'APPROVED'\)/);
  assert.match(q, /AWS_RUNNER_ENABLED/);
  assert.doesNotMatch(q, /ENV_STAGE IN/);
  assert.match(runnerLoadSql('DATABRICKS', 5, ['SBX']), /o.ENV_STAGE IN \('SBX'\)/);
  assert.match(q, /STARTSWITH\(c.CONFIG_KEY, 'AWS_'\)/);
});

test('runner records success, failure and Proc grants, and refuses grants to people', () => {
  const ops = [{ OP_ID: 'o1', TEAM_ID: 't1', REQUEST_ID: 'r1', ENV_STAGE: 'SBX', ACTION: 'create_team_env', TARGET: 'wg' }, { OP_ID: 'o2', TEAM_ID: 't1', REQUEST_ID: 'r1', ENV_STAGE: 'SBX', ACTION: 'create_product_env', TARGET: 'db' }];
  const r = recordOperationResults('AWS', ops, [{ result: { ok: true, changed: ['wg'], grants: [{ principal: 'corp_snd_procdataengineer', resource: 'db', permissions: ['ALL'] }] } }, { error: { message: 'boom' } }]);
  assert.deepEqual(r.summary.map(s => s.ok), [true, false]);
  assert.ok(r.sql.some(s => /ACCESS_GRANT_LOG/.test(s) && /'GRANTED', 'AWS'/.test(s)));
  assert.ok(r.sql.some(s => /PLATFORM_OP_FAILED/.test(s) && /boom/.test(s)));
  assert.throws(() => recordOperationResults('AWS', ops.slice(0, 1), [{ ok: true, grants: [{ principal: 'ann_lee@cargill.com', resource: 'db' }] }]), /to a person/);
  assert.match(recordOperationResults('DATABRICKS', ops.slice(0, 1), [{ ok: true, grants: [{ principal: 'CORP_ZZ_DEV_DATACONSUMER', resource: 'c.s', permissions: ['SELECT'] }] }]).sql.join(' '), /Persona group grant/);
});
