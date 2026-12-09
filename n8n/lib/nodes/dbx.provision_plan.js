// Minerva – Databricks Provisioner › Plan (branch platform/databricks, DEC-37/DEC-38).
// Called by the Web API after a reviewer approves a request for a team on Databricks. Writes the same
// Snowflake records as main's Save Team / Register Data Product (platform_records.js), then queues what
// the Databricks provisioner Lambda builds in the sandbox (SBX): the team's serverless SQL warehouse and
// Proc service principals, or the product catalog and schemas (buildDbxEnvDdl). DEV, UAT and PROD come
// later, through the Environment Promoter. People get access through Okta persona groups (SCIM), logged
// as PENDING grants. dryRun = 'true' returns the plan and writes nothing.
/*@naming*/
/*@platform_records*/
/*@naming_dbx*/

const PLATFORM = 'DATABRICKS', STAGE = 'SBX';
const { inp } = $('Prepare').first().json;
const ctx = $input.first().json;
const roleMap = prParse(ctx.ROLE_ACCESS, []) || [];
const envs = prParse(ctx.ENVIRONMENTS, []) || [];
const envStatus = (envs.find(e => e.platform === PLATFORM && e.stage === STAGE) || {}).status || 'NOT_DEPLOYED';
const fail = errors => [{ json: { valid: false, dryRun: inp.dryRun, statements: [], result: { status: 'rejected', errors } } }];

if (inp.platform !== PLATFORM) return fail(['This workflow provisions Databricks teams; the request is for ' + (inp.platform || 'no platform') + '.']);
if (!['TEAM', 'PRODUCT'].includes(inp.kind)) return fail(['Unknown request kind ' + inp.kind + '.']);

const where = envStatus === 'READY' ? 'The Databricks runner builds it within 15 minutes.' : 'It is built as soon as the Databricks sandbox is live (now ' + envStatus + ').';
let plan, ops = [], grants = [], names = null;

if (inp.kind === 'TEAM') {
  plan = planTeam(inp, ctx);
  if (!plan.valid) return fail(plan.errors);
  const oe = tok(plan.teamName), t = resolveDbxTeamNames(plan.teamName, oe, STAGE);
  names = t;
  ops.push({ stage: STAGE, action: 'create_team_env', target: t.warehouse.name, spec: {
    team: t.team, owningEntity: oe, stage: STAGE, dataEnv: t.dataEnv, platEnv: t.platEnv,
    workspaces: t.workspaces, warehouse: t.warehouse, groups: t.groups, servicePrincipals: t.servicePrincipals,
    calls: buildDbxTeamOps(t),
  } });
  grants = buildMemberGrants({ env: t.dataEnv, roles: { dataEngineer: t.groups.dataEngineer, dataConsumer: t.groups.dataConsumer } }, plan.roster, roleMap)
    .map(g => ({ group: g.role, email: g.email, level: g.level, stage: STAGE }));
} else {
  plan = planProduct(inp, ctx);
  if (!plan.valid) return fail(plan.errors);
  const n = plan.norm;
  names = resolveDbxNames({ team: n.team, owningEntity: n.owningEntity, product: n.product, dataLayers: n.dataLayers, servingPurpose: n.servingPurpose, sources: n.sources });
  if (names.errors.length) return fail(names.errors);
  const e = names.environments[STAGE];
  // Service principals are named here and resolved to application IDs by the Lambda; the catalog
  // binding to the compute workspace is added there too, from the workspace IDs it holds.
  const calls = buildDbxEnvDdl(names, STAGE, { displayName: inp.payload.displayName, classification: plan.classification }, null, null);
  ops.push({ stage: STAGE, action: 'create_product_env', target: e.compute.catalog, spec: {
    productId: plan.productId, productName: plan.productName, classification: plan.classification,
    team: names.team, owningEntity: names.owningEntity, product: names.product, stage: STAGE, dataEnv: e.dataEnv, platEnv: e.platEnv,
    catalog: e.compute.catalog, lakehouseCatalog: e.lakehouse.catalog, workspaces: { lakehouse: e.lakehouse.workspace, compute: e.compute.workspace },
    servicePrincipals: [e.compute.servicePrincipal, e.lakehouse.servicePrincipal], externalLocations: Object.assign({}, e.lakehouse.externalLocations, e.compute.externalLocations),
    calls,
  } });
}

const ref = { teamId: plan.teamId, productId: plan.productId, submissionId: inp.submissionId, requestId: plan.requestId, actor: inp.reviewer };
const queued = queueOperations(PLATFORM, ops, ref);
const statements = plan.sql.concat(queued.sql, logGroupGrants(PLATFORM, grants, ref));
const next = inp.kind === 'TEAM'
  ? 'Team ' + plan.teamName + ' is recorded in Snowflake with Databricks as its primary warehouse. Its sandbox SQL warehouse ' + names.warehouse.name + ' and Proc service principals are queued. ' + where + ' People get access through the Okta groups ' + names.groups.dataEngineer + ' and ' + names.groups.dataConsumer + '.'
  : (plan.autoApproved
    ? plan.productName + ' is registered. Its empty sandbox catalog ' + names.environments[STAGE].compute.catalog + ' (' + names.environments[STAGE].compute.schemas.map(s => s.name).join(', ') + ') is queued. ' + where
    : plan.productName + ' is registered and waits for the Data Owner classification approval; its sandbox catalog is built after that. ' + where);
const result = contractResult(inp.kind, plan, {
  platform: PLATFORM, environment: STAGE, environmentStatus: envStatus,
  operations: ops.map((o, i) => ({ opId: queued.opIds[i], stage: o.stage, action: o.action, target: o.target })),
  groupGrants: grants.length, next, dryRun: inp.dryRun || undefined,
});
return [{ json: { valid: true, dryRun: inp.dryRun, statements, result } }];
