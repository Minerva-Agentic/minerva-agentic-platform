// Run: node --test n8n/lib/naming_dbx.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeRegistration } = require('./naming.js');
const D = require('./naming_dbx.js');

const reg = normalizeRegistration({ teamName: 'CORP_EHS', areaCode: 'CORP', displayName: 'EHS Incidents', dataLayers: ['curated', 'serving'], servingPurpose: 'reporting',
  sources: [{ system: 'sap', instance: 'tcf', cdp: true }, { system: 'salesforce', instance: '' }] });
const n = { team: 'CORP_EHS', owningEntity: reg.owningEntity, product: reg.product, dataLayers: reg.dataLayers, servingPurpose: reg.servingPurpose, sources: reg.sources };
const names = D.resolveDbxNames(n);

test('stages: UAT (qa) runs on the dev workspaces; PROD on prd', () => {
  assert.deepEqual(names.errors, []);
  const u = names.environments.UAT;
  assert.equal(u.dataEnv, 'qa'); assert.equal(u.platEnv, 'dev');
  assert.equal(u.compute.workspace, 'minerva-dev-compute-001');
  assert.equal(u.lakehouse.workspace, 'minerva-dev-lakehouse-001');
  assert.equal(names.environments.PROD.compute.workspace, 'minerva-prod-compute-001');
  assert.equal(u.compute.accountId, '767950760209');
});

test('compute catalog is the product name per stage (as the Snowflake database), schemas per layer', () => {
  const s = names.environments.SBX;
  assert.equal(s.compute.catalog, 'corp_ehs_incidents_snd');
  assert.deepEqual(s.compute.schemas.map(x => x.name), ['curated', 'serving_reporting']);
  assert.equal(s.compute.schemas[1].location, 's3://snd-cmp1-corp-ehs-dbx-dp-328450220029/serving/snd/corp_ehs/incidents/reporting/');
  assert.deepEqual(s.compute.readOnlyCatalogs, ['lh_snd']);
});

test('lakehouse catalog lh_<data_env>, cdp marker and raw_serving per source, data in the lakehouse account', () => {
  const l = names.environments.DEV.lakehouse;
  assert.equal(l.catalog, 'lh_dev');
  assert.deepEqual(l.schemas.map(x => x.name), ['cdp_sap_tcf', 'sap_tcf_raw_serving', 'sfdc', 'sfdc_raw_serving']);
  assert.equal(l.schemas[0].location, 's3://dev-lh1-corp-ehs-dbx-src-406647706920/raw/cdp/dev/sap_tcf/');
  assert.equal(l.buckets.src, 'dev-lh1-corp-ehs-dbx-src-406647706920');
});

test('Proc identities are service principals [oe]_[plat_env]_[role]; groups keep the Snowflake persona names', () => {
  const p = names.environments.PROD;
  assert.equal(p.compute.servicePrincipal, 'corp_ehs_prd_procdataengineer');
  assert.equal(p.lakehouse.servicePrincipal, 'corp_ehs_prd_procingestionengineer');
  assert.equal(p.groups.dataConsumer, 'CORP_EHS_PRD_DATACONSUMER');
  assert.equal(p.compute.warehouse.name, 'corp_ehs_prd_wh');
});

test('DDL: no person writes in SND or PROD; engineers write only in DEV; catalog bound to its workspace', () => {
  const sql = st => D.buildDbxEnvDdl(names, st, { displayName: 'EHS Incidents', classification: 'Internal' }, {}, { compute: 123 }).map(x => x.sql || JSON.stringify(x.api)).join('\n');
  assert.doesNotMatch(sql('SBX'), /CORP_EHS_SND_DATA/);
  assert.doesNotMatch(sql('PROD'), /MODIFY|CREATE TABLE/);
  assert.match(sql('DEV'), /GRANT CREATE TABLE, MODIFY ON SCHEMA corp_ehs_incidents_dev\.curated TO `CORP_EHS_DEV_DATAENGINEER`/);
  assert.match(sql('DEV'), /"workspace_id":123/);
  assert.match(sql('UAT'), /CREATE CATALOG IF NOT EXISTS corp_ehs_incidents_qa MANAGED LOCATION 's3:\/\/dev-cmp1-corp-ehs-dbx-dp-767950760209\/catalog\/qa\/corp_ehs\/incidents\/'/);
  assert.match(sql('UAT'), /ALTER CATALOG corp_ehs_incidents_qa OWNER TO `corp_ehs_dev_procdataengineer`/);
});

test('SQL grants use the service principal application ID when known', () => {
  const ops = D.buildDbxEnvDdl(names, 'DEV', {}, { corp_ehs_dev_procdataengineer: 'aaaa-1111' });
  assert.ok(ops.some(o => o.sql === 'ALTER CATALOG corp_ehs_incidents_dev OWNER TO `aaaa-1111`'));
});

test('unsafe identifiers are refused', () => {
  const bad = JSON.parse(JSON.stringify(names)); bad.environments.DEV.compute.catalog = 'x; DROP CATALOG y';
  assert.throws(() => D.buildDbxEnvDdl(bad, 'DEV', {}), /Unsafe identifier/);
});

test('team ops: serverless warehouse sized XSMALL in snd/dev, people only through groups', () => {
  const t = D.resolveDbxTeamNames('CORP_EHS', 'corp_ehs', 'PROD', 'medium');
  const ops = D.buildDbxTeamOps(t);
  assert.equal(ops[0].api.body.enable_serverless_compute, true);
  assert.equal(ops[0].api.body.cluster_size, 'Small');
  assert.equal(D.resolveDbxTeamNames('CORP_EHS', 'corp_ehs', 'DEV', 'large').warehouse.clusterSize, '2X-Small');
  const m = D.buildDbxMemberships(t, [{ email: 'A_B@cargill.com', role: 'DATA_ENGINEER' }, { email: 'c_d@cargill.com', role: 'DATA_OWNER' }]);
  assert.deepEqual(m, [{ group: 'CORP_EHS_PRD_DATACONSUMER', email: 'a_b@cargill.com', level: 'DATACONSUMER' }, { group: 'CORP_EHS_PRD_DATACONSUMER', email: 'c_d@cargill.com', level: 'DATACONSUMER' }]);
});

test('bucket names stay within 63 characters and the catalog within DEC-35', () => {
  const long = D.resolveDbxNames({ ...n, owningEntity: 'a'.repeat(30), product: 'p' });
  assert.ok(long.errors.some(e => /S3 bucket name is 6[4-9]/.test(e)));
});
