// Minerva – Access Provisioner › Plan Access
// Sandbox (SND) team access, DEC-24 names: <TEAM>_SND_DATACONSUMER /
// _DATAENGINEER persona roles and <TEAM>_SND_WH. Teams have no database
// (DEC-25); product databases come from the Product Provisioner. Humans get
// persona roles only, never Proc roles, and own nothing.
/*@naming*/

const parse = v => { if (!v) return []; try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return []; } };
const uq = u => '"' + String(u).toUpperCase().replace(/"/g, '""') + '"';
const sq = v => "'" + String(v).replace(/'/g, "''") + "'";
const displayName = e => String(e).split('@')[0].split('_').map(p => p.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('-')).join(' ');
const POLICY = 'MINERVA_AGENTIC.SECURITY.MINERVA_SSO_ONLY';
const out = [];
const seen = new Set();
for (const item of $input.all()) {
  const t = item.json;
  if (!t.TEAM_ID || seen.has(t.TEAM_ID)) continue;
  seen.add(t.TEAM_ID);
  const tn = resolveTeamNames(t.TEAM_NAME, 'SBX');
  const N = String(t.TEAM_NAME).toUpperCase();
  const WH = tn.warehouse.name;
  const base = { teamId: t.TEAM_ID, teamName: N, requestId: t.REQUEST_ID || '' };
  const add = (kind, sql, extra) => out.push({ json: Object.assign({}, base, { kind, sql }, extra || {}) });
  const active = t.IS_ACTIVE === true || t.IS_ACTIVE === 'true' || t.IS_ACTIVE === 1;
  const desired = new Map();
  if (active) {
    for (const d of buildTeamDdl(tn)) add('setup', d.sql);
    for (const g of buildMemberGrants(tn, parse(t.MEMBERS_JSON), parse(t.MAP_JSON))) desired.set(g.role + '|' + g.user, g);
  }
  for (const g of desired.values()) {
    add('user', 'CREATE USER IF NOT EXISTS ' + uq(g.user) + ' LOGIN_NAME = ' + sq(g.email) + ' EMAIL = ' + sq(g.email) + ' DISPLAY_NAME = ' + sq(displayName(g.email)) + ' TYPE = PERSON DEFAULT_ROLE = ' + g.role + ' DEFAULT_WAREHOUSE = ' + WH + " COMMENT = 'Minerva team member (SSO login by email; managed by n8n)'", { user: g.user, email: g.email });
    add('user', 'ALTER USER ' + uq(g.user) + ' SET DISABLED = FALSE', { user: g.user, email: g.email });
    add('user', 'ALTER USER ' + uq(g.user) + ' SET AUTHENTICATION POLICY ' + POLICY, { user: g.user, email: g.email });
  }
  for (const g of desired.values()) add('grant', g.sql.replace(/TO USER .*$/, 'TO USER ' + uq(g.user)), { role: g.role, user: g.user, email: g.email, tier: g.level });
  for (const c of parse(t.CURRENT_JSON)) {
    if (!c || desired.has(c.role + '|' + c.user)) continue;
    add('revoke', 'REVOKE ROLE ' + c.role + ' FROM USER ' + uq(c.user), { role: c.role, user: c.user, email: String(c.user).toLowerCase(), tier: '' });
  }
}
return out;
