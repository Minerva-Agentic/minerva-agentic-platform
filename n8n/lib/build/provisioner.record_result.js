// Minerva – Product Provisioner › Record Result
// Saves the generated names, a change record (OC-12) and an audit event.
// Tag failures are warnings; any other failed statement fails the change.
const p = $('Load Product').first().json;
const plan = $('Plan Schema').all().map(i => i.json);
const res = $input.all().map(i => i.json);
const first = plan[0];
const names = first.names, norm = first.norm;
const snd = names.environments.SBX;
const esc = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''");
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => { const r = Math.random() * 16 | 0; return (ch === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
const errors = [], warnings = [];
plan.forEach((x, i) => {
  const e = res[i] && res[i].error;
  if (!e) return;
  const msg = String(e.message || e.description || e).slice(0, 300);
  if (x.kind === 'tag') warnings.push({ step: x.step, error: msg });
  else errors.push({ step: x.step, sql: x.sql.slice(0, 200), error: msg });
});
const ok = errors.length === 0;
const T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const rid = p.REQUEST_ID ? "'" + esc(p.REQUEST_ID) + "'" : 'NULL';
const pid = esc(p.PRODUCT_ID);
const out = [];
out.push('UPDATE ' + T + "DATA_PRODUCT SET ENV_STAGE = 'SBX', STAGE_STATUS = 'REGISTERED', STATUS = 'REGISTERED'"
  + ", OWNING_ENTITY = '" + esc(norm.owningEntity) + "', OWNING_ENTITY_LEVEL = '" + esc(norm.owningEntityLevel) + "'"
  + ", DATA_LAYERS = PARSE_JSON('" + esc(JSON.stringify(norm.dataLayers)) + "')::ARRAY"
  + ", SERVING_PURPOSE = " + (norm.servingPurpose ? "'" + esc(norm.servingPurpose) + "'" : 'NULL')
  + ", SOURCES_UNKNOWN = " + (norm.sourcesUnknown ? 'TRUE' : 'FALSE')
  + ", RESOLVED_NAMES = PARSE_JSON('" + esc(JSON.stringify(names)) + "')"
  + (ok ? ', PROVISIONED_AT = CURRENT_TIMESTAMP()' : '')
  + ", STAGE_UPDATED_AT = CURRENT_TIMESTAMP(), UPDATED_AT = CURRENT_TIMESTAMP() WHERE PRODUCT_ID = '" + pid + "'");
const objects = { database: snd.database, schemas: snd.schemas.map(s => s.name), warehouse: snd.warehouse, roles: [snd.roles.procDataEngineer, snd.roles.procIngestionEngineer] };
out.push('INSERT INTO ' + T + "AUDIT_EVENT (TEAM_ID, REQUEST_ID, EVENT_TYPE, ACTOR, DETAILS, SOURCE) SELECT '" + esc(p.TEAM_ID) + "', " + rid + ", '" + (ok ? 'PRODUCT_SND_PROVISIONED' : 'PRODUCT_SND_PROVISION_FAILED') + "', '" + esc(p.ACTOR) + "', PARSE_JSON('" + esc(JSON.stringify({ product: p.PRODUCT_NAME, productId: p.PRODUCT_ID, classification: p.CLASSIFICATION, stage: 'SBX', objects, note: 'Empty containers only; no data in SND (DEC-25)', errors, warnings })) + "'), 'AGENT'");
const changeId = uuid();
const validation = { provisioned: ok, statementsRun: plan.length, failedStatements: errors.length, tagWarnings: warnings.length, checkedAt: new Date().toISOString() };
const evidence = { snowflakeObjects: objects, n8nExecution: $execution.id, errors, warnings };
out.push('INSERT INTO ' + T + "CHANGE_REQUEST (CHANGE_ID, CHANGE_TYPE, STATE, CLOSE_CODE, RISK, SHORT_DESCRIPTION, CI_TYPE, CI_ID, CI_NAME, TEAM_ID, FROM_ENV, TO_ENV, REQUESTED_BY, APPROVED_BY, APPROVAL_SOURCE, IMPLEMENTED_BY, ACTUAL_START, ACTUAL_END, VALIDATION, EVIDENCE, CLOSED_AT) SELECT '"
  + changeId + "', 'STANDARD', 'CLOSED', '" + (ok ? 'SUCCESSFUL' : 'FAILED') + "', 'LOW', '" + esc('Create sandbox workspace ' + snd.database + ' for ' + p.PRODUCT_NAME) + "', 'PRODUCT', '" + pid + "', '" + esc(snd.database) + "', '"
  + esc(p.TEAM_ID) + "', '', 'SBX', '" + esc(p.ACTOR) + "', '" + esc(p.APPROVED_BY || (p.APPROVAL_STATUS === 'AUTO_APPROVED' ? 'auto (Public/Internal)' : '')) + "', 'REGISTRATION', 'N8N_SVC (Product Provisioner)', TO_TIMESTAMP_TZ('" + esc(first.startedAt) + "'), CURRENT_TIMESTAMP(), PARSE_JSON('"
  + esc(JSON.stringify(validation)) + "'), PARSE_JSON('" + esc(JSON.stringify(evidence)) + "'), CURRENT_TIMESTAMP()");
return out.map(sql => ({ json: { sql, ok, changeId, database: snd.database, schemas: objects.schemas, warehouse: snd.warehouse, errors: JSON.stringify(errors), warnings: JSON.stringify(warnings), productId: p.PRODUCT_ID, requestId: p.REQUEST_ID, teamId: p.TEAM_ID } }));
