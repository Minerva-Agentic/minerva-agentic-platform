// Minerva naming on Databricks (branch platform/databricks, DEC-36; docs/databricks/naming-databricks.md).
// Databricks on AWS with Unity Catalog, mapped onto the Minerva "New Naming Convention
// (Multi Account)": one lakehouse and one compute workspace per PLAT_ENV, each paired with
// the AWS account of the same alias; storage stays in that account; DATA_ENV is in the names.
// Pure; no I/O. Works in Node (require) and in the browser after naming.js (globals).

/* global tok, MINERVA_ENVS */
const _dbxBase = (typeof module !== 'undefined' && module.exports) ? require('./naming.js') : { tok, MINERVA_ENVS };

// Stage -> DATA_ENV (stage of the data) and PLAT_ENV (which workspaces and AWS accounts host it).
const DBX_STAGES = {
  SBX: { dataEnv: 'snd', platEnv: 'snd' },
  DEV: { dataEnv: 'dev', platEnv: 'dev' },
  UAT: { dataEnv: 'qa', platEnv: 'dev' },
  PROD: { dataEnv: 'prd', platEnv: 'prd' },
};

// AWS_ACCT_ABBR -> account ID (Minerva AWS Organization o-ywop7sdo7u). Not secrets.
const DBX_AWS_ACCOUNTS = {
  'snd-lh1': '203967157252', 'snd-cmp1': '328450220029',
  'dev-lh1': '406647706920', 'dev-cmp1': '767950760209',
  'prd-lh1': '103218011436', 'prd-cmp1': '971402661764',
};

// PDF account alias for an abbreviation; the paired workspace carries the same name.
const DBX_ALIAS = { lh1: 'lakehouse-001', cmp1: 'compute-001' };
const DBX_LIMITS = { bucket: 63, uc: 255, catalog: 63 /* DEC-35 */, warehouse: 100 };
const DBX_LAYERS = ['curated', 'serving', 'internal'];
const DBX_SIZES = { XSMALL: '2X-Small', SMALL: 'X-Small', MEDIUM: 'Small', LARGE: 'Medium', XLARGE: 'Large' };

const dus = parts => parts.filter(Boolean).join('_');
const dhy = parts => parts.filter(Boolean).join('-').replace(/_/g, '-');
const dslash = parts => parts.filter(Boolean).join('/') + '/';

function dbxAcctAbbr(platEnv, kind) { return platEnv + '-' + (kind === 'lakehouse' ? 'lh1' : 'cmp1'); }
function dbxWorkspaceName(abbr) { const [env, k] = abbr.split('-'); return 'minerva-' + (env === 'prd' ? 'prod' : env) + '-' + DBX_ALIAS[k]; }

// [AWS_ACCT_ABBR]-[OWNING_ENTITY]-dbx-[src|dp|engasset]-[ACCOUNT_ID]
// "dbx" keeps these apart from the AWS-warehouse buckets of the same owning entity (OC-28).
function dbxBucketName(abbr, owningEntity, purpose, accounts) {
  const id = (accounts || DBX_AWS_ACCOUNTS)[abbr];
  if (!id) throw new Error('No account ID for ' + abbr);
  return dhy([abbr, owningEntity, 'dbx', purpose, id]);
}
// Unity Catalog external location for a bucket: lowercase_underscore, no account ID.
const dbxExternalLocation = (abbr, owningEntity, purpose) => dus([abbr.replace('-', '_'), owningEntity, purpose]);

// Team-level names for one stage: SQL warehouse, account groups, Proc service principals.
function resolveDbxTeamNames(team, owningEntity, stage, tSize) {
  const st = DBX_STAGES[stage];
  if (!st) throw new Error('Unknown environment stage: ' + stage);
  const t = _dbxBase.tok(team), oe = _dbxBase.tok(owningEntity || team);
  const size = ['snd', 'dev'].includes(st.dataEnv) ? 'XSMALL' : (String(tSize || '').toUpperCase() || 'XSMALL');
  return {
    team: t, stage, dataEnv: st.dataEnv, platEnv: st.platEnv,
    workspaces: { lakehouse: dbxWorkspaceName(dbxAcctAbbr(st.platEnv, 'lakehouse')), compute: dbxWorkspaceName(dbxAcctAbbr(st.platEnv, 'compute')) },
    // Serverless SQL warehouse in the compute workspace, like the Snowflake TEAM_ENV_WH.
    warehouse: { name: dus([t, st.dataEnv, 'wh']), size, clusterSize: DBX_SIZES[size] || '2X-Small', autoStopMins: 5 },
    // Account groups keep the Snowflake persona names (synced from Okta by SCIM).
    groups: { dataEngineer: dus([t, st.dataEnv, 'dataengineer']).toUpperCase(), dataConsumer: dus([t, st.dataEnv, 'dataconsumer']).toUpperCase() },
    // Proc identities are service principals: [OWNING_ENTITY]_[PLAT_ENV]_[ROLE_NAME]. Never people.
    servicePrincipals: { procIngestionEngineer: dus([oe, st.platEnv, 'procingestionengineer']), procDataEngineer: dus([oe, st.platEnv, 'procdataengineer']) },
  };
}

// Every Databricks object for every stage. n has the shape of resolveNames() in naming.js:
// { team, owningEntity, product, dataLayers, servingPurpose, sources: [{system, instance, cdp}], tSize? }
function resolveDbxNames(n, accounts) {
  const acc = accounts || DBX_AWS_ACCOUNTS;
  const oe = _dbxBase.tok(n.owningEntity || n.team), product = _dbxBase.tok(n.product);
  const layers = DBX_LAYERS.filter(l => (n.dataLayers || ['curated']).includes(l));
  const purpose = _dbxBase.tok(n.servingPurpose);
  const environments = {};
  for (const stage of Object.keys(DBX_STAGES)) {
    const { dataEnv, platEnv } = DBX_STAGES[stage];
    const lh = dbxAcctAbbr(platEnv, 'lakehouse'), cmp = dbxAcctAbbr(platEnv, 'compute');
    const team = resolveDbxTeamNames(n.team, oe, stage, n.tSize);
    const srcBucket = dbxBucketName(lh, oe, 'src', acc), dpBucket = dbxBucketName(cmp, oe, 'dp', acc);
    // Lakehouse: catalog lh_<data_env> (the "lh" marker of the PDF), one schema per source and layer.
    const lhSchemas = [];
    for (const s of n.sources || []) {
      const label = dus([s.system, s.instance]);
      lhSchemas.push({ name: dus([s.cdp ? 'cdp' : '', s.system, s.instance]), layer: 'raw', source: label, cdp: !!s.cdp, system: s.system, instance: s.instance || '',
        location: 's3://' + srcBucket + '/' + dslash(['raw', s.cdp ? 'cdp' : 'current', dataEnv, label]) });
      lhSchemas.push({ name: dus([s.system, s.instance, 'raw_serving']), layer: 'raw_serving', source: label, cdp: !!s.cdp, system: s.system, instance: s.instance || '',
        location: 's3://' + srcBucket + '/' + dslash(['raw_serving', dataEnv, 'src', label]) });
    }
    // Compute: catalog = the product's name in this stage (same as the Snowflake database), one schema per layer.
    const catalog = dus([oe, product, dataEnv]);
    const cmpSchemas = layers.map(l => ({ name: dus([l, l === 'serving' ? purpose : '']), layer: l,
      location: 's3://' + dpBucket + '/' + dslash([l, dataEnv, oe, product, l === 'serving' ? purpose : '']) }));
    environments[stage] = {
      dataEnv, platEnv,
      lakehouse: {
        acctAbbr: lh, accountId: acc[lh], workspace: team.workspaces.lakehouse,
        catalog: dus(['lh', dataEnv]), schemas: lhSchemas,
        buckets: { src: srcBucket, engasset: dbxBucketName(lh, oe, 'engasset', acc) },
        externalLocations: { src: dbxExternalLocation(lh, oe, 'src') },
        servicePrincipal: team.servicePrincipals.procIngestionEngineer,
      },
      compute: {
        acctAbbr: cmp, accountId: acc[cmp], workspace: team.workspaces.compute,
        catalog, catalogLocation: 's3://' + dpBucket + '/' + dslash(['catalog', dataEnv, oe, product]), schemas: cmpSchemas,
        buckets: { dp: dpBucket, engasset: dbxBucketName(cmp, oe, 'engasset', acc) },
        externalLocations: { dp: dbxExternalLocation(cmp, oe, 'dp') },
        // The lakehouse catalog is bound read-only to the compute workspace (the UC stand-in for resource links).
        readOnlyCatalogs: [dus(['lh', dataEnv])],
        servicePrincipal: team.servicePrincipals.procDataEngineer,
        warehouse: team.warehouse,
      },
      groups: team.groups,
    };
  }
  const out = { version: 1, platform: 'DATABRICKS', convention: 'DEC-36 (Minerva New Naming Convention, multi-account, Unity Catalog)',
    team: _dbxBase.tok(n.team), owningEntity: oe, product, dataLayers: layers, servingPurpose: purpose, environments };
  out.errors = validateDbxNames(out);
  return out;
}

function validateDbxNames(names) {
  const errors = [];
  const check = (kind, name, re, max) => {
    if (!re.test(name)) errors.push(kind + ' name has invalid characters: ' + name);
    if (name.length > max) errors.push(kind + ' name is ' + name.length + ' characters; the limit is ' + max + ': ' + name);
  };
  const seen = new Set(), uc = /^[a-z0-9_]+$/;
  for (const [stage, e] of Object.entries(names.environments)) {
    for (const side of [e.lakehouse, e.compute]) {
      for (const b of Object.values(side.buckets)) { if (seen.has(b)) continue; seen.add(b); check('S3 bucket', b, /^[a-z0-9][a-z0-9-]*[a-z0-9]$/, DBX_LIMITS.bucket); }
      for (const s of side.schemas) check('Schema (' + stage + ')', s.name, uc, DBX_LIMITS.uc);
      check('Service principal', side.servicePrincipal, uc, DBX_LIMITS.uc);
    }
    check('Catalog', e.compute.catalog, uc, DBX_LIMITS.catalog);
    check('SQL warehouse', e.compute.warehouse.name, uc, DBX_LIMITS.warehouse);
  }
  return Array.from(new Set(errors));
}

// Databricks SQL (Unity Catalog) and REST calls for one stage, the counterpart of buildEnvDdl in naming.js.
// Run by the Databricks provisioner as the stage's Proc service principals, never as a person.
// sp: { name -> applicationId } for service principals (SQL grants name SPs by application ID).
// Returns [{kind, sql?, api?: {method, path, body}}]; kind 'tag' is best effort.
function buildDbxEnvDdl(names, stage, meta, sp, workspaceIds) {
  const e = names.environments[stage];
  if (!e) throw new Error('Unknown environment stage: ' + stage);
  const esc = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const id = v => { if (!/^[a-z][a-z0-9_]*$/.test(v)) throw new Error('Unsafe identifier: ' + v); return v; };
  const who = v => '`' + String((sp || {})[v] || v).replace(/`/g, '') + '`';
  const grp = v => '`' + String(v).replace(/`/g, '') + '`';
  const loc = v => { if (!/^s3:\/\/[a-z0-9][a-z0-9.-]*[a-z0-9]\/[a-z0-9_/]*$/.test(v)) throw new Error('Unsafe location: ' + v); return v; };
  const C = id(e.compute.catalog), LH = id(e.lakehouse.catalog);
  const PDE = who(e.compute.servicePrincipal), PIN = who(e.lakehouse.servicePrincipal);
  const DE = grp(e.groups.dataEngineer), DC = grp(e.groups.dataConsumer);
  const ws = workspaceIds || {};
  const out = [], add = (kind, x) => out.push(Object.assign({ kind }, x));
  const what = 'Minerva ' + e.dataEnv + ' data product ' + (meta.displayName || names.product) + ' (' + (meta.classification || 'unclassified') + ')';

  // Compute catalog: owned by the Proc data engineer, bound only to this stage's compute workspace.
  add('catalog', { sql: 'CREATE CATALOG IF NOT EXISTS ' + C + " MANAGED LOCATION '" + loc(e.compute.catalogLocation) + "' COMMENT '" + esc(what) + "'" });
  add('catalog', { sql: 'ALTER CATALOG ' + C + ' OWNER TO ' + PDE });
  add('catalog', { api: { method: 'PATCH', path: '/api/2.1/unity-catalog/catalogs/' + C, body: { isolation_mode: 'ISOLATED' } } });
  if (ws.compute) add('catalog', { api: { method: 'PATCH', path: '/api/2.1/unity-catalog/bindings/catalog/' + C, body: { add: [{ workspace_id: Number(ws.compute), binding_type: 'BINDING_TYPE_READ_WRITE' }] } } });
  if (e.dataEnv !== 'snd') add('grant', { sql: 'GRANT USE CATALOG ON CATALOG ' + C + ' TO ' + DC });

  // Lakehouse source schemas: owned and loaded by the Proc ingestion engineer; readable by the data engineer SP.
  if (e.lakehouse.schemas.length) add('grant', { sql: 'GRANT USE CATALOG ON CATALOG ' + LH + ' TO ' + PDE });
  for (const s of e.lakehouse.schemas) {
    const S = LH + '.' + id(s.name);
    add('schema', { sql: 'CREATE SCHEMA IF NOT EXISTS ' + S + " MANAGED LOCATION '" + loc(s.location) + "' COMMENT '" + esc('Lakehouse ' + s.layer + ' for source ' + s.source + '; loaded only by the ingestion workflow') + "'" });
    add('schema', { sql: 'ALTER SCHEMA ' + S + ' OWNER TO ' + PIN });
    add('schema', { sql: 'GRANT USE SCHEMA, SELECT ON SCHEMA ' + S + ' TO ' + PDE });
  }
  // Compute layer schemas. People: none in SND; read in DEV/QA/PRD; engineers write only in DEV.
  for (const s of e.compute.schemas) {
    const S = C + '.' + id(s.name);
    add('schema', { sql: 'CREATE SCHEMA IF NOT EXISTS ' + S + " MANAGED LOCATION '" + loc(s.location) + "' COMMENT '" + esc('Compute ' + s.layer + ' layer') + "'" });
    add('schema', { sql: 'ALTER SCHEMA ' + S + ' OWNER TO ' + PDE });
    if (e.dataEnv === 'snd') continue;
    add('grant', { sql: 'GRANT USE SCHEMA, SELECT ON SCHEMA ' + S + ' TO ' + DC });
    if (e.dataEnv === 'dev') add('grant', { sql: 'GRANT CREATE TABLE, MODIFY ON SCHEMA ' + S + ' TO ' + DE });
  }
  // Tags (Minerva tag names, lowercase as Unity Catalog stores them).
  const tags = pairs => pairs.filter(p => p[1] !== '' && p[1] != null).map(p => "'" + p[0] + "' = '" + esc(p[1]) + "'").join(', ');
  add('tag', { sql: 'ALTER CATALOG ' + C + ' SET TAGS (' + tags([['owning_entity', names.owningEntity], ['product_name', names.product], ['data_env', e.dataEnv], ['plat_env', e.platEnv], ['classification', meta.classification || '']]) + ')' });
  for (const s of e.lakehouse.schemas) add('tag', { sql: 'ALTER SCHEMA ' + LH + '.' + s.name + ' SET TAGS (' + tags([['data_layer', s.layer], ['src_sys_name', s.system], ['src_sys_instance', s.instance], ['cdp', s.cdp ? 'true' : 'false']]) + ')' });
  for (const s of e.compute.schemas) add('tag', { sql: 'ALTER SCHEMA ' + C + '.' + s.name + ' SET TAGS (' + tags([['data_layer', s.layer]]) + ')' });
  return out;
}

// Team-level objects for one stage: the serverless SQL warehouse and who may use it.
// Returns [{kind, api}]. Proc service principals and account groups are created by the
// Okta/SCIM sync and the provisioner's identity step, not here.
function buildDbxTeamOps(t) {
  if (!/^[a-z][a-z0-9_]*$/.test(t.warehouse.name)) throw new Error('Unsafe warehouse name: ' + t.warehouse.name);
  return [
    { kind: 'warehouse', api: { method: 'POST', path: '/api/2.0/sql/warehouses', body: {
      name: t.warehouse.name, cluster_size: t.warehouse.clusterSize, min_num_clusters: 1, max_num_clusters: 1,
      auto_stop_mins: t.warehouse.autoStopMins, enable_serverless_compute: true, warehouse_type: 'PRO',
      tags: { custom_tags: [{ key: 'team', value: t.team }, { key: 'data_env', value: t.dataEnv }] } } } },
    { kind: 'warehouse', note: 'set permissions once the warehouse id is known',
      api: { method: 'PUT', path: '/api/2.0/permissions/warehouses/{id}', body: { access_control_list: [
        { service_principal_name: t.servicePrincipals.procDataEngineer, permission_level: 'CAN_MANAGE' },
        { group_name: t.groups.dataEngineer, permission_level: 'CAN_USE' },
        { group_name: t.groups.dataConsumer, permission_level: 'CAN_USE' }] } } },
  ];
}

// Persona grants for people are group memberships (SCIM from Okta), never Proc service principals.
// members: [{email, role}]; same tiering as buildMemberGrants in naming.js. Returns [{group, email, level}].
function buildDbxMemberships(t, members, map) {
  const tierOf = {};
  for (const r of map || []) if (r && r.member) tierOf[r.member] = /ENGINEER/.test(String(r.tier)) ? 'DATAENGINEER' : 'DATACONSUMER';
  const best = new Map();
  for (const m of members || []) {
    if (!m || !m.email) continue;
    const tier = tierOf[m.role] || (m.role === 'DATA_ENGINEER' ? 'DATAENGINEER' : 'DATACONSUMER');
    const level = tier === 'DATAENGINEER' && t.dataEnv !== 'prd' ? 'DATAENGINEER' : 'DATACONSUMER';
    const email = String(m.email).toLowerCase(), prev = best.get(email);
    if (!prev || (prev === 'DATACONSUMER' && level === 'DATAENGINEER')) best.set(email, level);
  }
  return Array.from(best, ([email, level]) => {
    const group = level === 'DATAENGINEER' ? t.groups.dataEngineer : t.groups.dataConsumer;
    if (/PROC/i.test(group)) throw new Error('Refusing to put a person in a Proc identity');
    return { group, email, level };
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { DBX_STAGES, DBX_AWS_ACCOUNTS, DBX_LIMITS, dbxAcctAbbr, dbxWorkspaceName, dbxBucketName, resolveDbxTeamNames, resolveDbxNames, validateDbxNames, buildDbxEnvDdl, buildDbxTeamOps, buildDbxMemberships };
}
