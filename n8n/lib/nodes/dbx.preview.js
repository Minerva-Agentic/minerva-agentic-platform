// Minerva – Databricks Name Preview › Render Preview (branch platform/databricks, DEC-37 platform contract).
// Called by main's Web API (/api/preview) through REF_TARGET_PLATFORM.PREVIEW_WORKFLOW_ID.
// Input: request = JSON of an already-validated registration (naming.js normalizeRegistration
// output, or a team name). Output: platform-neutral rows the global intake site renders as-is.
/*@naming*/
/*@naming_dbx*/

let r = {};
try { r = JSON.parse(String($input.first().json.request || '{}')); } catch (e) { r = {}; }
const rows = [], errors = [];
const row = (k, v, note) => rows.push({ k, v: (Array.isArray(v) ? v : [v]).filter(Boolean).map(String), note: note || '' });
const team = String(r.team || '').toUpperCase();
if (!/^[A-Z][A-Z0-9_]{1,80}$/.test(team)) errors.push('Team name is missing.');
else if (r.kind === 'PRODUCT') {
  const n = resolveDbxNames({ team, owningEntity: r.owningEntity, product: r.product, dataLayers: r.dataLayers, servingPurpose: r.servingPurpose, sources: r.sources || [] });
  errors.push(...n.errors);
  const s = n.environments.SBX;
  row('Compute workspace', s.compute.workspace, s.compute.acctAbbr + ' ' + s.compute.accountId);
  row('Catalog', s.compute.catalog);
  row('Schemas', s.compute.schemas.map(x => x.name));
  if (s.lakehouse.schemas.length) row('Source schemas', s.lakehouse.schemas.map(x => s.lakehouse.catalog + '.' + x.name), s.lakehouse.workspace);
  row('Data product bucket', s.compute.buckets.dp);
  row('SQL warehouse', s.compute.warehouse.name, 'serverless, ' + s.compute.warehouse.clusterSize);
  row('Service principals', [s.compute.servicePrincipal, s.lakehouse.servicePrincipal], 'service identities only');
  row('Promotion path', ['DEV', 'UAT', 'PROD'].map(k => n.environments[k].compute.catalog + ' (' + n.environments[k].compute.workspace + ')'));
} else {
  const t = resolveDbxTeamNames(team, tok(team), 'SBX');
  row('Workspaces', [t.workspaces.lakehouse, t.workspaces.compute]);
  row('SQL warehouse', t.warehouse.name, 'serverless, ' + t.warehouse.clusterSize);
  row('Service principals', [t.servicePrincipals.procDataEngineer, t.servicePrincipals.procIngestionEngineer], 'service identities only');
  row('Groups', [t.groups.dataConsumer, t.groups.dataEngineer]);
}
return [{ json: { platform: 'DATABRICKS', title: 'On Databricks (sandbox shown)', rows, errors } }];
