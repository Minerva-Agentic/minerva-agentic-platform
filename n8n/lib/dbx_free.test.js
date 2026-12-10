// Run: node --test n8n/lib/dbx_free.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveDbxNames, resolveDbxTeamNames, buildDbxEnvDdl } = require('./naming_dbx.js');
const { freeEditionCalls, summarizeFreeEdition } = require('./dbx_free.js');

const names = resolveDbxNames({ team: 'CORP_ZZ', owningEntity: 'corp_zz', product: 'incident_metrics', dataLayers: ['curated', 'serving'], servingPurpose: 'bi', sources: [{ system: 'sap', instance: 'tcf', cdp: true }] });
const e = names.environments.SBX;
const productOp = { stage: 'SBX', action: 'create_product_env', spec: { dataEnv: 'snd', catalog: e.compute.catalog, lakehouseCatalog: e.lakehouse.catalog, calls: buildDbxEnvDdl(names, 'SBX', { classification: 'Internal' }, null, null) } };

test('product: managed locations, owners, Proc grants and APIs are left out; lakehouse catalog created first', () => {
  const { calls, skipped } = freeEditionCalls(productOp);
  assert.match(calls[0].sql, /^CREATE CATALOG IF NOT EXISTS lh_snd /);
  assert.ok(calls.every(c => !/MANAGED LOCATION|OWNER TO|_proc/.test(c.sql)), calls.map(c => c.sql).join('\n'));
  assert.ok(calls.some(c => c.sql.startsWith('CREATE CATALOG IF NOT EXISTS corp_zz_incident_metrics_snd')));
  assert.ok(calls.some(c => c.sql.startsWith('CREATE SCHEMA IF NOT EXISTS corp_zz_incident_metrics_snd.curated')));
  assert.ok(calls.some(c => c.sql.startsWith('CREATE SCHEMA IF NOT EXISTS lh_snd.cdp_sap_tcf')));
  assert.equal(skipped.length, 4);
});

test('team: nothing to run in Free Edition, and it says why', () => {
  const t = resolveDbxTeamNames('CORP_ZZ', 'corp_zz', 'SBX');
  const r = freeEditionCalls({ stage: 'SBX', action: 'create_team_env', spec: { warehouse: t.warehouse, servicePrincipals: t.servicePrincipals } });
  assert.equal(r.calls.length, 0);
  assert.match(r.skipped.join(' '), /corp_zz_snd_wh/);
});

test('only the sandbox', () => {
  assert.throws(() => freeEditionCalls(Object.assign({}, productOp, { stage: 'DEV' })), /sandbox only/);
});

test('summary: a failed statement fails the operation, a failed tag does not', () => {
  const ops = [{ OP_ID: 'a' }, { OP_ID: 'b' }];
  const rows = [{ opId: 'a', sql: 'CREATE CATALOG x' }, { opId: 'a', sql: 'ALTER CATALOG x SET TAGS', bestEffort: true, error: 'no' }, { opId: 'b', sql: 'CREATE SCHEMA y', error: 'PERMISSION_DENIED' }];
  const [ra, rb] = summarizeFreeEdition(ops, rows, { a: ['x'] });
  assert.equal(ra.ok, true);
  assert.equal(ra.unchanged.length, 2);
  assert.equal(rb.ok, false);
  assert.match(rb.error, /PERMISSION_DENIED/);
});
