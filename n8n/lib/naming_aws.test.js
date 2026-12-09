// Run: node --test n8n/lib/naming_aws.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeRegistration } = require('./naming.js');
const { AWS_STAGES, resolveAwsNames, resolveAwsTeamNames, bucketName, validateAwsNames } = require('./naming_aws.js');

// Same registration path as Snowflake: normalizeRegistration -> names.
const reg = normalizeRegistration({
  teamName: 'CORP_EHS', areaCode: 'CORP', displayName: 'EHS Incidents',
  dataLayers: 'curated, serving', servingPurpose: 'reporting',
  sources: ['SAP/TC2', { system: 'sap', instance: 'tcf', cdp: true }],
});
const names = resolveAwsNames({ team: reg.team, owningEntity: reg.owningEntity, product: reg.product, dataLayers: reg.dataLayers, servingPurpose: reg.servingPurpose, sources: reg.sources });
const dev = names.environments.DEV, qa = names.environments.UAT, prd = names.environments.PROD, snd = names.environments.SBX;

test('four stages; UAT (qa) is hosted on the dev platform accounts', () => {
  assert.deepEqual(Object.keys(names.environments), ['SBX', 'DEV', 'UAT', 'PROD']);
  assert.equal(qa.dataEnv, 'qa');
  assert.equal(qa.platEnv, 'dev');
  assert.equal(qa.lakehouse.acctAbbr, 'dev-lh1');
  assert.equal(qa.compute.acctAbbr, 'dev-cmp1');
  assert.equal(prd.compute.acctAbbr, 'prd-cmp1');
  assert.equal(snd.lakehouse.acctAbbr, 'snd-lh1');
  assert.equal(prd.compute.accountId, '971402661764');
});

test('lakehouse Glue databases follow lh_<CDP>_[SRC_SYS_NAME]_<SRC_SYS_INSTANCE>_[DATA_ENV]', () => {
  const dbs = dev.lakehouse.databases.map(d => d.name);
  assert.ok(dbs.includes('lh_sap_tc2_dev'));
  assert.ok(dbs.includes('lh_sap_tc2_dev_raw_serving'));
  assert.ok(dbs.includes('lh_cdp_sap_tcf_dev'));
  assert.ok(dbs.includes('lh_sap_tcf_dev_raw_serving'));
  assert.ok(qa.lakehouse.databases.some(d => d.name === 'lh_sap_tc2_qa'));
});

test('compute Glue databases follow [OWNING_ENTITY]_[PRODUCT_NAME]_[DATA_ENV]_[LAYER]<_PURPOSE>, no cmp_ prefix', () => {
  assert.deepEqual(dev.compute.databases.map(d => d.name), ['corp_ehs_incidents_dev_curated', 'corp_ehs_incidents_dev_serving_reporting']);
  assert.deepEqual(prd.compute.databases.map(d => d.name), ['corp_ehs_incidents_prd_curated', 'corp_ehs_incidents_prd_serving_reporting']);
});

test('S3 prefixes follow the standard', () => {
  const raw = dev.lakehouse.databases.find(d => d.name === 'lh_sap_tc2_dev');
  const cdp = dev.lakehouse.databases.find(d => d.name === 'lh_cdp_sap_tcf_dev');
  const rs = dev.lakehouse.databases.find(d => d.name === 'lh_sap_tc2_dev_raw_serving');
  assert.equal(raw.s3Prefix, 'raw/current/dev/sap_tc2/');
  assert.equal(cdp.s3Prefix, 'raw/cdp/dev/sap_tcf/');
  assert.equal(rs.s3Prefix, 'raw_serving/dev/src/sap_tc2/');
  assert.equal(qa.compute.databases[0].s3Prefix, 'curated/qa/corp_ehs/incidents/');
  assert.equal(dev.compute.databases[1].s3Prefix, 'serving/dev/corp_ehs/incidents/reporting/');
});

test('buckets: [AWS_ACCT_ABBR]-[OWNING_ENTITY]-[purpose]-[ACCOUNT_ID], hyphens only', () => {
  assert.equal(dev.compute.buckets.dp, 'dev-cmp1-corp-ehs-dp-767950760209');
  assert.equal(dev.lakehouse.buckets.src, 'dev-lh1-corp-ehs-src-406647706920');
  assert.equal(qa.compute.buckets.dp, dev.compute.buckets.dp, 'qa shares the dev-hosted bucket; DATA_ENV is in the prefix');
  assert.equal(prd.compute.buckets.dp, 'prd-cmp1-corp-ehs-dp-971402661764');
});

test('Proc roles: [OWNING_ENTITY]_[PLAT_ENV]_[ROLE_NAME]; ingestion in lakehouse, data engineering in compute', () => {
  assert.equal(dev.lakehouse.roles.procIngestionEngineer, 'corp_ehs_dev_procingestionengineer');
  assert.equal(qa.compute.roles.procDataEngineer, 'corp_ehs_dev_procdataengineer');
  assert.equal(prd.compute.roles.procDataEngineer, 'corp_ehs_prd_procdataengineer');
});

test('compute reads lakehouse through resource links to the lakehouse account', () => {
  const link = dev.compute.resourceLinks.find(l => l.name === 'lh_sap_tc2_dev');
  assert.deepEqual(link.target, { accountId: '406647706920', database: 'lh_sap_tc2_dev' });
});

test('workgroup and persona groups per stage', () => {
  const t = resolveAwsTeamNames('CORP_EHS', 'corp_ehs', 'UAT');
  assert.equal(t.workgroup, 'corp_ehs_qa_wg');
  assert.equal(t.groups.dataConsumer, 'CORP_EHS_QA_DATACONSUMER');
});

test('a valid registration has no AWS naming errors', () => {
  assert.deepEqual(names.errors, []);
});

test('an owning entity too long for S3 is reported, not truncated', () => {
  const long = resolveAwsNames({ team: 'corp_ehs', owningEntity: 'corporate_environment_health_and_safety_global', product: 'incidents', dataLayers: ['curated'], sources: [] });
  assert.ok(long.errors.some(e => /S3 bucket name is \d+ characters; the AWS limit is 63/.test(e)));
});

test('bucket names need a known account', () => {
  assert.throws(() => bucketName('dev-cmp9', 'corp_ehs', 'dp'), /No account ID/);
});

test('every stage maps to a known platform environment', () => {
  for (const s of Object.values(AWS_STAGES)) assert.ok(['snd', 'dev', 'prd'].includes(s.platEnv));
});
