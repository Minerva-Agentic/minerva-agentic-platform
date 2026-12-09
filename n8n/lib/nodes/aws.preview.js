// Minerva – AWS Name Preview › Render Preview (branch platform/aws, DEC-37 platform contract).
// Called by main's Web API (/api/preview) through REF_TARGET_PLATFORM.PREVIEW_WORKFLOW_ID.
// Input: request = JSON of an already-validated registration (naming.js normalizeRegistration
// output, or a team name). Output: platform-neutral rows the global intake site renders as-is.
/*@naming*/
/*@naming_aws*/

let r = {};
try { r = JSON.parse(String($input.first().json.request || '{}')); } catch (e) { r = {}; }
const rows = [], errors = [];
const row = (k, v, note) => rows.push({ k, v: (Array.isArray(v) ? v : [v]).filter(Boolean).map(String), note: note || '' });
const team = String(r.team || '').toUpperCase();
if (!/^[A-Z][A-Z0-9_]{1,80}$/.test(team)) errors.push('Team name is missing.');
else if (r.kind === 'PRODUCT') {
  const n = resolveAwsNames({ team, owningEntity: r.owningEntity, product: r.product, dataLayers: r.dataLayers, servingPurpose: r.servingPurpose, sources: r.sources || [] });
  errors.push(...n.errors);
  const s = n.environments.SBX;
  row('Lakehouse account', s.lakehouse.acctAbbr, s.lakehouse.accountId);
  row('Source bucket', s.lakehouse.buckets.src);
  if (s.lakehouse.databases.length) row('Raw databases', s.lakehouse.databases.map(d => d.name));
  row('Compute account', s.compute.acctAbbr, s.compute.accountId);
  row('Data product bucket', s.compute.buckets.dp);
  row('Glue databases', s.compute.databases.map(d => d.name));
  row('Athena workgroup', s.compute.workgroup);
  row('Proc roles', [s.compute.roles.procDataEngineer, s.lakehouse.roles.procIngestionEngineer], 'service identities only');
  row('Promotion path', ['DEV', 'UAT', 'PROD'].map(k => n.environments[k].compute.databases[0].name + ' (' + n.environments[k].compute.acctAbbr + ')'));
} else {
  const oe = tok(team), t = resolveAwsTeamNames(team, oe, 'SBX'), e = AWS_STAGES.SBX;
  const lh = acctAbbr(e.platEnv, 'lakehouse'), cmp = acctAbbr(e.platEnv, 'compute');
  row('Accounts', [lh + ' ' + AWS_ACCOUNTS[lh], cmp + ' ' + AWS_ACCOUNTS[cmp]]);
  row('Athena workgroup', t.workgroup);
  row('Proc roles', [oe + '_' + e.platEnv + '_procdataengineer', oe + '_' + e.platEnv + '_procingestionengineer'], 'service identities only');
  row('Groups', [t.groups.dataConsumer, t.groups.dataEngineer]);
}
return [{ json: { platform: 'AWS', title: 'On AWS (sandbox shown)', rows, errors } }];
