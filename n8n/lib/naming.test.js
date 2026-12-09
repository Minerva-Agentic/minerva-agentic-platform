// Run: node --test n8n/lib/naming.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { tok, owningEntityChoices, matchOwningEntity, normalizeRegistration, resolveNames, buildEnvDdl, SOURCE_CATALOG, resolveTeamNames, buildTeamDdl, buildMemberGrants } = require("./naming.js");

const base = { teamName: 'CORP_EHS', areaCode: 'CORP', displayName: 'EHS Incidents' };

test('tok normalizes to lowercase underscores', () => {
  assert.equal(tok('  Salesforce  Incident-Management '), 'salesforce_incident_management');
  assert.equal(tok('R&D'), 'r_and_d');
});

test('defaults: team owns, curated only, sources unknown, repeated team word dropped', () => {
  const r = normalizeRegistration(base);
  assert.deepEqual(r.errors, []);
  assert.equal(r.owningEntity, 'corp_ehs');
  assert.equal(r.owningEntityLevel, 'SUBGROUP');
  assert.equal(r.product, 'incidents');
  assert.deepEqual(r.dataLayers, ['curated']);
  assert.equal(r.sourcesUnknown, true);
  assert.equal(r.dbBase, 'corp_ehs_incidents');
  assert.match(r.warnings[0], /Dropped "ehs"/);
});

test('without a list: the team or its enterprise (area); others are rejected with the choices', () => {
  assert.equal(normalizeRegistration({ ...base, owningEntity: 'corp' }).owningEntityLevel, 'ENTERPRISE');
  assert.equal(normalizeRegistration({ ...base, owningEntity: 'Corporate Functions' }).owningEntity, 'corp');
  assert.equal(normalizeRegistration({ ...base, owningEntity: 'ehs' }).owningEntity, 'corp_ehs');
  const bad = normalizeRegistration({ ...base, owningEntity: 'spec' });
  assert.match(bad.errors[0], /not on the owning-entity list.*corp_ehs \(subgroup.*corp \(enterprise: Corporate Functions\)/);
});

const LIST = [
  { ENTITY_CODE: 'corp', DISPLAY_NAME: 'Corporate Functions', ENTITY_LEVEL: 'ENTERPRISE', PARENT_CODE: null, ALIASES: '["corporate functions"]' },
  { ENTITY_CODE: 'corp_hse', DISPLAY_NAME: 'Health, Safety & Environment', ENTITY_LEVEL: 'FUNCTION', PARENT_CODE: 'corp', ALIASES: '["hse"]' },
  { ENTITY_CODE: 'corp_ehs', DISPLAY_NAME: 'CORP EHS', ENTITY_LEVEL: 'SUBGROUP', PARENT_CODE: 'corp_hse', ALIASES: '["ehs"]' },
  { ENTITY_CODE: 'corp_fin', DISPLAY_NAME: 'CORP FIN', ENTITY_LEVEL: 'SUBGROUP', PARENT_CODE: 'corp', ALIASES: '["fin"]' },
];

test('with the list: choices walk up from the team, siblings are not offered', () => {
  const c = owningEntityChoices('CORP_EHS', 'CORP', LIST);
  assert.deepEqual(c.map(x => x.code + ':' + x.level), ['corp_ehs:SUBGROUP', 'corp_hse:FUNCTION', 'corp:ENTERPRISE']);
  assert.equal(matchOwningEntity('Function: corp_hse - Health, Safety & Environment', c).code, 'corp_hse');
  const r = normalizeRegistration({ ...base, owningEntity: 'HSE', owningEntities: LIST });
  assert.deepEqual([r.owningEntity, r.owningEntityLevel, r.dbBase], ['corp_hse', 'FUNCTION', 'corp_hse_incidents']);
  assert.match(normalizeRegistration({ ...base, owningEntity: 'corp_fin', owningEntities: LIST }).errors[0], /not on the owning-entity list/);
});

test('a team missing from the list still gets itself and its area; stored values are kept', () => {
  assert.deepEqual(owningEntityChoices('SPEC_NEW', 'SPEC', LIST).map(x => x.code), ['spec_new', 'spec']);
  const r = normalizeRegistration({ ...base, owningEntity: 'corp_old_fn', owningEntityLevel: 'FUNCTION' });
  assert.deepEqual([r.errors, r.owningEntity, r.owningEntityLevel], [[], 'corp_old_fn', 'FUNCTION']);
});

test('keepName leaves a stored short name alone', () => {
  assert.equal(normalizeRegistration({ ...base, displayName: 'EHS_INCIDENTS', keepName: true }).product, 'ehs_incidents');
});

test('environment words are rejected', () => {
  assert.match(normalizeRegistration({ ...base, displayName: 'Incidents Prod' }).errors.join(), /environment word/);
});

test('serving needs a purpose; purpose without serving is dropped', () => {
  assert.match(normalizeRegistration({ ...base, dataLayers: 'curated,serving' }).errors.join(), /needs a purpose/);
  const r = normalizeRegistration({ ...base, dataLayers: 'curated', servingPurpose: 'reporting' });
  assert.equal(r.servingPurpose, '');
  assert.match(normalizeRegistration({ ...base, dataLayers: 'gold' }).errors.join(), /Unknown data layer/);
});

test('sources: JSON objects, strings, unknown markers, dedupe', () => {
  const r = normalizeRegistration({
    ...base,
    sources: JSON.stringify([
      { system: 'SAP', instance: 'TC2' },
      { system: 'Salesforce', instance: 'Incident Management', cdp: 'yes' },
      'SAP/TC2',
      'not sure yet',
    ]),
  });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.sources.map(s => [s.system, s.instance, s.cdp]), [['sap', 'tc2', false], ['sfdc', 'incident_management', true]]);
  assert.equal(r.sourcesUnknown, false);
  assert.equal(normalizeRegistration({ ...base, sources: 'Not sure' }).sourcesUnknown, true);
});

test('duplicate database base is rejected', () => {
  assert.match(normalizeRegistration({ ...base, existingBases: ['CORP_EHS_INCIDENTS'] }).errors.join(), /already exists/);
});

test('resolveNames builds the LH_/CMP_ layout per environment', () => {
  const r = normalizeRegistration({
    ...base, dataLayers: ['curated', 'serving', 'internal'], servingPurpose: 'Reporting',
    sources: [{ system: 'SAP', instance: 'TC2' }, { system: 'Salesforce', instance: 'Incident Management', cdp: true }],
  });
  const n = resolveNames({ ...r, tSize: 'MEDIUM' });
  const snd = n.environments.SBX;
  assert.equal(snd.database, 'CORP_EHS_INCIDENTS_SND');
  assert.equal(n.environments.UAT.database, 'CORP_EHS_INCIDENTS_QA');
  assert.equal(n.environments.PROD.database, 'CORP_EHS_INCIDENTS_PRD');
  assert.deepEqual(snd.schemas.map(s => s.name), [
    'LH_SAP_TC2', 'LH_SAP_TC2_RAW_SERVING',
    'LH_CDP_SFDC_INCIDENT_MANAGEMENT', 'LH_SFDC_INCIDENT_MANAGEMENT_RAW_SERVING',
    'CMP_CURATED', 'CMP_SERVING_REPORTING', 'CMP_INTERNAL',
  ]);
  assert.equal(snd.roles.procDataEngineer, 'CORP_EHS_SND_PROCDATAENGINEER');
  assert.equal(snd.warehouse.name, 'CORP_EHS_SND_WH');
});

test('SND and DEV warehouses are always XSMALL', () => {
  const n = resolveNames({ ...normalizeRegistration(base), tSize: 'LARGE' });
  assert.equal(n.environments.SBX.warehouse.size, 'XSMALL');
  assert.equal(n.environments.DEV.warehouse.size, 'XSMALL');
  assert.equal(n.environments.PROD.warehouse.size, 'LARGE');
});

test('function-level owner changes the database, not the team roles', () => {
  const n = resolveNames(normalizeRegistration({ ...base, owningEntity: 'corp' }));
  assert.equal(n.environments.SBX.database, 'CORP_INCIDENTS_SND');
  assert.equal(n.environments.SBX.roles.procDataEngineer, 'CORP_EHS_SND_PROCDATAENGINEER');
});

test('SND DDL: ownership split, managed access, no human grants, XSMALL', () => {
  const r = normalizeRegistration({ ...base, sources: [{ system: 'SAP', instance: 'TC2' }] });
  const ddl = buildEnvDdl(resolveNames(r), 'SBX', { displayName: "O'Brien Incidents", classification: 'Internal' });
  const sql = ddl.map(d => d.sql).join('\n');
  assert.match(sql, /CREATE DATABASE IF NOT EXISTS CORP_EHS_INCIDENTS_SND COMMENT = 'Minerva snd data product O''Brien Incidents/);
  assert.match(sql, /GRANT OWNERSHIP ON SCHEMA CORP_EHS_INCIDENTS_SND\.LH_SAP_TC2 TO ROLE CORP_EHS_SND_PROCINGESTIONENGINEER/);
  assert.match(sql, /GRANT OWNERSHIP ON SCHEMA CORP_EHS_INCIDENTS_SND\.CMP_CURATED TO ROLE CORP_EHS_SND_PROCDATAENGINEER/);
  assert.match(sql, /WITH MANAGED ACCESS/);
  assert.match(sql, /ALTER WAREHOUSE CORP_EHS_SND_WH SET WAREHOUSE_SIZE = 'XSMALL'/);
  assert.doesNotMatch(sql, /TO USER/);
  // SND is registration-only (OC-08): the product database and its schemas carry no persona grants.
  assert.doesNotMatch(sql, /ON (DATABASE|SCHEMA|FUTURE \w+ IN SCHEMA) CORP_EHS_INCIDENTS_SND\S* TO ROLE CORP_EHS_SND_(DATAENGINEER|DATACONSUMER)\b/);
  assert.ok(ddl.filter(d => d.kind === 'tag').length >= 3);
});

test('unsafe identifiers are refused', () => {
  const n = resolveNames(normalizeRegistration(base));
  n.environments.SBX.database = 'X; DROP DATABASE Y';
  assert.throws(() => buildEnvDdl(n, 'SBX', {}), /Unsafe identifier/);
});

test('source catalog: aliases map to the controlled abbreviation', () => {
  const r = normalizeRegistration(Object.assign({}, base, { sources: ['Salesforce / Incident Management', { system: 'S/4HANA', instance: 'P01' }, 'SharePoint/EHS Site', 'xlsx'] }));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.sources.map(s => s.system + '/' + s.instance), ['sfdc/incident_management', 'sap_s4/p01', 'sharepoint/ehs_site', 'excel/']);
  assert.equal(r.sources[2].kind, 'MANUAL');
});

test('source catalog: unknown systems are refused with a suggestion; other: is a proposal', () => {
  const bad = normalizeRegistration(Object.assign({}, base, { sources: ['Sapp ecc/TC2'] }));
  assert.match(bad.errors.join(' '), /not in the Minerva source list.*sap \(SAP ERP \(ECC\)\)/);
  const other = normalizeRegistration(Object.assign({}, base, { sources: ['other: Mainframe VSAM / PRD1'] }));
  assert.deepEqual(other.errors, []);
  assert.equal(other.sources[0].system, 'mainframe_vsam');
  assert.equal(other.sources[0].catalog, false);
  assert.match(other.warnings.join(' '), /proposal/);
  const trusted = normalizeRegistration(Object.assign({}, base, { sources: [{ system: 'mainframe_vsam', instance: 'prd1' }], sourcesTrusted: true }));
  assert.deepEqual(trusted.errors, []);
});

test('catalog codes are unique, name-safe and their aliases do not collide', () => {
  const codes = SOURCE_CATALOG.map(c => c[0]);
  assert.equal(new Set(codes).size, codes.length);
  for (const c of codes) assert.match(c, /^[a-z][a-z0-9_]*$/);
  const seen = {};
  for (const [code, name, , , aliases] of SOURCE_CATALOG) for (const k of [code, name].concat(aliases).map(tok)) {
    assert.ok(!seen[k] || seen[k] === code, k + ' maps to both ' + seen[k] + ' and ' + code);
    seen[k] = code;
  }
});

test('team names and persona grants: no Proc roles for people, read-only in PRD', () => {
  const t = resolveTeamNames('CORP_EHS', 'PROD');
  assert.equal(t.warehouse.name, 'CORP_EHS_PRD_WH');
  const g = buildMemberGrants(t, [{ email: 'a_b@cargill.com', role: 'DATA_ENGINEER' }, { email: 'c_d@cargill.com', role: 'ARCHITECT' }]);
  assert.deepEqual(g.map(x => x.role), ['CORP_EHS_PRD_DATACONSUMER', 'CORP_EHS_PRD_DATACONSUMER']);
  const dev = buildMemberGrants(resolveTeamNames('CORP_EHS', 'DEV'), [{ email: 'a_b@cargill.com', role: 'DATA_OWNER' }, { email: 'a_b@cargill.com', role: 'DATA_ENGINEER' }]);
  assert.deepEqual(dev.map(x => x.role), ['CORP_EHS_DEV_DATAENGINEER']);
  for (const d of buildTeamDdl(resolveTeamNames('CORP_EHS', 'DEV'))) assert.doesNotMatch(d.sql, /_PROC\w* TO USER/);
});

test('product DDL: engineers write CMP_ only in DEV and never create schemas', () => {
  const n = resolveNames(normalizeRegistration(Object.assign({}, base, { sources: ['SAP/TC2'] })));
  const dev = buildEnvDdl(n, 'DEV', {}).map(d => d.sql);
  assert.ok(dev.some(s => /GRANT CREATE TABLE, CREATE VIEW ON SCHEMA \S+\.CMP_CURATED TO ROLE CORP_EHS_DEV_DATAENGINEER/.test(s)));
  assert.ok(!dev.some(s => /CREATE SCHEMA ON DATABASE/.test(s)));
  assert.ok(!dev.some(s => /ON SCHEMA \S+\.LH_\S+ TO ROLE \S+_DATA(ENGINEER|CONSUMER)/.test(s)));
  const prd = buildEnvDdl(n, 'PROD', {}).map(d => d.sql);
  assert.ok(!prd.some(s => /CREATE TABLE, CREATE VIEW ON SCHEMA .* TO ROLE \S+_DATAENGINEER/.test(s)));
});

test('DEC-35: a data product name (OE_PRODUCT_ENV) is at most 63 characters', () => {
  const { MAX_PRODUCT_NAME } = require('./naming.js');
  assert.equal(MAX_PRODUCT_NAME, 63);
  // corp_ehs_ (9) + product + _prd (4): a 50-character product is exactly 63.
  const ok = normalizeRegistration({ ...base, displayName: 'a'.repeat(50) });
  assert.deepEqual(ok.errors, []);
  for (const e of Object.values(resolveNames({ team: 'CORP_EHS', owningEntity: ok.owningEntity, product: ok.product, dataLayers: ['curated'] }).environments)) assert.ok(e.database.length <= 63, e.database);
  const long = normalizeRegistration({ ...base, displayName: 'a'.repeat(51) });
  assert.equal(long.errors.length, 1);
  assert.match(long.errors[0], /too long: .* is 64 characters and the limit is 63.*by 1 character\./);
});
