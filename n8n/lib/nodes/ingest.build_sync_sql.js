// Minerva – Git Ingest › Build Sync SQL
// Syncs merged human PRs into Snowflake. Product naming inputs (the product.json
// "snowflake" block) are checked with n8n/lib/naming.js and stored on
// DATA_PRODUCT / SOURCE_REGISTRY; the Product Provisioner builds from them.
/*@naming*/

const pr = $('Verify And Filter').first().json.pr;
const repo = $('Verify And Filter').first().json.repo;
const files = $('Select Minerva Files').all().map(i => i.json);
const got = $('Get File At Merge').all().map(i => i.json);
// Owning-entity list (DEC-28), loaded once by "Load Owning Entities".
const owningEntities = (() => { const v = ($input.first() || { json: {} }).json.OWNING_ENTITIES; try { return typeof v === 'string' ? JSON.parse(v) : (v || []); } catch (e) { return []; } })();
const esc = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''");
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
const T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const sha = esc(pr.merge_commit_sha), num = Number(pr.number), url = esc(pr.html_url);
const branch = String(pr.head.ref);
const actor = esc((pr.merged_by && pr.merged_by.login) || (pr.user && pr.user.login) || 'github');
const isAgent = branch.indexOf('agent/') === 0;
const rid = isAgent ? esc(branch.slice(6)) : '';
const out = [];
const add = sql => out.push({ json: { sql } });
const teamIdSql = name => '(SELECT TEAM_ID FROM ' + T + "TEAM WHERE TEAM_NAME = '" + esc(name) + "')";
const audit = (teamSql, reqSql, type, details) => add('INSERT INTO ' + T + 'AUDIT_EVENT (TEAM_ID, REQUEST_ID, EVENT_TYPE, ACTOR, DETAILS, SOURCE, GIT_PR_NUMBER, GIT_COMMIT_SHA) SELECT ' + teamSql + ', ' + reqSql + ", '" + type + "', '" + actor + "', PARSE_JSON('" + esc(JSON.stringify(details)) + "'), 'GITHUB', " + num + ", '" + sha + "'");
const decode = g => { const b = g && g.body; if (!b || !b.content) return null; try { return JSON.parse(Buffer.from(b.content, 'base64').toString('utf8')); } catch (e) { return null; } };
const roles = { data_leader: 'DATA_LEADER', data_owner: 'DATA_OWNER', architect: 'ARCHITECT', data_engineers: 'DATA_ENGINEER', data_consumers: 'DATA_CONSUMER', data_analysts: 'DATA_ANALYST' };
const lines = v => Array.isArray(v) ? v.join('\n') : String(v || '');
const teamsTouched = new Set(), productsTouched = new Set();
if (isAgent) add('UPDATE ' + T + 'TEAM_REQUEST SET GIT_PR_NUMBER = ' + num + ", GIT_PR_URL = '" + url + "', GIT_BRANCH = '" + esc(branch) + "', GIT_COMMIT_SHA = '" + sha + "', GIT_MERGED_AT = CURRENT_TIMESTAMP(), STATUS = 'MERGED', UPDATED_AT = CURRENT_TIMESTAMP() WHERE REQUEST_ID = '" + rid + "'");
files.forEach((f, i) => {
  const full = f.team + '__' + f.product;
  if (f.kind === 'team') {
    if (f.status === 'removed') {
      add('UPDATE ' + T + "TEAM SET IS_ACTIVE = FALSE, LAST_COMMIT_SHA = '" + sha + "', LAST_PR_URL = '" + url + "', UPDATED_AT = CURRENT_TIMESTAMP() WHERE TEAM_NAME = '" + esc(f.team) + "'");
      add('UPDATE ' + T + "DATA_PRODUCT SET IS_ACTIVE = FALSE, STATUS = 'RETIRED', UPDATED_AT = CURRENT_TIMESTAMP() WHERE TEAM_ID = " + teamIdSql(f.team));
      audit(teamIdSql(f.team), 'NULL', 'TEAM_RETIRED', { repo, file: f.filename, pr: num });
      teamsTouched.add(f.team);
      return;
    }
    const team = decode(got[i]);
    if (!team) return;
    teamsTouched.add(team.team_name);
    if (isAgent) {
      add('UPDATE ' + T + "TEAM SET LAST_COMMIT_SHA = '" + sha + "', LAST_PR_URL = '" + url + "', REPO_NAME = '" + esc(repo) + "' WHERE TEAM_NAME = '" + esc(team.team_name) + "'");
      audit(teamIdSql(team.team_name), "'" + rid + "'", 'GIT_MERGED', { repo, file: f.filename, pr: num, branch });
      return;
    }
    const requestId = uuid();
    add('MERGE INTO ' + T + "TEAM t USING (SELECT '" + esc(team.team_id || '') + "' AS TEAM_ID, '" + esc(team.team_name) + "' AS TEAM_NAME, '" + esc(team.area_code) + "' AS AREA_CODE, '" + esc(team.subgroup) + "' AS SUBGROUP, '" + esc(team.purpose) + "' AS PURPOSE) s ON t.TEAM_ID = s.TEAM_ID OR (s.TEAM_ID = '' AND t.TEAM_NAME = s.TEAM_NAME) WHEN MATCHED THEN UPDATE SET t.TEAM_NAME = s.TEAM_NAME, t.AREA_CODE = s.AREA_CODE, t.SUBGROUP = s.SUBGROUP, t.PURPOSE = s.PURPOSE, t.SOURCE = 'GITHUB', t.IS_ACTIVE = TRUE, t.REPO_NAME = '" + esc(repo) + "', t.LAST_COMMIT_SHA = '" + sha + "', t.LAST_PR_URL = '" + url + "', t.UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (TEAM_ID, TEAM_NAME, AREA_CODE, SUBGROUP, PURPOSE, SOURCE, REPO_NAME, GITHUB_TEAM_SLUG, LAST_COMMIT_SHA, LAST_PR_URL) VALUES (COALESCE(NULLIF(s.TEAM_ID, ''), UUID_STRING()), s.TEAM_NAME, s.AREA_CODE, s.SUBGROUP, s.PURPOSE, 'GITHUB', '" + esc(repo) + "', LOWER(REPLACE(s.TEAM_NAME, '_', '-')), '" + sha + "', '" + url + "')");
    add('DELETE FROM ' + T + 'TEAM_MEMBER WHERE TEAM_ID = ' + teamIdSql(team.team_name));
    const m = team.members || {}, gh = team.github_usernames || {}, rows = [];
    Object.keys(roles).forEach(k => { const v = m[k]; (Array.isArray(v) ? v : (v ? [v] : [])).forEach(e => { const em = String(e).toLowerCase(); rows.push("('" + esc(em) + "', '" + roles[k] + "', " + (gh[e] ? "'" + esc(gh[e]) + "'" : 'NULL') + ")"); }); });
    if (rows.length) add('INSERT INTO ' + T + 'TEAM_MEMBER (TEAM_ID, EMAIL, ROLE, GITHUB_USERNAME) SELECT ' + teamIdSql(team.team_name) + ', column1, column2, column3 FROM VALUES ' + rows.join(', '));
    add('INSERT INTO ' + T + "TEAM_REQUEST (REQUEST_ID, TEAM_ID, REQUEST_TYPE, STATUS, PAYLOAD, SOURCE, GIT_PR_NUMBER, GIT_PR_URL, GIT_BRANCH, GIT_COMMIT_SHA, GIT_MERGED_AT) SELECT '" + requestId + "', " + teamIdSql(team.team_name) + ", 'GITHUB_PR', 'MERGED', PARSE_JSON('" + esc(JSON.stringify(team)) + "'), 'GITHUB', " + num + ", '" + url + "', '" + esc(branch) + "', '" + sha + "', CURRENT_TIMESTAMP()");
    audit(teamIdSql(team.team_name), "'" + requestId + "'", 'TEAM_SYNCED_FROM_GIT', { repo, file: f.filename, status: f.status, pr: num, author: pr.user && pr.user.login, title: pr.title });
    return;
  }
  productsTouched.add(full);
  if (f.status === 'removed') {
    add('UPDATE ' + T + "DATA_PRODUCT SET IS_ACTIVE = FALSE, STATUS = 'RETIRED', LAST_COMMIT_SHA = '" + sha + "', LAST_PR_URL = '" + url + "', UPDATED_AT = CURRENT_TIMESTAMP() WHERE PRODUCT_NAME = '" + esc(full) + "'");
    audit(teamIdSql(f.team), 'NULL', 'PRODUCT_RETIRED', { repo, product: full, file: f.filename, pr: num });
    return;
  }
  const p = decode(got[i]);
  if (!p) return;
  const path = repo + '/teams/' + f.team + '/products/' + f.product + '/';
  if (isAgent) {
    add('UPDATE ' + T + "DATA_PRODUCT SET LAST_COMMIT_SHA = '" + sha + "', LAST_PR_URL = '" + url + "', REPO_PATH = '" + esc(path) + "', UPDATED_AT = CURRENT_TIMESTAMP() WHERE PRODUCT_NAME = '" + esc(full) + "'");
    audit(teamIdSql(f.team), "'" + rid + "'", 'GIT_MERGED', { repo, product: full, file: f.filename, pr: num, branch });
    return;
  }
  const a = p.approval || {};
  const needs = ['Confidential', 'Restricted'].includes(p.classification);
  const appr = needs ? (a.status === 'APPROVED' ? 'APPROVED' : 'PENDING_APPROVAL') : 'AUTO_APPROVED';
  const requestId = uuid();
  const v = { PRODUCT_ID: p.product_id || '', PRODUCT_NAME: full, SHORT_NAME: f.product, DISPLAY_NAME: p.display_name, DESCRIPTION: p.description, BUSINESS_PURPOSE: p.business_purpose, PRODUCT_OWNER: String(p.owner || '').toLowerCase(), CLASSIFICATION: p.classification, DOMAIN: p.domain, SOURCE_SYSTEMS: lines(p.source_systems), OUTPUT_PORTS: lines(p.output_ports), REFRESH_SLA: p.refresh_sla, CONSUMERS: lines(p.consumers), APPROVAL_STATUS: appr, APPROVED_BY: a.approved_by || '', APPROVAL_NOTE: a.note || '' };
  const cols = Object.keys(v);
  const sel = cols.map(c => "'" + esc(v[c]) + "' AS " + c).join(', ');
  const upd = cols.filter(c => c !== 'PRODUCT_ID').map(c => 't.' + c + ' = s.' + c).join(', ');
  add('MERGE INTO ' + T + 'DATA_PRODUCT t USING (SELECT ' + sel + ', ' + teamIdSql(f.team) + " AS TEAM_ID) s ON t.PRODUCT_ID = s.PRODUCT_ID OR (s.PRODUCT_ID = '' AND t.PRODUCT_NAME = s.PRODUCT_NAME) WHEN MATCHED THEN UPDATE SET " + upd + ", t.TEAM_ID = s.TEAM_ID, t.APPROVED_AT = IFF(s.APPROVED_BY = '', t.APPROVED_AT, COALESCE(t.APPROVED_AT, CURRENT_TIMESTAMP())), t.STATUS = IFF(s.APPROVAL_STATUS = 'PENDING_APPROVAL', 'PENDING_APPROVAL', IFF(t.SCHEMA_NAME IS NULL, 'REGISTERED', 'PROVISIONED')), t.IS_ACTIVE = TRUE, t.SOURCE = 'GITHUB', t.REPO_PATH = '" + esc(path) + "', t.LAST_COMMIT_SHA = '" + sha + "', t.LAST_PR_URL = '" + url + "', t.UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (" + cols.join(', ') + ", TEAM_ID, APPROVED_AT, STATUS, IS_ACTIVE, SOURCE, REPO_PATH, LAST_COMMIT_SHA, LAST_PR_URL) VALUES (COALESCE(NULLIF(s.PRODUCT_ID, ''), UUID_STRING()), " + cols.slice(1).map(c => 's.' + c).join(', ') + ", s.TEAM_ID, IFF(s.APPROVED_BY = '', NULL, CURRENT_TIMESTAMP()), IFF(s.APPROVAL_STATUS = 'PENDING_APPROVAL', 'PENDING_APPROVAL', 'REGISTERED'), TRUE, 'GITHUB', '" + esc(path) + "', '" + sha + "', '" + url + "')");
  // Naming inputs (DEC-24). Invalid values are reported, not stored.
  const sf = p.snowflake || {};
  const pidSql = '(SELECT PRODUCT_ID FROM ' + T + "DATA_PRODUCT WHERE PRODUCT_NAME = '" + esc(full) + "')";
  const team0 = (files.find(x => x.kind === 'team' && x.team === f.team) || {}).team || f.team;
  const nr = normalizeRegistration({ teamName: team0, areaCode: String(f.team).split('_')[0], displayName: f.product, keepName: true,
    owningEntity: sf.owning_entity, owningEntities, dataLayers: sf.data_layers || [], servingPurpose: sf.serving_purpose, sources: sf.sources || [] });
  if (nr.errors.length) {
    audit(teamIdSql(f.team), 'NULL', 'PRODUCT_NAMING_REJECTED', { repo, product: full, pr: num, errors: nr.errors });
  } else {
    add('UPDATE ' + T + "DATA_PRODUCT SET OWNING_ENTITY = '" + esc(nr.owningEntity) + "', OWNING_ENTITY_LEVEL = '" + esc(nr.owningEntityLevel) + "', DATA_LAYERS = PARSE_JSON('" + esc(JSON.stringify(nr.dataLayers)) + "')::ARRAY, SERVING_PURPOSE = " + (nr.servingPurpose ? "'" + esc(nr.servingPurpose) + "'" : 'NULL') + ', SOURCES_UNKNOWN = ' + (nr.sourcesUnknown ? 'TRUE' : 'FALSE') + " WHERE PRODUCT_NAME = '" + esc(full) + "'");
    for (const x of nr.sources) {
      add('MERGE INTO ' + T + "SOURCE_REGISTRY r USING (SELECT '" + esc(x.system) + "' AS N, '" + esc(x.instance) + "' AS I, " + pidSql + " AS P) s ON r.SRC_SYS_NAME = s.N AND r.SRC_SYS_INSTANCE = s.I WHEN NOT MATCHED THEN INSERT (SRC_SYS_NAME, SRC_SYS_INSTANCE, IS_CDP, SOURCE_KIND, DISPLAY_NAME, STATUS, PROPOSED_BY, PROPOSED_FOR_PRODUCT) VALUES (s.N, s.I, " + (x.cdp ? 'TRUE' : 'FALSE') + ", '" + x.kind + "', '" + esc(x.displayName + (x.instance ? ' ' + x.instance : '')) + "', 'PROPOSED', '" + esc(String(p.owner || actor).toLowerCase()) + "', s.P)");
    }
    const match = nr.sources.map(x => "(SRC_SYS_NAME = '" + esc(x.system) + "' AND SRC_SYS_INSTANCE = '" + esc(x.instance) + "')").join(' OR ');
    add('UPDATE ' + T + 'DATA_PRODUCT SET SOURCE_IDS = ' + (nr.sources.length ? '(SELECT ARRAY_AGG(SOURCE_ID) FROM ' + T + 'SOURCE_REGISTRY WHERE ' + match + ')' : 'ARRAY_CONSTRUCT()') + " WHERE PRODUCT_NAME = '" + esc(full) + "'");
  }
  add('INSERT INTO ' + T + "TEAM_REQUEST (REQUEST_ID, TEAM_ID, REQUEST_TYPE, STATUS, PAYLOAD, SOURCE, GIT_PR_NUMBER, GIT_PR_URL, GIT_BRANCH, GIT_COMMIT_SHA, GIT_MERGED_AT) SELECT '" + requestId + "', " + teamIdSql(f.team) + ", 'PRODUCT_GITHUB_PR', 'MERGED', PARSE_JSON('" + esc(JSON.stringify(p)) + "'), 'GITHUB', " + num + ", '" + url + "', '" + esc(branch) + "', '" + sha + "', CURRENT_TIMESTAMP()");
  audit(teamIdSql(f.team), "'" + requestId + "'", 'PRODUCT_SYNCED_FROM_GIT', { repo, product: full, approval: appr, file: f.filename, status: f.status, pr: num, author: pr.user && pr.user.login });
});
const meta = { teams: Array.from(teamsTouched), products: Array.from(productsTouched), isAgent };
return out.map(o => ({ json: Object.assign(o.json, { meta: JSON.stringify(meta) }) }));
