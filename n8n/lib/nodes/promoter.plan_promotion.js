// Minerva – Environment Promoter › Plan Promotion
// Teams (SBX -> DEV) get the team-level objects for the target environment:
// Proc roles, persona roles and the warehouse. Products (-> DEV, UAT, PROD) get
// their product database built from DATA_PRODUCT.RESOLVED_NAMES (DEC-24/25);
// names are never built here. Members get persona roles only (never Proc).
/*@naming*/

const req = $('Promotion Request').first().json;
const c = $input.first().json || {};
const parse = v => { if (!v) return []; try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return []; } };
const order = ['SBX', 'DEV', 'UAT', 'PROD'];
const X = String(req.toEnv || '').toUpperCase();
const type = String(req.objectType || '').toUpperCase();
const isProduct = type === 'PRODUCT';
const from = isProduct ? c.PRODUCT_STAGE : c.TEAM_STAGE;
const names = isProduct ? (parse(c.RESOLVED_NAMES_JSON) || null) : null;
let reason = '';
if (!c.TEAM_ID || (isProduct && !c.PRODUCT_ID)) reason = 'Object not found.';
else if (order.indexOf(X) < 1) reason = 'Target environment must be DEV, UAT or PROD.';
else if (order.indexOf(from) !== order.indexOf(X) - 1) reason = 'Cannot promote from ' + from + ' to ' + X + '.';
else if (!isProduct && X !== 'DEV') reason = 'Teams are promoted only from SBX to DEV; products move to UAT and PROD.';
else if (isProduct && X === 'DEV' && c.TEAM_STAGE === 'SBX') reason = 'The team ' + c.TEAM_NAME + ' must be confirmed and promoted to DEV before its data products.';
else if (isProduct && (!names || !names.environments || !names.environments[X])) reason = 'Product ' + c.PRODUCT_NAME + ' has no resolved names (DATA_PRODUCT.RESOLVED_NAMES); run the Product Provisioner for it first.';
const base = { valid: !reason, reason, type, objectId: isProduct ? c.PRODUCT_ID : c.TEAM_ID, objectName: isProduct ? c.PRODUCT_NAME : c.TEAM_NAME, teamId: c.TEAM_ID, fromEnv: from || '', toEnv: X };
if (reason) return [{ json: Object.assign({}, base, { kind: 'noop', sql: 'SELECT 1', objects: '{}' }) }];

let ddl, team, objects;
if (isProduct) {
  const e = names.environments[X];
  team = { team: names.team, env: e.env, warehouse: e.warehouse, roles: e.roles };
  ddl = buildEnvDdl(names, X, { displayName: c.DISPLAY_NAME || c.PRODUCT_NAME, classification: c.CLASSIFICATION });
  objects = { database: e.database, schemas: e.schemas.map(s => s.name), warehouse: e.warehouse.name, roles: Object.values(e.roles) };
} else {
  team = resolveTeamNames(c.TEAM_NAME, X);
  ddl = buildTeamDdl(team);
  objects = { warehouse: team.warehouse.name, roles: Object.values(team.roles) };
}
const members = buildMemberGrants(team, parse(c.MEMBERS_JSON), parse(c.MAP_JSON));
const out = ddl.map(d => ({ json: Object.assign({}, base, { kind: d.kind, sql: d.sql }) }))
  .concat(members.map(m => ({ json: Object.assign({}, base, { kind: 'member', sql: m.sql, email: m.email, role: m.role, level: m.level }) })));
return out.map(o => { o.json.objects = JSON.stringify(objects); return o; });
