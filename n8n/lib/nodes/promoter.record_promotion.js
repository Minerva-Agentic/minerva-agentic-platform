// Minerva – Environment Promoter › Record Promotion
// PROMOTION_EVENT, AUDIT_EVENT, CHANGE_REQUEST (OC-12) and ACCESS_GRANT_LOG (OC-06).
// Tag statements are best effort (warnings).
const req = $('Promotion Request').first().json;
const planned = $('Plan Promotion').all().map(i => i.json);
const res = $input.all().map(i => i.json);
const p0 = planned[0];
const esc = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''");
const errors = [], warnings = [];
const grantFail = {};
planned.forEach((x, i) => {
  const e = res[i] && res[i].error;
  if (!e) return;
  const msg = String(e.message || e.description || e).slice(0, 300);
  if (/already exists/i.test(msg)) return;
  if (x.kind === 'member') { warnings.push({ email: x.email, error: msg }); grantFail[i] = msg; } else if (x.kind === 'tag') warnings.push({ sql: x.sql.slice(0, 120), error: msg }); else errors.push({ sql: x.sql.slice(0, 200), error: msg });
});
if (!p0.valid) errors.push({ error: p0.reason });
const ok = p0.valid && errors.length === 0;
const T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const approver = String(req.approverEmail || '').toLowerCase();
const trig = String(req.triggerType || 'HUMAN_APPROVAL').toUpperCase();
const status = { DEV: 'IN_DEV', UAT: 'IN_UAT', PROD: 'LIVE' }[p0.toEnv] || 'PROMOTED';
const table = p0.type === 'PRODUCT' ? 'DATA_PRODUCT' : 'TEAM';
const key = p0.type === 'PRODUCT' ? 'PRODUCT_ID' : 'TEAM_ID';
const out = [];
if (ok) out.push('UPDATE ' + T + table + " SET ENV_STAGE = '" + p0.toEnv + "', STAGE_STATUS = '" + status + "', STAGE_UPDATED_AT = CURRENT_TIMESTAMP() WHERE " + key + " = '" + esc(p0.objectId) + "'");
out.push('INSERT INTO ' + T + "PROMOTION_EVENT (OBJECT_TYPE, OBJECT_ID, OBJECT_NAME, TEAM_ID, FROM_ENV, TO_ENV, EVENT_TYPE, TRIGGER_TYPE, APPROVER_EMAIL, GATE_IDS, SNOWFLAKE_OBJECTS, ERRORS, EVENT_AT) SELECT '" + esc(p0.type) + "', '" + esc(p0.objectId || req.objectId) + "', '" + esc(p0.objectName) + "', '" + esc(p0.teamId) + "', '" + esc(p0.fromEnv) + "', '" + esc(p0.toEnv) + "', '" + (ok ? 'PROMOTED' : 'PROMOTION_FAILED') + "', '" + esc(trig) + "', '" + esc(approver) + "', '" + esc(req.gateIds || '') + "', PARSE_JSON('" + esc(p0.objects || '{}') + "'), PARSE_JSON('" + esc(JSON.stringify({ errors, warnings })) + "'), CURRENT_TIMESTAMP()");
if (p0.teamId) out.push('INSERT INTO ' + T + "AUDIT_EVENT (TEAM_ID, EVENT_TYPE, ACTOR, DETAILS, SOURCE) SELECT '" + esc(p0.teamId) + "', '" + (ok ? 'ENV_PROMOTED' : 'ENV_PROMOTION_FAILED') + "', '" + esc(approver || 'promoter') + "', PARSE_JSON('" + esc(JSON.stringify({ object: p0.objectName, type: p0.type, from: p0.fromEnv, to: p0.toEnv, trigger: trig, gateIds: req.gateIds || '', errors, warnings })) + "'), 'AGENT'");
// Change record (ServiceNow stand-in, OC-12)
const hex = n => { let s = ''; for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 16).toString(16); return s; };
const changeId = hex(8) + '-' + hex(4) + '-4' + hex(3) + '-a' + hex(3) + '-' + hex(12);
const chgType = trig === 'EMERGENCY' ? 'EMERGENCY' : (p0.toEnv === 'DEV' ? 'STANDARD' : 'NORMAL');
const risk = { DEV: 'LOW', UAT: 'MEDIUM', PROD: 'HIGH' }[p0.toEnv] || 'LOW';
const source = trig === 'SCHEDULED' ? 'PROD_SCHEDULE' : (trig === 'HUMAN_APPROVAL' ? 'APPROVAL_GATE' : trig);
const memberItems = planned.map((x, i) => ({ x, i })).filter(o => o.x.kind === 'member');
const validation = { promoted: ok, statementsRun: planned.length, failedStatements: errors.length, memberGrants: memberItems.length, memberGrantFailures: warnings.length, checkedAt: new Date().toISOString() };
const evidence = { snowflakeObjects: JSON.parse(p0.objects || '{}'), gateIds: req.gateIds || '', trigger: trig, n8nExecution: $execution.id, errors };
out.push('INSERT INTO ' + T + "CHANGE_REQUEST (CHANGE_ID, CHANGE_TYPE, STATE, CLOSE_CODE, RISK, SHORT_DESCRIPTION, CI_TYPE, CI_ID, CI_NAME, TEAM_ID, FROM_ENV, TO_ENV, REQUESTED_BY, APPROVED_BY, APPROVAL_SOURCE, GATE_IDS, ACTUAL_START, ACTUAL_END, VALIDATION, EVIDENCE, CLOSED_AT) SELECT '" + changeId + "', '" + chgType + "', 'CLOSED', '" + (ok ? 'SUCCESSFUL' : 'FAILED') + "', '" + risk + "', '" + esc('Promote ' + (p0.objectName || req.objectId) + ' ' + p0.fromEnv + ' -> ' + p0.toEnv) + "', '" + esc(p0.type) + "', '" + esc(p0.objectId || req.objectId) + "', '" + esc(p0.objectName) + "', '" + esc(p0.teamId) + "', '" + esc(p0.fromEnv) + "', '" + esc(p0.toEnv) + "', 'Minerva Orchestrator', '" + esc(approver || 'automated') + "', '" + esc(source) + "', '" + esc(req.gateIds || '') + "', DATEADD('second', -10, CURRENT_TIMESTAMP()), CURRENT_TIMESTAMP(), PARSE_JSON('" + esc(JSON.stringify(validation)) + "'), PARSE_JSON('" + esc(JSON.stringify(evidence)) + "'), CURRENT_TIMESTAMP()");
// Access grant log (SailPoint stand-in, OC-06)
for (const o of memberItems) {
  const role = o.x.role || (o.x.sql.match(/GRANT ROLE (\S+) TO USER/) || [])[1] || '';
  const level = o.x.level || (/_DATAENGINEER$/.test(role) ? 'DATAENGINEER' : 'DATACONSUMER');
  const failed = grantFail[o.i];
  out.push('INSERT INTO ' + T + "ACCESS_GRANT_LOG (MEMBER_EMAIL, SNOWFLAKE_ROLE, TEAM_ID, ENV, ACCESS_LEVEL, JUSTIFICATION, APPROVED_BY, APPROVAL_SOURCE, CHANGE_ID, STATUS, ERROR, EXPIRES_AT) SELECT '" + esc(String(o.x.email).toLowerCase()) + "', '" + esc(role) + "', '" + esc(p0.teamId) + "', '" + esc(p0.toEnv) + "', '" + level + "', '" + esc('Team membership in ' + p0.objectName + ' (persona matrix); promotion to ' + p0.toEnv) + "', '" + esc(approver || 'automated') + "', '" + esc(source) + "', '" + changeId + "', '" + (failed ? 'FAILED' : 'GRANTED') + "', " + (failed ? "'" + esc(failed) + "'" : 'NULL') + ", DATEADD('month', 12, CURRENT_TIMESTAMP())");
}
return out.map(sql => ({ json: { sql, ok, changeId, objectName: p0.objectName, fromEnv: p0.fromEnv, toEnv: p0.toEnv, errors: JSON.stringify(errors), warnings: JSON.stringify(warnings), objects: p0.objects || '{}' } }));
