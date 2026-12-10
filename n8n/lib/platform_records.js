// Minerva platform contract (DEC-37, DEC-38): the Snowflake records a non-Snowflake team or
// product workflow writes before it returns, and the queue of platform operations it leaves
// for that platform's runner. Platform-agnostic: no AWS or Databricks code lives here.
// Used by the provisioner workflows built on the platform branches. Pure; no I/O.
// Works in Node (require) and in n8n Code nodes after naming.js (globals).

/* global normalizeRegistration, tok */
const _pr = (typeof module !== 'undefined' && module.exports) ? require('./naming.js') : { normalizeRegistration, tok };

const PR_T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const PR_AREAS = { 'food': 'FOOD', 'specialized': 'SPEC', 'ag&trade': 'AGT', 'ag & trade': 'AGT', 'ag and trade': 'AGT', 'corporate functions': 'CORP', 'corp': 'CORP', 'spec': 'SPEC', 'agt': 'AGT' };
const PR_EMAIL = /^[a-z]+(-[a-z]+)*_[a-z]+(-[a-z]+)*@cargill[.]com$/;
const prEsc = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''");
const prJson = v => "PARSE_JSON('" + prEsc(JSON.stringify(v)) + "')";
const prParse = (v, d) => { if (v == null || v === '') return d; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return d; } };
const prUuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => { const r = Math.random() * 16 | 0; return (ch === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });

// Context query for planTeam / planProduct. One row; every column is JSON or text.
function platformContextSql(teamName) {
  const tn = "UPPER('" + prEsc(String(teamName || '').replace(/[^A-Za-z0-9_ -]/g, '')) + "')";
  return 'SELECT '
    + "(SELECT TO_JSON(OBJECT_CONSTRUCT('id', TEAM_ID, 'purpose', PURPOSE, 'areaCode', AREA_CODE, 'platform', TARGET_PLATFORM, 'active', IS_ACTIVE)) FROM " + PR_T + 'TEAM WHERE TEAM_NAME = ' + tn + ') AS TEAM_JSON, '
    + "(SELECT TO_JSON(ARRAY_AGG(OBJECT_CONSTRUCT('email', m.EMAIL, 'role', m.ROLE))) FROM " + PR_T + 'TEAM_MEMBER m JOIN ' + PR_T + 'TEAM t ON t.TEAM_ID = m.TEAM_ID WHERE t.TEAM_NAME = ' + tn + ' AND m.IS_ACTIVE) AS MEMBERS_JSON, '
    + '(SELECT TO_JSON(ARRAY_AGG(p.PRODUCT_NAME)) FROM ' + PR_T + 'DATA_PRODUCT p) AS PRODUCT_NAMES, '
    + '(SELECT TO_JSON(ARRAY_AGG(ARRAY_CONSTRUCT(COALESCE(p.OWNING_ENTITY, t.TEAM_NAME), COALESCE(p.SHORT_NAME, SPLIT_PART(p.PRODUCT_NAME, \'__\', 2))))) FROM ' + PR_T + 'DATA_PRODUCT p JOIN ' + PR_T + 'TEAM t ON t.TEAM_ID = p.TEAM_ID WHERE p.IS_ACTIVE) AS DB_BASES, '
    + '(SELECT TO_JSON(ARRAY_AGG(ARRAY_CONSTRUCT(SRC_SYS_NAME, SRC_SYS_INSTANCE, STATUS))) FROM ' + PR_T + 'SOURCE_REGISTRY) AS SOURCES, '
    + "(SELECT TO_JSON(ARRAY_AGG(OBJECT_CONSTRUCT('code', e.ENTITY_CODE, 'name', e.DISPLAY_NAME, 'level', e.ENTITY_LEVEL, 'parent', e.PARENT_CODE, 'aliases', e.ALIASES))) FROM " + PR_T + 'V_OWNING_ENTITY e) AS OWNING_ENTITIES, '
    + "(SELECT TO_JSON(ARRAY_AGG(OBJECT_CONSTRUCT('platform', PLATFORM, 'stage', ENV_STAGE, 'status', STATUS))) FROM " + PR_T + 'PLATFORM_ENVIRONMENT) AS ENVIRONMENTS, '
    + "(SELECT TO_JSON(ARRAY_AGG(OBJECT_CONSTRUCT('member', MEMBER_ROLE, 'tier', ACCESS_TIER))) FROM " + PR_T + 'REF_ROLE_ACCESS) AS ROLE_ACCESS, '
    + "(SELECT CONFIG_VALUE FROM " + PR_T + "MINERVA_CONFIG WHERE CONFIG_KEY = 'TEST_EMAIL_ALLOWLIST') AS TEST_EMAILS";
}

// Common inputs of every platform workflow (docs/platform-contract.md).
function readContractInput(j) {
  return {
    submissionId: String(j.submissionId || ''), kind: String(j.kind || '').toUpperCase(),
    teamName: String(j.teamName || '').trim().toUpperCase(), platform: String(j.targetPlatform || '').toUpperCase(),
    payload: prParse(j.payload, {}) || {}, naming: prParse(j.naming, {}) || {},
    reviewer: String(j.reviewer || '').trim().toLowerCase(), dryRun: String(j.dryRun || '').toLowerCase() === 'true',
  };
}

// Team set-up or update on a non-Snowflake platform: the same records Save Team writes, with
// TEAM.TARGET_PLATFORM. A team's platform never changes (DEC-32).
function planTeam(inp, ctx) {
  const p = inp.payload, errors = [];
  const testEmails = String(ctx.TEST_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  const ok = e => PR_EMAIL.test(e) || testEmails.includes(e);
  const list = v => Array.from(new Set(String(v || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean)));
  const existing = prParse(ctx.TEAM_JSON, null);
  const current = prParse(ctx.MEMBERS_JSON, []) || [];
  const areaRaw = String(p.area || '').trim();
  const areaCode = PR_AREAS[areaRaw.toLowerCase()] || (existing && existing.areaCode) || '';
  const subgroup = String(p.subgroup || '').trim();
  const norm = subgroup.toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const teamName = inp.teamName || (areaCode && norm ? areaCode + '_' + norm : '');
  if (!teamName) errors.push('Team name is missing.');
  if (!areaCode) errors.push('Unknown area "' + areaRaw + '".');
  if (existing && String(existing.platform || 'SNOWFLAKE').toUpperCase() !== inp.platform) errors.push('Team ' + teamName + ' builds on ' + (existing.platform || 'SNOWFLAKE') + ', not ' + inp.platform + '. A team keeps its primary warehouse.');
  const isNew = !existing;
  const mode = isNew ? 'NEW' : (String(p.memberMode || '').toLowerCase() === 'append' ? 'APPEND' : 'UPDATE');
  const purpose = String(p.purpose || '').trim() || (existing && existing.purpose) || '';
  if (isNew && !purpose) errors.push('Purpose is required for a new team.');
  const members = [], replaced = [];
  for (const [role, k, l] of [['DATA_LEADER', 'dataLeader', 'Data Leader'], ['DATA_OWNER', 'dataOwner', 'Data Owner'], ['ARCHITECT', 'architect', 'Architect']]) {
    const v = String(p[k] || '').trim().toLowerCase();
    if (!v) { if (mode !== 'APPEND') errors.push(l + ' is required.'); continue; }
    if (!ok(v)) { errors.push(l + ': ' + v + ' is not firstname_lastname@cargill.com.'); continue; }
    members.push({ role, email: v }); replaced.push(role);
  }
  for (const [role, k, l] of [['DATA_ENGINEER', 'dataEngineers', 'Data Engineers'], ['DATA_CONSUMER', 'dataConsumers', 'Data Consumers'], ['DATA_ANALYST', 'dataAnalysts', 'Data Analysts']]) {
    const arr = list(p[k]);
    const have = mode === 'APPEND' ? current.filter(m => m.role === role && !arr.includes(m.email)).length : 0;
    if (arr.length + have > 15) errors.push(l + ': ' + (arr.length + have) + ' people (maximum 15).');
    for (const e of arr) { if (ok(e)) members.push({ role, email: e }); else errors.push(l + ': ' + e + ' is not firstname_lastname@cargill.com.'); }
  }
  if (mode === 'APPEND' && !members.length) errors.push('No members to add.');
  if (errors.length) return { valid: false, errors, teamName };

  // Everyone on the team after this change: what the platform grants are computed from.
  const kept = mode === 'APPEND' ? current.filter(m => !replaced.includes(m.role)) : [];
  const roster = kept.concat(members).filter((m, i, a) => a.findIndex(x => x.email === m.email && x.role === m.role) === i);
  const teamId = existing ? existing.id : prUuid(), requestId = prUuid();
  const sql = [];
  sql.push('MERGE INTO ' + PR_T + "TEAM t USING (SELECT '" + prEsc(teamId) + "' AS TEAM_ID, '" + prEsc(teamName) + "' AS TEAM_NAME, '" + prEsc(areaCode) + "' AS AREA_CODE, '" + prEsc(subgroup || (existing && existing.subgroup) || '') + "' AS SUBGROUP, '" + prEsc(purpose) + "' AS PURPOSE, '" + prEsc(inp.platform) + "' AS TARGET_PLATFORM) s ON t.TEAM_ID = s.TEAM_ID"
    + ' WHEN MATCHED THEN UPDATE SET t.PURPOSE = s.PURPOSE, t.IS_ACTIVE = TRUE, t.UPDATED_AT = CURRENT_TIMESTAMP()'
    + " WHEN NOT MATCHED THEN INSERT (TEAM_ID, TEAM_NAME, AREA_CODE, SUBGROUP, PURPOSE, SOURCE, TARGET_PLATFORM) VALUES (s.TEAM_ID, s.TEAM_NAME, s.AREA_CODE, s.SUBGROUP, s.PURPOSE, 'WEB', s.TARGET_PLATFORM)");
  if (mode === 'UPDATE') sql.push('DELETE FROM ' + PR_T + "TEAM_MEMBER WHERE TEAM_ID = '" + prEsc(teamId) + "'");
  if (mode === 'APPEND' && replaced.length) sql.push('DELETE FROM ' + PR_T + "TEAM_MEMBER WHERE TEAM_ID = '" + prEsc(teamId) + "' AND ROLE IN (" + replaced.map(r => "'" + r + "'").join(', ') + ')');
  sql.push('MERGE INTO ' + PR_T + 'TEAM_MEMBER t USING (SELECT column1 AS TEAM_ID, column2 AS EMAIL, column3 AS ROLE FROM VALUES ' + members.map(m => "('" + prEsc(teamId) + "', '" + prEsc(m.email) + "', '" + m.role + "')").join(', ')
    + ') s ON t.TEAM_ID = s.TEAM_ID AND t.EMAIL = s.EMAIL AND t.ROLE = s.ROLE WHEN MATCHED THEN UPDATE SET t.IS_ACTIVE = TRUE, t.UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (TEAM_ID, EMAIL, ROLE) VALUES (s.TEAM_ID, s.EMAIL, s.ROLE)');
  const audit = { platform: inp.platform, submissionId: inp.submissionId, memberCount: members.length, approvedBy: inp.reviewer };
  sql.push('INSERT INTO ' + PR_T + "TEAM_REQUEST (REQUEST_ID, TEAM_ID, REQUEST_TYPE, STATUS, PAYLOAD, SOURCE) SELECT '" + requestId + "', '" + prEsc(teamId) + "', '" + mode + "', 'COMPLETED', "
    + prJson({ mode, teamName, areaCode, subgroup, purpose, members, platform: inp.platform, submissionId: inp.submissionId, via: 'web-intake' }) + ", 'WEB'");
  sql.push('INSERT INTO ' + PR_T + "AUDIT_EVENT (TEAM_ID, REQUEST_ID, EVENT_TYPE, ACTOR, DETAILS, SOURCE) SELECT '" + prEsc(teamId) + "', '" + requestId + "', '"
    + (mode === 'NEW' ? 'TEAM_CREATED' : (mode === 'APPEND' ? 'TEAM_MEMBERS_ADDED' : 'TEAM_UPDATED')) + "', '" + prEsc(inp.reviewer || 'web-intake') + "', " + prJson(audit) + ", 'WEB'");
  return { valid: true, mode, teamId, requestId, teamName, areaCode, members, roster, sql };
}

// Data product registration on a non-Snowflake platform: the same records Register Data Product
// writes. Public/Internal are approved here; Confidential/Restricted wait for the Data Owner, and the
// runner builds nothing for them until DATA_PRODUCT.APPROVAL_STATUS = 'APPROVED'.
function planProduct(inp, ctx) {
  const s = inp.payload, errors = [];
  const team = prParse(ctx.TEAM_JSON, null);
  const testEmails = String(ctx.TEST_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  const teamName = String(s.teamName || inp.teamName || '').trim().toUpperCase();
  const displayName = String(s.displayName || '').trim();
  const owner = String(s.productOwner || '').trim().toLowerCase();
  const cls = ['Public', 'Internal', 'Confidential', 'Restricted'].find(a => a.toLowerCase() === String(s.classification || '').trim().toLowerCase());
  if (!team || team.active === false) errors.push('Team ' + teamName + ' was not found.');
  else if (String(team.platform || 'SNOWFLAKE').toUpperCase() !== inp.platform) errors.push('Team ' + teamName + ' builds on ' + (team.platform || 'SNOWFLAKE') + ', not ' + inp.platform + '.');
  if (!displayName) errors.push('Data product name is required.');
  if (!String(s.description || '').trim()) errors.push('Description is required.');
  if (!PR_EMAIL.test(owner) && !testEmails.includes(owner)) errors.push('Product owner ' + owner + ' is not firstname_lastname@cargill.com.');
  if (!cls) errors.push('Classification must be Public, Internal, Confidential or Restricted.');
  const norm = _pr.normalizeRegistration({
    teamName, areaCode: team && team.areaCode, displayName,
    owningEntity: s.owningEntity, owningEntities: prParse(ctx.OWNING_ENTITIES, []), dataLayers: s.dataLayers, servingPurpose: s.servingPurpose, sources: prParse(s.sources, []),
    existingBases: (prParse(ctx.DB_BASES, []) || []).map(a => _pr.tok(a[0]) + '_' + _pr.tok(a[1])),
  });
  if (team) errors.push(...norm.errors);
  const shortName = norm.product.toUpperCase();
  const productName = teamName + '__' + shortName;
  if ((prParse(ctx.PRODUCT_NAMES, []) || []).includes(productName) && !errors.some(e => /already exists/.test(e))) errors.push('A data product named ' + productName + ' already exists.');
  if (errors.length) return { valid: false, errors, productName };

  const registry = prParse(ctx.SOURCES, []) || [];
  const sources = norm.sources.map(x => {
    const hit = registry.find(r => r[0] === x.system && String(r[1] || '') === x.instance);
    return Object.assign({}, x, { registered: !!hit, registryStatus: hit ? hit[2] : 'NEW_PROPOSED' });
  });
  const autoApproved = cls === 'Public' || cls === 'Internal';
  const approval = autoApproved ? 'AUTO_APPROVED' : 'PENDING_APPROVAL';
  const productId = prUuid(), requestId = prUuid();
  const sourceText = String(s.sourceSystems || '').trim() || sources.map(x => x.label).join('; ');
  const rec = [productId, team.id, productName, shortName, displayName, s.description, s.businessPurpose, owner, cls, s.domain, sourceText, s.outputPorts, s.refreshSla, s.consumers];
  const sql = [];
  sql.push('INSERT INTO ' + PR_T + "DATA_PRODUCT (PRODUCT_ID, TEAM_ID, PRODUCT_NAME, SHORT_NAME, DISPLAY_NAME, DESCRIPTION, BUSINESS_PURPOSE, PRODUCT_OWNER, CLASSIFICATION, DOMAIN, SOURCE_SYSTEMS, OUTPUT_PORTS, REFRESH_SLA, CONSUMERS, STATUS, APPROVAL_STATUS, SOURCE, OWNING_ENTITY, OWNING_ENTITY_LEVEL, DATA_LAYERS, SERVING_PURPOSE, SOURCES_UNKNOWN) SELECT '"
    + rec.map(prEsc).join("', '") + "', 'REGISTERED', '" + approval + "', 'WEB', '" + prEsc(norm.owningEntity) + "', '" + prEsc(norm.owningEntityLevel) + "', PARSE_JSON('" + prEsc(JSON.stringify(norm.dataLayers)) + "')::ARRAY, "
    + (norm.servingPurpose ? "'" + prEsc(norm.servingPurpose) + "'" : 'NULL') + ', ' + (norm.sourcesUnknown ? 'TRUE' : 'FALSE'));
  for (const x of sources) {
    sql.push('MERGE INTO ' + PR_T + "SOURCE_REGISTRY r USING (SELECT '" + prEsc(x.system) + "' AS N, '" + prEsc(x.instance) + "' AS I) s ON r.SRC_SYS_NAME = s.N AND r.SRC_SYS_INSTANCE = s.I"
      + " WHEN NOT MATCHED THEN INSERT (SRC_SYS_NAME, SRC_SYS_INSTANCE, IS_CDP, SOURCE_KIND, DISPLAY_NAME, STATUS, PROPOSED_BY, PROPOSED_FOR_PRODUCT) VALUES (s.N, s.I, "
      + (x.cdp ? 'TRUE' : 'FALSE') + ", '" + x.kind + "', '" + prEsc(x.displayName + (x.instance ? ' ' + x.instance : '')) + "', 'PROPOSED', '" + prEsc(owner) + "', '" + productId + "')");
  }
  if (sources.length) {
    const match = sources.map(x => "(SRC_SYS_NAME = '" + prEsc(x.system) + "' AND SRC_SYS_INSTANCE = '" + prEsc(x.instance) + "')").join(' OR ');
    sql.push('UPDATE ' + PR_T + 'DATA_PRODUCT SET SOURCE_IDS = (SELECT ARRAY_AGG(SOURCE_ID) FROM ' + PR_T + 'SOURCE_REGISTRY WHERE ' + match + ") WHERE PRODUCT_ID = '" + productId + "'");
  }
  const detail = { productId, productName, displayName, teamName, owner, classification: cls, approval, owningEntity: norm.owningEntity, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose, platform: inp.platform, submissionId: inp.submissionId, via: 'web-intake' };
  sql.push('INSERT INTO ' + PR_T + "TEAM_REQUEST (REQUEST_ID, TEAM_ID, REQUEST_TYPE, STATUS, PAYLOAD, SOURCE) SELECT '" + requestId + "', '" + prEsc(team.id) + "', 'PRODUCT_NEW', '" + (autoApproved ? 'COMPLETED' : 'PENDING_APPROVAL') + "', " + prJson(detail) + ", 'WEB'");
  sql.push('INSERT INTO ' + PR_T + "AUDIT_EVENT (TEAM_ID, REQUEST_ID, EVENT_TYPE, ACTOR, DETAILS, SOURCE) SELECT '" + prEsc(team.id) + "', '" + requestId + "', 'PRODUCT_REGISTERED', '" + prEsc(inp.reviewer || 'web-intake') + "', " + prJson({ productId, productName, classification: cls, approval, platform: inp.platform, submissionId: inp.submissionId }) + ", 'WEB'");
  return { valid: true, teamId: team.id, productId, requestId, productName, shortName, classification: cls, approval, autoApproved, norm, sources, sql };
}

// Queue platform operations for the platform's runner (PLATFORM_OPERATION, migration 038).
// ops: [{stage, action, target, spec}]. Runs only when the stage is READY and, for a product,
// once it is approved. One AUDIT_EVENT summarises what was queued.
function queueOperations(platform, ops, ref) {
  const sql = [], ids = [];
  ops.forEach((o, i) => {
    const id = prUuid(); ids.push(id);
    sql.push('INSERT INTO ' + PR_T + 'PLATFORM_OPERATION (OP_ID, PLATFORM, ENV_STAGE, ACTION, OP_SEQ, TARGET, SPEC, TEAM_ID, PRODUCT_ID, SUBMISSION_ID, REQUEST_ID, STATUS, REQUESTED_BY) SELECT '
      + ["'" + id + "'", "'" + prEsc(platform) + "'", "'" + prEsc(o.stage) + "'", "'" + prEsc(o.action) + "'", String(i + 1), "'" + prEsc(o.target) + "'", prJson(o.spec || {}),
        "'" + prEsc(ref.teamId) + "'", ref.productId ? "'" + prEsc(ref.productId) + "'" : 'NULL', "'" + prEsc(ref.submissionId) + "'", "'" + prEsc(ref.requestId) + "'", "'QUEUED'", "'" + prEsc(ref.actor || 'web-intake') + "'"].join(', '));
  });
  if (ops.length) sql.push('INSERT INTO ' + PR_T + "AUDIT_EVENT (TEAM_ID, REQUEST_ID, EVENT_TYPE, ACTOR, DETAILS, SOURCE) SELECT '" + prEsc(ref.teamId) + "', '" + prEsc(ref.requestId) + "', 'PLATFORM_OPS_QUEUED', '" + prEsc(ref.actor || 'web-intake') + "', "
    + prJson({ platform, productId: ref.productId || null, ops: ops.map((o, i) => ({ opId: ids[i], stage: o.stage, action: o.action, target: o.target })) }) + ", 'WEB'");
  return { sql, opIds: ids };
}

// Persona access for people on a non-Snowflake platform is an Okta group membership
// ([TEAM]_[ENV]_[PERSONA]) that Okta pushes to the platform by SCIM. Each one is logged in
// ACCESS_GRANT_LOG with PLATFORM, status PENDING until the group sync confirms it.
// grants: [{group, email, level, stage}]
function logGroupGrants(platform, grants, ref) {
  return grants.map(g => {
    if (/PROC/i.test(g.group)) throw new Error('Refusing to put a person in a Proc identity');
    return 'INSERT INTO ' + PR_T + "ACCESS_GRANT_LOG (MEMBER_EMAIL, SNOWFLAKE_ROLE, TEAM_ID, ENV, ACCESS_LEVEL, JUSTIFICATION, APPROVED_BY, APPROVAL_SOURCE, STATUS, PLATFORM) SELECT '"
      + [g.email, g.group, ref.teamId, g.stage, g.level, 'Team member (' + platform + ' persona group, pushed from Okta)', ref.actor || 'web-intake', 'WEB_REVIEW', 'PENDING', platform].map(prEsc).join("', '") + "'";
  });
}

// Runner: which queued operations may run now. Only when the stage is READY, the product (if any)
// is approved, and MINERVA_CONFIG <PLATFORM>_RUNNER_ENABLED = 'true' (fails closed). stages limits a
// runner to some stages (e.g. a sandbox-only executor). PLATFORM_CONFIG carries every MINERVA_CONFIG
// value whose key starts with <PLATFORM>_ (not secrets: warehouse IDs, hosts), for the executor step.
function runnerLoadSql(platform, limit, stages) {
  const P = "'" + prEsc(platform) + "'";
  const st = (stages || []).length ? ' AND o.ENV_STAGE IN (' + stages.map(x => "'" + prEsc(x) + "'").join(', ') + ')' : '';
  return 'SELECT o.OP_ID, o.PLATFORM, o.ENV_STAGE, o.ACTION, o.TARGET, TO_JSON(o.SPEC) AS SPEC, o.TEAM_ID, o.PRODUCT_ID, o.REQUEST_ID, o.SUBMISSION_ID, o.REQUESTED_BY, '
    + '(SELECT TO_JSON(OBJECT_AGG(c.CONFIG_KEY, TO_VARIANT(c.CONFIG_VALUE))) FROM ' + PR_T + "MINERVA_CONFIG c WHERE STARTSWITH(c.CONFIG_KEY, '" + prEsc(platform) + "_')) AS PLATFORM_CONFIG FROM " + PR_T + 'PLATFORM_OPERATION o'
    + ' JOIN ' + PR_T + "PLATFORM_ENVIRONMENT e ON e.PLATFORM = o.PLATFORM AND e.ENV_STAGE = o.ENV_STAGE AND e.STATUS = 'READY'"
    + ' LEFT JOIN ' + PR_T + 'DATA_PRODUCT p ON p.PRODUCT_ID = o.PRODUCT_ID'
    + ' WHERE o.PLATFORM = ' + P + " AND o.STATUS = 'QUEUED'" + st + " AND (o.PRODUCT_ID IS NULL OR p.APPROVAL_STATUS IN ('AUTO_APPROVED', 'APPROVED'))"
    + ' AND EXISTS (SELECT 1 FROM ' + PR_T + "MINERVA_CONFIG c WHERE c.CONFIG_KEY = '" + prEsc(platform) + "_RUNNER_ENABLED' AND LOWER(c.CONFIG_VALUE) = 'true')"
    + ' ORDER BY o.CREATED_AT, o.OP_SEQ LIMIT ' + (Number(limit) || 10);
}

// Claim operations before calling the platform, so overlapping runs never apply one twice.
function runnerClaimSql(opIds) {
  return 'UPDATE ' + PR_T + "PLATFORM_OPERATION SET STATUS = 'RUNNING', ATTEMPTS = COALESCE(ATTEMPTS, 0) + 1, UPDATED_AT = CURRENT_TIMESTAMP() WHERE STATUS = 'QUEUED' AND OP_ID IN ("
    + opIds.map(id => "'" + prEsc(id) + "'").join(', ') + ')';
}

// Runner: record what the platform executor returned for each operation.
// res: { ok, changed: [..], grants: [{principal, resource, permissions, kind}], error } or an n8n error item.
// Writes PLATFORM_OPERATION, an AUDIT_EVENT per operation (DEC-31 turns it into a change record)
// and ACCESS_GRANT_LOG for every grant the platform made (to Proc identities or persona groups, never people).
function recordOperationResults(platform, ops, results) {
  const sql = [], summary = [];
  ops.forEach((op, i) => {
    let r = results[i] || {};
    if (r.result !== undefined) r = r.result;
    if (typeof r === 'string') r = prParse(r, { ok: false, error: r });
    const err = r.error || r.errorMessage || (r.ok === true ? '' : 'The executor returned no result');
    const ok = !err && r.ok === true;
    const outcome = { ok, changed: r.changed || [], unchanged: r.unchanged || [], grants: r.grants || [], error: ok ? null : String(err && err.message || err).slice(0, 2000) };
    sql.push('UPDATE ' + PR_T + "PLATFORM_OPERATION SET STATUS = '" + (ok ? 'APPLIED' : 'FAILED') + "', RESULT = " + prJson(outcome) + ', LAST_ERROR = ' + (ok ? 'NULL' : "'" + prEsc(outcome.error) + "'")
      + ', APPLIED_AT = ' + (ok ? 'CURRENT_TIMESTAMP()' : 'NULL') + ", UPDATED_AT = CURRENT_TIMESTAMP() WHERE OP_ID = '" + prEsc(op.OP_ID) + "'");
    sql.push('INSERT INTO ' + PR_T + "AUDIT_EVENT (TEAM_ID, REQUEST_ID, EVENT_TYPE, ACTOR, DETAILS, SOURCE) SELECT '" + prEsc(op.TEAM_ID) + "', '" + prEsc(op.REQUEST_ID) + "', '" + (ok ? 'PLATFORM_OP_APPLIED' : 'PLATFORM_OP_FAILED') + "', '" + prEsc(platform.toLowerCase() + '-runner') + "', "
      + prJson({ platform, opId: op.OP_ID, stage: op.ENV_STAGE, action: op.ACTION, target: op.TARGET, productId: op.PRODUCT_ID || null, changed: outcome.changed, error: outcome.error }) + ", 'WORKFLOW'");
    for (const g of outcome.grants) {
      // Grants go to Proc identities or persona groups; a person is only ever a member of an Okta group.
      if (!g.principal || /@/.test(String(g.principal))) throw new Error('Executor reported a grant to a person: ' + g.principal);
      sql.push('INSERT INTO ' + PR_T + "ACCESS_GRANT_LOG (MEMBER_EMAIL, SNOWFLAKE_ROLE, TEAM_ID, ENV, ACCESS_LEVEL, JUSTIFICATION, APPROVED_BY, APPROVAL_SOURCE, STATUS, PLATFORM) SELECT '"
        + [g.principal, g.resource, op.TEAM_ID, op.ENV_STAGE, (g.permissions || []).join(',').slice(0, 50), (/proc/i.test(g.principal) ? 'Proc identity' : 'Persona group') + ' grant by the ' + platform + ' provisioner (' + op.ACTION + ')', op.REQUESTED_BY || 'web-intake', 'WEB_REVIEW', 'GRANTED', platform].map(prEsc).join("', '") + "'");
    }
    summary.push({ opId: op.OP_ID, action: op.ACTION, target: op.TARGET, ok, error: outcome.error });
  });
  return { sql, summary };
}

// What the workflow returns to the Web API (Record Decision) and the submitter email.
function contractResult(kind, plan, extra) {
  if (!plan.valid) return { status: 'rejected', errors: plan.errors };
  return Object.assign(kind === 'TEAM'
    ? { status: 'done', mode: plan.mode, teamName: plan.teamName, teamId: plan.teamId, requestId: plan.requestId, memberCount: plan.members.length }
    : { status: plan.autoApproved ? 'registered' : 'pending_classification_approval', productName: plan.productName, productId: plan.productId, classification: plan.classification, approval: plan.approval, requestId: plan.requestId }, extra || {});
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PR_T, platformContextSql, readContractInput, planTeam, planProduct, queueOperations, logGroupGrants, runnerLoadSql, runnerClaimSql, recordOperationResults, contractResult, prParse, prEsc };
}
