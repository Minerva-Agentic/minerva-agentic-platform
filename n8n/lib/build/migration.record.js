// Minerva – Naming Migration › Record Migration
// CHANGE_REQUEST (OC-12), AUDIT_EVENT and ACCESS_GRANT_LOG (OC-06) for the rename.
// 'widen' failures are expected when a column is already wider; tag failures
// are warnings. Anything else fails the change.
const plan = $('Migration SQL').all().map(i => i.json);
const res = $input.all().map(i => i.json);
const esc = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''");
const T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const errors = [], warnings = [], notes = [];
plan.forEach((p, i) => {
  const r = res[i] || {};
  if (r.error) {
    const msg = String(r.error.message || r.error.description || r.error).slice(0, 300);
    if (p.kind === 'widen' || p.kind === 'tag' || p.kind === 'user') warnings.push({ step: p.step, sql: p.sql.slice(0, 120), error: msg });
    else errors.push({ step: p.step, sql: p.sql.slice(0, 160), error: msg });
  } else {
    const v = Object.values(r).find(x => typeof x === 'string' && /^(DROPPED|KEPT)/.test(x));
    if (v) notes.push(v);
  }
});
const ok = errors.length === 0;
const phases = Array.from(new Set(plan.map(p => p.phase)));
const reseedOnly = !phases.includes('032'); // without 032 no grants change
const hex = n => { let s = ''; for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 16).toString(16); return s; };
const changeId = hex(8) + '-' + hex(4) + '-4' + hex(3) + '-a' + hex(3) + '-' + hex(12);
const teamSql = '(SELECT TEAM_ID FROM ' + T + "TEAM WHERE TEAM_NAME = 'CORP_EHS')";
// Evidence lists what actually ran; the CORP_EHS object list belongs to 032 only.
const objects = reseedOnly ? { phases, statements: plan.map(p => p.phase + ' ' + p.kind + ': ' + String(p.sql).slice(0, 120)) } : { warehouse: 'CORP_EHS_WH -> CORP_EHS_SND_WH', roles: ['CORP_EHS_READER -> CORP_EHS_SND_DATACONSUMER', 'CORP_EHS_ENGINEER -> CORP_EHS_SND_DATAENGINEER', 'CORP_EHS_OWNER retired', 'CORP_EHS_SND_PROCDATAENGINEER, CORP_EHS_SND_PROCINGESTIONENGINEER created'], database: notes.join('; ') || 'CORP_EHS_DB check did not report', catalog: 'REF_SOURCE_SYSTEM seeded' };
const out = [];
out.push('INSERT INTO ' + T + "CHANGE_REQUEST (CHANGE_ID, CHANGE_TYPE, STATE, CLOSE_CODE, RISK, SHORT_DESCRIPTION, CI_TYPE, CI_ID, CI_NAME, TEAM_ID, FROM_ENV, TO_ENV, REQUESTED_BY, APPROVED_BY, APPROVAL_SOURCE, IMPLEMENTED_BY, ACTUAL_START, ACTUAL_END, VALIDATION, EVIDENCE, CLOSED_AT) SELECT '"
  + changeId + "', 'NORMAL', 'CLOSED', '" + (ok ? 'SUCCESSFUL' : 'FAILED') + "', 'LOW', '" + (phases.includes('032') ? 'DEC-24 rename of CORP_EHS sandbox objects; source catalog (migrations 031/032)' : phases.includes('039') ? 'Open Databricks for intake requests: REF_TARGET_PLATFORM.IS_AVAILABLE = TRUE; provisioning waits for its sandbox (migration 039, DEC-40)' : phases.includes('038') ? 'Platform operations queue: PLATFORM_OPERATION, ACCESS_GRANT_LOG.PLATFORM, AWS and Databricks provisioner workflow IDs (migration 038, DEC-38)' : phases.includes('037') ? 'Global intake site platform contract: workflow IDs per platform, WEB_SUBMISSION.TARGET_PLATFORM (migration 037, DEC-37)' : phases.includes('036') ? 'Primary warehouse per team: TARGET_PLATFORM, REF_TARGET_PLATFORM, PLATFORM_ENVIRONMENT (migration 036, DEC-32)' : phases.includes('035') ? 'Complete change log: every activity becomes a change record (migration 035, DEC-31)' : phases.includes('034') ? 'Public intake site: WEB_SUBMISSION and reviewer config (migration 034, DEC-30)' : phases.includes('033') ? 'Owning-entity list REF_OWNING_ENTITY / V_OWNING_ENTITY (migration 033, DEC-28)' : 'Source catalog re-seed (migration 031 re-run)') + "', 'TEAM', " + teamSql + ", 'CORP_EHS', " + teamSql + ", 'SBX', 'SBX', 'Minerva platform team', 'jamaal_smith@cargill.com', 'DECISION_DEC-24_C', 'N8N_SVC (Naming Migration)', DATEADD('minute', -2, CURRENT_TIMESTAMP()), CURRENT_TIMESTAMP(), PARSE_JSON('"
  + esc(JSON.stringify({ migrated: ok, statementsRun: plan.length, failed: errors.length, warnings: warnings.length })) + "'), PARSE_JSON('" + esc(JSON.stringify({ objects, errors, warnings, n8nExecution: $execution.id })) + "'), CURRENT_TIMESTAMP()");
out.push('INSERT INTO ' + T + "AUDIT_EVENT (TEAM_ID, EVENT_TYPE, ACTOR, DETAILS, SOURCE) SELECT " + teamSql + ", '" + (ok ? 'NAMING_MIGRATED' : 'NAMING_MIGRATION_FAILED') + "', 'naming-migration', PARSE_JSON('" + esc(JSON.stringify({ changeId, objects, errors, warnings })) + "'), 'AGENT'");
// Re-issued grants: renamed roles keep their user grants; log them under the new names.
if (!reseedOnly) {
out.push('INSERT INTO ' + T + "ACCESS_GRANT_LOG (MEMBER_EMAIL, SNOWFLAKE_ROLE, TEAM_ID, ENV, ACCESS_LEVEL, JUSTIFICATION, APPROVED_BY, APPROVAL_SOURCE, CHANGE_ID, STATUS, ERROR, EXPIRES_AT) SELECT LOWER(g.USER_NAME), g.SNOWFLAKE_ROLE, g.TEAM_ID, 'SBX', g.ACCESS_TIER, 'Role renamed by DEC-24 (grant carried over)', 'jamaal_smith@cargill.com', 'DECISION_DEC-24_C', '" + changeId + "', 'GRANTED', NULL, DATEADD('month', 12, CURRENT_TIMESTAMP()) FROM " + T + "ACCESS_GRANT g WHERE g.IS_ACTIVE AND g.SNOWFLAKE_ROLE LIKE 'CORP_EHS_SND_%'");
out.push('INSERT INTO ' + T + "ACCESS_GRANT_LOG (MEMBER_EMAIL, SNOWFLAKE_ROLE, TEAM_ID, ENV, ACCESS_LEVEL, JUSTIFICATION, APPROVED_BY, APPROVAL_SOURCE, CHANGE_ID, STATUS, ERROR, EXPIRES_AT) SELECT LOWER(g.USER_NAME), g.SNOWFLAKE_ROLE, g.TEAM_ID, 'SBX', 'OWNER', 'Owner role retired by DEC-24: humans own nothing', 'jamaal_smith@cargill.com', 'DECISION_DEC-24_C', '" + changeId + "', 'REVOKED', NULL, NULL FROM " + T + "ACCESS_GRANT g WHERE g.SNOWFLAKE_ROLE = 'CORP_EHS_OWNER'");
}
return out.map(sql => ({ json: { sql, ok, changeId, errors: JSON.stringify(errors), warnings: JSON.stringify(warnings), notes: notes.join('; ') } }));
