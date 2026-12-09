// Minerva – AWS Provisioner › Plan (branch platform/aws, DEC-37/DEC-38).
// Called by the Web API after a reviewer approves a request for a team on AWS. Writes the same
// Snowflake records as main's Save Team / Register Data Product (platform_records.js), then queues
// what the AWS provisioner Lambda builds in the sandbox (SBX). DEV, UAT and PROD come later, through
// the Environment Promoter. People get access through Okta persona groups, logged as PENDING grants.
// dryRun = 'true' returns the plan and writes nothing.
/*@naming*/
/*@platform_records*/
/*@naming_aws*/

const PLATFORM = 'AWS', STAGE = 'SBX';
const { inp } = $('Prepare').first().json;
const ctx = $input.first().json;
const roleMap = prParse(ctx.ROLE_ACCESS, []) || [];
const envs = prParse(ctx.ENVIRONMENTS, []) || [];
const envStatus = (envs.find(e => e.platform === PLATFORM && e.stage === STAGE) || {}).status || 'NOT_DEPLOYED';
const fail = errors => [{ json: { valid: false, dryRun: inp.dryRun, statements: [], result: { status: 'rejected', errors } } }];

if (inp.platform !== PLATFORM) return fail(['This workflow provisions AWS teams; the request is for ' + (inp.platform || 'no platform') + '.']);
if (!['TEAM', 'PRODUCT'].includes(inp.kind)) return fail(['Unknown request kind ' + inp.kind + '.']);

const st = AWS_STAGES[STAGE];
const lh = acctAbbr(st.platEnv, 'lakehouse'), cmp = acctAbbr(st.platEnv, 'compute');
const where = envStatus === 'READY' ? 'The AWS runner builds it within 15 minutes.' : 'It is built as soon as the AWS sandbox is live (now ' + envStatus + ').';
let plan, ops = [], grants = [], names = null;

if (inp.kind === 'TEAM') {
  plan = planTeam(inp, ctx);
  if (!plan.valid) return fail(plan.errors);
  const oe = tok(plan.teamName), t = resolveAwsTeamNames(plan.teamName, oe, STAGE);
  names = { workgroup: t.workgroup, groups: t.groups, procRoles: { dataEngineer: oe + '_' + st.platEnv + '_procdataengineer', ingestionEngineer: oe + '_' + st.platEnv + '_procingestionengineer' } };
  ops.push({ stage: STAGE, action: 'create_team_env', target: t.workgroup, spec: {
    team: t.team, owningEntity: oe, stage: STAGE, dataEnv: st.dataEnv, platEnv: st.platEnv,
    lakehouse: { acctAbbr: lh, accountId: AWS_ACCOUNTS[lh], procRole: names.procRoles.ingestionEngineer, buckets: ['src', 'scripts', 'engasset'].map(p => bucketName(lh, oe, p)) },
    compute: { acctAbbr: cmp, accountId: AWS_ACCOUNTS[cmp], procRole: names.procRoles.dataEngineer, workgroup: t.workgroup, buckets: ['dp', 'scripts', 'engasset'].map(p => bucketName(cmp, oe, p)) },
    groups: t.groups,
  } });
  grants = buildMemberGrants({ env: st.dataEnv, roles: { dataEngineer: t.groups.dataEngineer, dataConsumer: t.groups.dataConsumer } }, plan.roster, roleMap)
    .map(g => ({ group: g.role, email: g.email, level: g.level, stage: STAGE }));
} else {
  plan = planProduct(inp, ctx);
  if (!plan.valid) return fail(plan.errors);
  const n = plan.norm;
  names = resolveAwsNames({ team: n.team, owningEntity: n.owningEntity, product: n.product, dataLayers: n.dataLayers, servingPurpose: n.servingPurpose, sources: n.sources });
  if (names.errors.length) return fail(names.errors);
  const e = names.environments[STAGE];
  ops.push({ stage: STAGE, action: 'create_product_env', target: e.compute.databases[0].name, spec: {
    productId: plan.productId, productName: plan.productName, classification: plan.classification,
    team: names.team, owningEntity: names.owningEntity, product: names.product, stage: STAGE, dataEnv: e.dataEnv, platEnv: e.platEnv,
    lakehouse: e.lakehouse, compute: e.compute, groups: e.groups,
  } });
}

const ref = { teamId: plan.teamId, productId: plan.productId, submissionId: inp.submissionId, requestId: plan.requestId, actor: inp.reviewer };
const queued = queueOperations(PLATFORM, ops, ref);
const statements = plan.sql.concat(queued.sql, logGroupGrants(PLATFORM, grants, ref));
const sbx = inp.kind === 'TEAM'
  ? 'Team ' + plan.teamName + ' is recorded in Snowflake with AWS as its primary warehouse. Its sandbox Athena workgroup ' + names.workgroup + ' and Proc roles are queued. ' + where + ' People get access through the Okta groups ' + names.groups.dataEngineer + ' and ' + names.groups.dataConsumer + '.'
  : (plan.autoApproved
    ? plan.productName + ' is registered. Its empty sandbox Glue databases (' + names.environments[STAGE].compute.databases.map(d => d.name).join(', ') + ') are queued. ' + where
    : plan.productName + ' is registered and waits for the Data Owner classification approval; its sandbox is built after that. ' + where);
const result = contractResult(inp.kind, plan, {
  platform: PLATFORM, environment: STAGE, environmentStatus: envStatus,
  operations: ops.map((o, i) => ({ opId: queued.opIds[i], stage: o.stage, action: o.action, target: o.target })),
  groupGrants: grants.length, next: sbx, dryRun: inp.dryRun || undefined,
});
return [{ json: { valid: true, dryRun: inp.dryRun, statements, result } }];
