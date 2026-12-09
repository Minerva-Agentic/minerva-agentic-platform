// Minerva – Git Ingest › Build Sync SQL
// Syncs merged human PRs into Snowflake. Product naming inputs (the product.json
// "snowflake" block) are checked with n8n/lib/naming.js and stored on
// DATA_PRODUCT / SOURCE_REGISTRY; the Product Provisioner builds from them.
// ---- begin n8n/lib/naming.js ----
// Minerva naming for Snowflake (DEC-24, DEC-25). See docs/naming-conventions.md.
//
// This file is the single source of the naming logic. scripts/build_n8n_code.py
// pastes it into the Code nodes of "Minerva Tool – Register Data Product" and
// "Minerva – Product Provisioner"; n8n/lib/naming.test.js tests it.
// Keep it dependency-free plain JavaScript.

const MINERVA_ENVS = { SBX: 'snd', DEV: 'dev', UAT: 'qa', PROD: 'prd' };
const SMALLEST_WH_ENVS = ['snd', 'dev'];
const LAYERS = ['curated', 'serving', 'internal'];
const ENV_WORDS = ['snd', 'sbx', 'sandbox', 'dev', 'qa', 'uat', 'stg', 'staging', 'prd', 'prod', 'production', 'test'];
const TAG_SCHEMA = 'MINERVA_AGENTIC.TEAM_SETUP';
const IDENT = /^[A-Z][A-Z0-9_]*$/;
// DEC-35: a data product's name (its database, OE_PRODUCT_ENV) is at most 63 characters
// in every environment, so the same name fits AWS (S3, 63) and Databricks catalogs.
const MAX_PRODUCT_NAME = 63;
const productDbLength = dbBase => dbBase.length + 1 + Math.max(...Object.values(MINERVA_ENVS).map(e => e.length));

// Lowercase token: letters, digits and single underscores.
function tok(v) {
  return String(v == null ? '' : v).toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function parseList(v) {
  if (Array.isArray(v)) return v;
  const s = String(v == null ? '' : v).trim();
  if (!s) return [];
  if (s[0] === '[') {
    try { const a = JSON.parse(s); return Array.isArray(a) ? a : null; } catch (e) { return null; }
  }
  return s.split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
}

// Controlled list of source platforms (registration pull-downs). `code` is the
// abbreviation used in object names (LH_<code>_<instance>), so it is short,
// lowercase and stable. Proposed by the platform team; replace with the Minerva
// abbreviations.yaml values when they are available. Kind FILE = no system
// connection (file drop, collaboration site); it is loaded by the ingestion
// workflow like any other source.
// [code, display name, category, kind, aliases]
const SOURCE_CATALOG = [
  ['sap', 'SAP ERP (ECC)', 'ERP', 'SYSTEM', ['sap ecc', 'ecc', 'sap r3', 'r3', 'r/3']],
  ['sap_s4', 'SAP S/4HANA', 'ERP', 'SYSTEM', ['s4', 's/4', 's4hana', 's/4hana', 'sap s4hana', 'sap s/4hana']],
  ['sap_bw', 'SAP BW / BW/4HANA', 'ERP', 'SYSTEM', ['bw', 'bw4hana', 'sap bw4hana', 'sap bw/4hana']],
  ['jde', 'Oracle JD Edwards', 'ERP', 'SYSTEM', ['jd edwards', 'jdedwards', 'oracle jde']],
  ['oracle_ebs', 'Oracle E-Business Suite', 'ERP', 'SYSTEM', ['ebs', 'oracle e business suite']],
  ['oracle_erp', 'Oracle Fusion Cloud ERP', 'ERP', 'SYSTEM', ['oracle fusion', 'fusion', 'oracle cloud erp']],
  ['d365', 'Microsoft Dynamics 365', 'ERP', 'SYSTEM', ['dynamics', 'dynamics 365', 'ms dynamics', 'dynamics ax', 'ax', 'd365 fo']],
  ['infor', 'Infor (M3 / LN)', 'ERP', 'SYSTEM', ['infor m3', 'm3', 'infor ln']],
  ['netsuite', 'Oracle NetSuite', 'ERP', 'SYSTEM', ['oracle netsuite']],
  ['sfdc', 'Salesforce', 'CRM / SaaS', 'SYSTEM', ['salesforce', 'sales force', 'salesforce com']],
  ['servicenow', 'ServiceNow', 'CRM / SaaS', 'SYSTEM', ['service now']],
  ['workday', 'Workday', 'CRM / SaaS', 'SYSTEM', []],
  ['sap_sf', 'SAP SuccessFactors', 'CRM / SaaS', 'SYSTEM', ['successfactors', 'success factors']],
  ['ariba', 'SAP Ariba', 'CRM / SaaS', 'SYSTEM', ['sap ariba']],
  ['coupa', 'Coupa', 'CRM / SaaS', 'SYSTEM', []],
  ['blue_yonder', 'Blue Yonder (JDA)', 'CRM / SaaS', 'SYSTEM', ['blueyonder', 'jda']],
  ['pi', 'AVEVA PI (OSIsoft PI historian)', 'Plant / IoT', 'SYSTEM', ['osisoft', 'osisoft pi', 'osi pi', 'aveva pi', 'pi historian']],
  ['oracle', 'Oracle Database', 'Database', 'SYSTEM', ['oracle db', 'oracle database']],
  ['sqlserver', 'Microsoft SQL Server / Azure SQL', 'Database', 'SYSTEM', ['sql server', 'mssql', 'ms sql', 'azure sql']],
  ['postgres', 'PostgreSQL', 'Database', 'SYSTEM', ['postgresql']],
  ['mysql', 'MySQL', 'Database', 'SYSTEM', []],
  ['db2', 'IBM Db2 (incl. AS/400)', 'Database', 'SYSTEM', ['ibm db2', 'as400', 'as 400', 'iseries']],
  ['teradata', 'Teradata', 'Database', 'SYSTEM', []],
  ['hana', 'SAP HANA (database)', 'Database', 'SYSTEM', ['sap hana']],
  ['snowflake', 'Snowflake (share or other account)', 'Database', 'SYSTEM', []],
  ['databricks', 'Databricks', 'Database', 'SYSTEM', []],
  ['mongodb', 'MongoDB', 'Database', 'SYSTEM', ['mongo']],
  ['bigquery', 'Google BigQuery', 'Database', 'SYSTEM', ['big query']],
  ['redshift', 'Amazon Redshift', 'Database', 'SYSTEM', []],
  ['api', 'REST / SOAP API', 'API / Stream', 'SYSTEM', ['rest', 'rest api', 'soap', 'web service']],
  ['kafka', 'Kafka / event stream', 'API / Stream', 'SYSTEM', ['confluent', 'event hub', 'eventhub', 'event stream']],
  ['edi', 'EDI (X12 / EDIFACT)', 'API / Stream', 'SYSTEM', ['x12', 'edifact']],
  ['csv', 'CSV file', 'File', 'FILE', ['csv file']],
  ['flatfile', 'Flat file (delimited / fixed-width text)', 'File', 'FILE', ['flat file', 'txt', 'text file', 'fixed width', 'delimited']],
  ['excel', 'Excel workbook', 'File', 'FILE', ['xlsx', 'xls', 'spreadsheet']],
  ['json', 'JSON file', 'File', 'FILE', ['json file']],
  ['xml', 'XML file', 'File', 'FILE', ['xml file']],
  ['parquet', 'Parquet file', 'File', 'FILE', ['parquet file']],
  ['sharepoint', 'SharePoint', 'File', 'FILE', ['sharepoint online', 'spo', 'share point']],
  ['onedrive', 'OneDrive', 'File', 'FILE', ['one drive']],
  ['sftp', 'SFTP / FTP drop', 'File', 'FILE', ['ftp', 'ftps']],
  ['s3', 'Amazon S3', 'File', 'FILE', ['aws s3', 'amazon s3']],
  ['adls', 'Azure Data Lake / Blob Storage', 'File', 'FILE', ['azure blob', 'blob', 'blob storage', 'azure data lake']],
];
const CATALOG_INDEX = (() => {
  const m = {};
  for (const [code, name, , , aliases] of SOURCE_CATALOG) {
    for (const k of [code, name].concat(aliases)) m[tok(k)] = code;
  }
  return m;
})();
const catalogEntry = code => SOURCE_CATALOG.find(c => c[0] === code) || null;

// Map what the user picked or typed to a catalog code. "other:<name>" (or
// other=true) keeps a non-catalog system as a proposal for the data steward.
function matchSource(system) {
  const raw = String(system == null ? '' : system).trim();
  const m = raw.match(/^other\s*[:\-]\s*(.+)$/i);
  if (m) return { code: tok(m[1]), catalog: false };
  const t = tok(raw);
  if (CATALOG_INDEX[t]) return { code: CATALOG_INDEX[t], catalog: true };
  return { code: t, catalog: false, unknown: true };
}

function suggestSources(system, max) {
  const t = tok(system);
  if (!t) return [];
  const words = t.split('_');
  const scored = SOURCE_CATALOG.map(c => {
    const keys = [c[0], tok(c[1])].concat(c[4].map(tok));
    let score = 0;
    for (const k of keys) {
      if (k.includes(t) || t.includes(k)) score = Math.max(score, 3);
      for (const w of words) if (w.length > 1 && k.split('_').includes(w)) score = Math.max(score, 2);
    }
    return { c, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
  return scored.slice(0, max || 3).map(x => x.c[0] + ' (' + x.c[1] + ')');
}

const truthy = v => v === true || /^(true|yes|y|1)$/i.test(String(v == null ? '' : v).trim());
const UNKNOWN = /^(not sure|unsure|unknown|tbd|n\/?a|none( yet)?|don'?t know)\b/i;

// One source: {system, instance?, cdp?, kind?} or a string "SAP/TC2", "SAP:TC2".
function parseSource(x) {
  if (x == null) return null;
  if (typeof x === 'string') {
    const s = x.trim();
    if (!s || UNKNOWN.test(s)) return null;
    const parts = s.split(/[\/|]/);
    return fromCatalog(parts[0], parts.slice(1).join(' '), false, s);
  }
  const rawSys = x.system || x.sourceSystem || x.name;
  if (!tok(rawSys) || UNKNOWN.test(String(rawSys || ''))) return null;
  const sys = truthy(x.other) && !/^other\s*[:\-]/i.test(String(rawSys)) ? 'other: ' + rawSys : rawSys;
  const label = [rawSys, x.instance || x.sourceInstance].filter(Boolean).join(' ').trim();
  return fromCatalog(sys, x.instance || x.sourceInstance || '', truthy(x.cdp), label);
}

function fromCatalog(sys, inst, cdp, label) {
  const m = matchSource(sys);
  const e = m.catalog ? catalogEntry(m.code) : null;
  return {
    system: m.code, instance: tok(inst), cdp: !!cdp,
    kind: e && e[3] === 'FILE' ? 'MANUAL' : 'SYSTEM',
    label: String(label || '').trim() || m.code,
    catalog: m.catalog, unknown: !!m.unknown, category: e ? e[2] : 'Other',
    displayName: e ? e[1] : String(sys).replace(/^other\s*[:\-]\s*/i, '').trim(),
  };
}

// ---- Owning entity (DEC-28) ----------------------------------------------
// The controlled owning-entity list lives in Snowflake (REF_OWNING_ENTITY, read
// through V_OWNING_ENTITY, which adds every active team as a SUBGROUP). Levels:
// ENTERPRISE (the area: FOOD, SPEC, AGT, CORP) > FUNCTION (optional, steward-
// added) > SUBGROUP (the team). A team may choose its own subgroup or any entity
// above it, never a sibling's. Rows: { code, name, level, parent, aliases } or the
// view's columns (ENTITY_CODE, DISPLAY_NAME, ENTITY_LEVEL, PARENT_CODE, ALIASES).
const ENTITY_LEVELS = ['ENTERPRISE', 'FUNCTION', 'SUBGROUP'];
const AREA_NAMES = { food: 'Food', spec: 'Specialized', agt: 'Ag&Trade', corp: 'Corporate Functions' };

function entityRow(r) {
  const g = k => (r[k] !== undefined ? r[k] : r[k.toUpperCase()]);
  const pick = (a, b) => { const v = g(a); return v !== undefined && v !== null ? v : g(b); };
  const aliases = parseList(pick('aliases', 'ALIASES')) || [];
  return {
    code: tok(pick('code', 'entity_code')),
    name: String(pick('name', 'display_name') || ''),
    level: String(pick('level', 'entity_level') || '').toUpperCase(),
    parent: tok(pick('parent', 'parent_code')),
    aliases: aliases.map(tok).filter(Boolean),
  };
}

// Choices for one team, from its subgroup up to its enterprise. Works without a
// list (team + area), so callers that have not loaded it keep the old behavior.
function owningEntityChoices(teamName, areaCode, entities) {
  const team = tok(teamName), area = tok(areaCode);
  const rows = (Array.isArray(entities) ? entities : []).map(entityRow).filter(r => r.code && ENTITY_LEVELS.includes(r.level));
  const byCode = new Map(rows.map(r => [r.code, r]));
  const areaRow = () => ({ code: area, name: AREA_NAMES[area] || area.toUpperCase(), level: 'ENTERPRISE', parent: '', aliases: [tok(AREA_NAMES[area] || '')].filter(Boolean) });
  const out = [], seen = new Set();
  let cur = team ? (byCode.get(team) || { code: team, name: String(teamName).toUpperCase(), level: 'SUBGROUP', parent: area,
    aliases: area && team.indexOf(area + '_') === 0 ? [team.slice(area.length + 1)] : [] }) : null;
  while (cur && !seen.has(cur.code)) {
    seen.add(cur.code);
    out.push(cur);
    cur = cur.parent ? (byCode.get(cur.parent) || (cur.parent === area ? areaRow() : null)) : null;
  }
  if (area && !seen.has(area)) out.push(byCode.get(area) || areaRow());
  return out;
}

// Match what a user typed ("corp", "Corporate Functions", "ehs",
// "Enterprise: corp - Corporate Functions") to one of the choices.
function matchOwningEntity(raw, choices) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return null;
  const noLabel = s.replace(/^[A-Za-z ]+:\s*/, '');
  const head = noLabel.split(/\s+[-\u2013\u2014(]\s*/)[0];
  for (const c of [tok(s), tok(noLabel), tok(head)].filter(Boolean)) {
    const hit = choices.find(x => x.code === c || tok(x.name) === c || x.aliases.includes(c));
    if (hit) return hit;
  }
  return null;
}

const describeEntity = c => c.code + ' (' + c.level.toLowerCase() + (c.name ? ': ' + c.name : '') + ')';

// Validate and normalize what registration collects. Pure; no I/O.
// ctx: { teamName, areaCode, displayName, owningEntity, owningEntities, owningEntityLevel, dataLayers, servingPurpose, sources, existingBases, keepName, sourcesTrusted }
// sourcesTrusted: sources come from SOURCE_REGISTRY (already checked at registration).
function normalizeRegistration(ctx) {
  const errors = [], warnings = [];
  const team = tok(ctx.teamName);
  const area = tok(ctx.areaCode);

  // Owning entity: the team (default) or an entity above it on the owning-entity
  // list (ctx.owningEntities). ctx.owningEntityLevel marks a stored value that was
  // checked when it was registered (Provisioner), so it is kept as is.
  const choices = owningEntityChoices(ctx.teamName, ctx.areaCode, ctx.owningEntities);
  const rawOe = String(ctx.owningEntity == null ? '' : ctx.owningEntity).trim();
  const storedLevel = String(ctx.owningEntityLevel || '').toUpperCase();
  let oe = team, owningEntityLevel = (choices[0] && choices[0].level) || 'SUBGROUP';
  if (rawOe) {
    const hit = matchOwningEntity(rawOe, choices);
    if (hit) { oe = hit.code; owningEntityLevel = hit.level; }
    else if (ENTITY_LEVELS.includes(storedLevel)) { oe = tok(rawOe); owningEntityLevel = storedLevel; }
    else {
      oe = tok(rawOe); owningEntityLevel = null;
      errors.push('Owning entity "' + rawOe + '" is not on the owning-entity list for ' + team + '. Choose one of: ' + choices.map(describeEntity).join('; ') + '.');
    }
  }

  // Product name token: drop leading words that repeat the owning entity or team.
  let words = tok(ctx.displayName).split('_').filter(Boolean);
  const strip = new Set(oe.split('_').concat(team.split('_')));
  const removed = [];
  // keepName: the Provisioner re-derives names from a stored SHORT_NAME and must not strip again.
  while (!ctx.keepName && words.length > 1 && strip.has(words[0])) removed.push(words.shift());
  if (removed.length) warnings.push('Dropped "' + removed.join('_') + '" from the product name; the owning entity already says it.');
  const product = words.join('_');
  if (!product) errors.push('Data product name is required.');
  else if (!/^[a-z]/.test(product)) errors.push('Product name must start with a letter: ' + product);
  const envHits = words.filter(w => ENV_WORDS.includes(w));
  if (envHits.length) errors.push('Product name must not contain an environment word (' + envHits.join(', ') + ').');

  // Layers.
  const rawLayers = parseList(ctx.dataLayers);
  let dataLayers = ['curated'];
  if (rawLayers === null) errors.push('dataLayers is not a valid list.');
  else if (rawLayers.length) {
    const asked = rawLayers.map(tok).filter(Boolean);
    const bad = asked.filter(l => !LAYERS.includes(l));
    if (bad.length) errors.push('Unknown data layer(s): ' + bad.join(', ') + '. Use curated, serving or internal.');
    dataLayers = LAYERS.filter(l => asked.includes(l));
    if (!dataLayers.length) dataLayers = ['curated'];
  }
  let servingPurpose = tok(ctx.servingPurpose);
  if (dataLayers.includes('serving')) {
    if (!servingPurpose) errors.push('A serving layer needs a purpose (e.g. reporting).');
    else if (servingPurpose.split('_').some(w => ENV_WORDS.includes(w))) errors.push('Serving purpose must not contain an environment word.');
  } else if (servingPurpose) {
    warnings.push('Serving purpose ignored: there is no serving layer.');
    servingPurpose = '';
  }

  // Sources.
  const rawSources = parseList(ctx.sources);
  const sources = [];
  if (rawSources === null) errors.push('sources is not a valid list.');
  else {
    const seen = new Set();
    for (const x of rawSources) {
      const s = parseSource(x);
      if (!s) continue;
      if (!/^[a-z]/.test(s.system)) { errors.push('Source system must start with a letter: ' + s.system); continue; }
      if (s.unknown && !ctx.sourcesTrusted) {
        const sug = suggestSources(s.system);
        errors.push('Source system "' + s.label + '" is not in the Minerva source list. ' + (sug.length ? 'Did you mean ' + sug.join(', ') + '? ' : '') + 'Pick one from the list, or enter it as "other: <name>" so a data steward can add it.');
        continue;
      }
      if (!s.catalog) warnings.push('Source "' + s.displayName + '" is not in the Minerva source list; it is recorded as a proposal for the data steward.');
      const key = s.system + '/' + s.instance;
      if (seen.has(key)) continue;
      seen.add(key);
      sources.push(s);
    }
  }

  const dbBase = oe + '_' + product;
  const existing = (ctx.existingBases || []).map(tok);
  if (product && existing.includes(dbBase)) errors.push('A data product named ' + dbBase + ' already exists.');
  if (product && productDbLength(dbBase) > MAX_PRODUCT_NAME) {
    const over = productDbLength(dbBase) - MAX_PRODUCT_NAME;
    errors.push('Data product name is too long: ' + (dbBase + '_' + MINERVA_ENVS.PROD).toUpperCase() + ' is ' + productDbLength(dbBase) + ' characters and the limit is ' + MAX_PRODUCT_NAME + ' (owning entity, product and environment together). Shorten the product name by ' + over + ' character' + (over === 1 ? '' : 's') + '.');
  }

  return {
    errors, warnings, team, owningEntity: oe, owningEntityLevel, product,
    owningEntityChoices: choices.map(c => ({ code: c.code, name: c.name, level: c.level })),
    dataLayers, servingPurpose, sources, sourcesUnknown: sources.length === 0, dbBase,
  };
}

const up = parts => parts.filter(Boolean).join('_').toUpperCase();

// Team-level names for one environment: the warehouse and the persona roles
// are per team; databases are per product (resolveNames).
function resolveTeamNames(team, stage, tSize) {
  const env = MINERVA_ENVS[stage];
  if (!env) throw new Error('Unknown environment stage: ' + stage);
  const t = tok(team);
  return {
    team: t, stage, env,
    warehouse: {
      name: up([t, env, 'wh']),
      size: SMALLEST_WH_ENVS.includes(env) ? 'XSMALL' : (String(tSize || '').toUpperCase() || 'XSMALL'),
    },
    roles: {
      procDataEngineer: up([t, env, 'procdataengineer']),
      procIngestionEngineer: up([t, env, 'procingestionengineer']),
      dataEngineer: up([t, env, 'dataengineer']),
      dataConsumer: up([t, env, 'dataconsumer']),
    },
  };
}

// Every object name for every environment. Roles and warehouses are per team;
// the database is per product. Pure; no I/O.
// n: { team, owningEntity, product, dataLayers, servingPurpose, sources, subgroup?, tSize? }
function resolveNames(n) {
  const schemas = [];
  for (const s of n.sources || []) {
    const label = [s.system, s.instance].filter(Boolean).join('_');
    schemas.push({ name: up(['lh', s.cdp ? 'cdp' : '', s.system, s.instance]), group: 'LH', layer: 'raw', source: label, cdp: !!s.cdp, system: s.system, instance: s.instance || '' });
    schemas.push({ name: up(['lh', s.system, s.instance, 'raw_serving']), group: 'LH', layer: 'raw_serving', source: label, cdp: !!s.cdp, system: s.system, instance: s.instance || '' });
  }
  for (const l of LAYERS.filter(x => (n.dataLayers || ['curated']).includes(x))) {
    schemas.push({ name: up(['cmp', l, l === 'serving' ? n.servingPurpose : '']), group: 'CMP', layer: l });
  }
  const environments = {};
  for (const stage of Object.keys(MINERVA_ENVS)) {
    const t = resolveTeamNames(n.team, stage, n.tSize);
    environments[stage] = {
      env: t.env,
      database: up([n.owningEntity, n.product, t.env]),
      warehouse: t.warehouse,
      roles: t.roles,
      schemas: schemas.map(s => Object.assign({}, s)),
    };
  }
  return {
    version: 1, convention: 'DEC-24/DEC-25',
    team: n.team, owningEntity: n.owningEntity, product: n.product, subgroup: n.subgroup || '',
    dataLayers: n.dataLayers, servingPurpose: n.servingPurpose || '',
    environments,
  };
}

// DDL for the empty sandbox (SND) structure. Returns [{kind, sql}]; kind 'tag'
// statements are best-effort (object tagging needs Enterprise edition).
function buildEnvDdl(names, stage, meta) {
  const e = names.environments[stage];
  const esc = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''");
  const id = v => { if (!IDENT.test(v)) throw new Error('Unsafe identifier: ' + v); return v; };
  const DB = id(e.database), WH = id(e.warehouse.name);
  const PDE = id(e.roles.procDataEngineer), PIN = id(e.roles.procIngestionEngineer);
  const size = id(e.warehouse.size);
  const what = 'Minerva ' + e.env + ' data product ' + (meta.displayName || names.product) + ' (' + (meta.classification || 'unclassified') + ')';
  const DE = id(e.roles.dataEngineer), DC = id(e.roles.dataConsumer);
  const out = buildTeamDdl({ team: names.team, env: e.env, warehouse: e.warehouse, roles: e.roles });
  const add = (kind, sql) => out.push({ kind, sql });
  const T = TAG_SCHEMA + '.';
  add('database', 'CREATE DATABASE IF NOT EXISTS ' + DB + " COMMENT = '" + esc(what) + "'");
  add('database', 'DROP SCHEMA IF EXISTS ' + DB + '.PUBLIC');
  add('database', 'GRANT OWNERSHIP ON DATABASE ' + DB + ' TO ROLE ' + PDE + ' COPY CURRENT GRANTS');
  add('database', 'GRANT USAGE ON DATABASE ' + DB + ' TO ROLE ' + PIN);
  if (e.env !== 'snd') add('database', 'GRANT USAGE ON DATABASE ' + DB + ' TO ROLE ' + DC);
  for (const s of e.schemas) {
    const S = DB + '.' + id(s.name);
    const note = s.group === 'LH' ? 'Lakehouse ' + s.layer + ' for source ' + s.source + '; loaded only by the ingestion workflow' : 'Compute ' + s.layer + ' layer';
    add('schema', 'CREATE SCHEMA IF NOT EXISTS ' + S + " WITH MANAGED ACCESS COMMENT = '" + esc(note) + "'");
    if (s.group === 'LH') {
      add('schema', 'GRANT OWNERSHIP ON SCHEMA ' + S + ' TO ROLE ' + PIN + ' COPY CURRENT GRANTS');
      add('schema', 'GRANT USAGE ON SCHEMA ' + S + ' TO ROLE ' + PDE);
      add('schema', 'GRANT SELECT ON FUTURE TABLES IN SCHEMA ' + S + ' TO ROLE ' + PDE);
      add('schema', 'GRANT SELECT ON FUTURE VIEWS IN SCHEMA ' + S + ' TO ROLE ' + PDE);
    } else {
      add('schema', 'GRANT OWNERSHIP ON SCHEMA ' + S + ' TO ROLE ' + PDE + ' COPY CURRENT GRANTS');
      // Human personas: none in SND (registration-only, OC-08). Read CMP_ schemas
      // in DEV/QA/PRD; engineers write tables/views only in DEV. Never CREATE SCHEMA.
      if (e.env === 'snd') continue;
      add('grant', 'GRANT USAGE ON SCHEMA ' + S + ' TO ROLE ' + DC);
      add('grant', 'GRANT SELECT ON FUTURE TABLES IN SCHEMA ' + S + ' TO ROLE ' + DC);
      add('grant', 'GRANT SELECT ON FUTURE VIEWS IN SCHEMA ' + S + ' TO ROLE ' + DC);
      if (e.env === 'dev') add('grant', 'GRANT CREATE TABLE, CREATE VIEW ON SCHEMA ' + S + ' TO ROLE ' + DE);
    }
  }
  // Tags (best effort).
  const tagSet = pairs => pairs.filter(p => p[1] !== '' && p[1] != null).map(p => T + p[0] + " = '" + esc(p[1]) + "'").join(', ');
  add('tag', 'ALTER DATABASE ' + DB + ' SET TAG ' + tagSet([['OWNING_ENTITY', names.owningEntity], ['PRODUCT_NAME', names.product], ['ENV', e.env], ['SUBGROUP', names.subgroup]]));
  add('tag', 'ALTER WAREHOUSE ' + WH + ' SET TAG ' + tagSet([['OWNING_ENTITY', names.team], ['ENV', e.env]]));
  for (const s of e.schemas) {
    const pairs = [['DATA_LAYER', s.layer]];
    if (s.group === 'LH') pairs.push(['SRC_SYS_NAME', s.system], ['SRC_SYS_INSTANCE', s.instance], ['CDP', s.cdp ? 'true' : 'false']);
    add('tag', 'ALTER SCHEMA ' + DB + '.' + s.name + ' SET TAG ' + tagSet(pairs));
  }
  return out;
}

// Team-level objects for one environment: Proc roles (service identities only),
// persona roles and the warehouse. t: resolveTeamNames() output (or an
// environment from resolveNames plus team). Returns [{kind, sql}].
function buildTeamDdl(t) {
  const esc = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''");
  const id = v => { if (!IDENT.test(v)) throw new Error('Unsafe identifier: ' + v); return v; };
  const WH = id(t.warehouse.name), size = id(t.warehouse.size);
  const PDE = id(t.roles.procDataEngineer), PIN = id(t.roles.procIngestionEngineer);
  const DE = id(t.roles.dataEngineer), DC = id(t.roles.dataConsumer);
  const out = [];
  const add = (kind, sql) => out.push({ kind, sql });
  add('role', 'CREATE ROLE IF NOT EXISTS ' + PDE + " COMMENT = 'Proc role: owns " + esc(t.team) + ' ' + t.env + " product databases and CMP_ schemas; service identities only'");
  add('role', 'CREATE ROLE IF NOT EXISTS ' + PIN + " COMMENT = 'Proc role: owns " + esc(t.team) + ' ' + t.env + " LH_ (lakehouse) schemas; ingestion workflow only'");
  for (const r of [PDE, PIN]) {
    add('role', 'GRANT ROLE ' + r + ' TO ROLE N8N_AGENT_ROLE');
    add('role', 'GRANT ROLE ' + r + ' TO ROLE SYSADMIN');
  }
  add('role', 'CREATE ROLE IF NOT EXISTS ' + DC + " COMMENT = 'Persona role: " + esc(t.team) + ' ' + t.env + " data consumers (read CMP_ schemas)'");
  add('role', 'CREATE ROLE IF NOT EXISTS ' + DE + " COMMENT = 'Persona role: " + esc(t.team) + ' ' + t.env + " data engineers" + (t.env === 'dev' ? ' (write CMP_ tables and views)' : ' (read only)') + "'");
  add('role', 'GRANT ROLE ' + DC + ' TO ROLE ' + DE);
  add('role', 'GRANT ROLE ' + DE + ' TO ROLE SYSADMIN');
  add('warehouse', 'CREATE WAREHOUSE IF NOT EXISTS ' + WH + " WITH WAREHOUSE_SIZE = '" + size + "' AUTO_SUSPEND = 60 AUTO_RESUME = TRUE INITIALLY_SUSPENDED = TRUE COMMENT = 'Minerva " + t.env + ' warehouse for ' + esc(t.team) + "'");
  if (SMALLEST_WH_ENVS.includes(t.env)) add('warehouse', 'ALTER WAREHOUSE ' + WH + " SET WAREHOUSE_SIZE = 'XSMALL' AUTO_SUSPEND = 60");
  add('warehouse', 'GRANT USAGE ON WAREHOUSE ' + WH + ' TO ROLE ' + PIN);
  add('warehouse', 'GRANT USAGE ON WAREHOUSE ' + WH + ' TO ROLE ' + DC);
  add('warehouse', 'GRANT OWNERSHIP ON WAREHOUSE ' + WH + ' TO ROLE ' + PDE + ' COPY CURRENT GRANTS');
  return out;
}

// Persona grants for team members. map: REF_ROLE_ACCESS rows [{member, tier}]
// (tier DATAENGINEER or DATACONSUMER; legacy ENGINEER/READER/OWNER accepted).
// Default: only DATA_ENGINEER is an engineer (D-6: architects are technical
// analysts). Engineers become consumers in PRD. Humans never get a Proc role and
// never own anything. members: [{email, role}]. Returns [{kind, sql, email, role, level}].
function buildMemberGrants(t, members, map) {
  const tierOf = {};
  for (const r of map || []) if (r && r.member) tierOf[r.member] = /ENGINEER/.test(String(r.tier)) ? 'DATAENGINEER' : 'DATACONSUMER';
  const out = [];
  const best = new Map();
  for (const m of members || []) {
    if (!m || !m.email) continue;
    const tier = tierOf[m.role] || (m.role === 'DATA_ENGINEER' ? 'DATAENGINEER' : 'DATACONSUMER');
    const level = tier === 'DATAENGINEER' && t.env !== 'prd' ? 'DATAENGINEER' : 'DATACONSUMER';
    const email = String(m.email).toLowerCase();
    const prev = best.get(email);
    if (!prev || (prev === 'DATACONSUMER' && level === 'DATAENGINEER')) best.set(email, level);
  }
  for (const [email, level] of best) {
    const role = level === 'DATAENGINEER' ? t.roles.dataEngineer : t.roles.dataConsumer;
    if (/_PROC/.test(role)) throw new Error('Refusing to grant a Proc role to a person');
    const user = email.toUpperCase().replace(/"/g, '""');
    out.push({ kind: 'member', sql: 'GRANT ROLE ' + role + ' TO USER "' + user + '"', email, user, role, level });
  }
  return out;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MINERVA_ENVS, MAX_PRODUCT_NAME, productDbLength, SOURCE_CATALOG, ENTITY_LEVELS, tok, owningEntityChoices, matchOwningEntity, parseList, parseSource, matchSource, suggestSources, normalizeRegistration, resolveNames, resolveTeamNames, buildEnvDdl, buildTeamDdl, buildMemberGrants };
}
// ---- end n8n/lib/naming.js ----

const pr = $('Verify And Filter').first().json.pr;
const repo = $('Verify And Filter').first().json.repo;
const files = $('Select Minerva Files').all().map(i => i.json);
const got = $('Get File At Merge').all().map(i => i.json);
// Owning-entity list (DEC-28), loaded once by "Load Owning Entities".
const owningEntities = (() => { const v = ($input.first() || { json: {} }).json.OWNING_ENTITIES; try { return typeof v === 'string' ? JSON.parse(v) : (v || []); } catch (e) { return []; } })();
const esc = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''");
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
const T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const sha = esc(pr.merge_commit_sha), num = Number(pr.number), url = esc(pr.html_url);
const branch = String(pr.head.ref);
const actor = esc((pr.merged_by && pr.merged_by.login) || (pr.user && pr.user.login) || 'github');
const isAgent = branch.indexOf('agent/') === 0;
const rid = isAgent ? esc(branch.slice(6)) : '';
const out = [];
const add = sql => out.push({ json: { sql } });
const teamIdSql = name => '(SELECT TEAM_ID FROM ' + T + "TEAM WHERE TEAM_NAME = '" + esc(name) + "')";
const audit = (teamSql, reqSql, type, details) => add('INSERT INTO ' + T + 'AUDIT_EVENT (TEAM_ID, REQUEST_ID, EVENT_TYPE, ACTOR, DETAILS, SOURCE, GIT_PR_NUMBER, GIT_COMMIT_SHA) SELECT ' + teamSql + ', ' + reqSql + ", '" + type + "', '" + actor + "', PARSE_JSON('" + esc(JSON.stringify(details)) + "'), 'GITHUB', " + num + ", '" + sha + "'");
const decode = g => { const b = g && g.body; if (!b || !b.content) return null; try { return JSON.parse(Buffer.from(b.content, 'base64').toString('utf8')); } catch (e) { return null; } };
const roles = { data_leader: 'DATA_LEADER', data_owner: 'DATA_OWNER', architect: 'ARCHITECT', data_engineers: 'DATA_ENGINEER', data_consumers: 'DATA_CONSUMER', data_analysts: 'DATA_ANALYST' };
const lines = v => Array.isArray(v) ? v.join('\n') : String(v || '');
const teamsTouched = new Set(), productsTouched = new Set();
if (isAgent) add('UPDATE ' + T + 'TEAM_REQUEST SET GIT_PR_NUMBER = ' + num + ", GIT_PR_URL = '" + url + "', GIT_BRANCH = '" + esc(branch) + "', GIT_COMMIT_SHA = '" + sha + "', GIT_MERGED_AT = CURRENT_TIMESTAMP(), STATUS = 'MERGED', UPDATED_AT = CURRENT_TIMESTAMP() WHERE REQUEST_ID = '" + rid + "'");
files.forEach((f, i) => {
  const full = f.team + '__' + f.product;
  if (f.kind === 'team') {
    if (f.status === 'removed') {
      add('UPDATE ' + T + "TEAM SET IS_ACTIVE = FALSE, LAST_COMMIT_SHA = '" + sha + "', LAST_PR_URL = '" + url + "', UPDATED_AT = CURRENT_TIMESTAMP() WHERE TEAM_NAME = '" + esc(f.team) + "'");
      add('UPDATE ' + T + "DATA_PRODUCT SET IS_ACTIVE = FALSE, STATUS = 'RETIRED', UPDATED_AT = CURRENT_TIMESTAMP() WHERE TEAM_ID = " + teamIdSql(f.team));
      audit(teamIdSql(f.team), 'NULL', 'TEAM_RETIRED', { repo, file: f.filename, pr: num });
      teamsTouched.add(f.team);
      return;
    }
    const team = decode(got[i]);
    if (!team) return;
    teamsTouched.add(team.team_name);
    if (isAgent) {
      add('UPDATE ' + T + "TEAM SET LAST_COMMIT_SHA = '" + sha + "', LAST_PR_URL = '" + url + "', REPO_NAME = '" + esc(repo) + "' WHERE TEAM_NAME = '" + esc(team.team_name) + "'");
      audit(teamIdSql(team.team_name), "'" + rid + "'", 'GIT_MERGED', { repo, file: f.filename, pr: num, branch });
      return;
    }
    const requestId = uuid();
    add('MERGE INTO ' + T + "TEAM t USING (SELECT '" + esc(team.team_id || '') + "' AS TEAM_ID, '" + esc(team.team_name) + "' AS TEAM_NAME, '" + esc(team.area_code) + "' AS AREA_CODE, '" + esc(team.subgroup) + "' AS SUBGROUP, '" + esc(team.purpose) + "' AS PURPOSE) s ON t.TEAM_ID = s.TEAM_ID OR (s.TEAM_ID = '' AND t.TEAM_NAME = s.TEAM_NAME) WHEN MATCHED THEN UPDATE SET t.TEAM_NAME = s.TEAM_NAME, t.AREA_CODE = s.AREA_CODE, t.SUBGROUP = s.SUBGROUP, t.PURPOSE = s.PURPOSE, t.SOURCE = 'GITHUB', t.IS_ACTIVE = TRUE, t.REPO_NAME = '" + esc(repo) + "', t.LAST_COMMIT_SHA = '" + sha + "', t.LAST_PR_URL = '" + url + "', t.UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (TEAM_ID, TEAM_NAME, AREA_CODE, SUBGROUP, PURPOSE, SOURCE, REPO_NAME, GITHUB_TEAM_SLUG, LAST_COMMIT_SHA, LAST_PR_URL) VALUES (COALESCE(NULLIF(s.TEAM_ID, ''), UUID_STRING()), s.TEAM_NAME, s.AREA_CODE, s.SUBGROUP, s.PURPOSE, 'GITHUB', '" + esc(repo) + "', LOWER(REPLACE(s.TEAM_NAME, '_', '-')), '" + sha + "', '" + url + "')");
    add('DELETE FROM ' + T + 'TEAM_MEMBER WHERE TEAM_ID = ' + teamIdSql(team.team_name));
    const m = team.members || {}, gh = team.github_usernames || {}, rows = [];
    Object.keys(roles).forEach(k => { const v = m[k]; (Array.isArray(v) ? v : (v ? [v] : [])).forEach(e => { const em = String(e).toLowerCase(); rows.push("('" + esc(em) + "', '" + roles[k] + "', " + (gh[e] ? "'" + esc(gh[e]) + "'" : 'NULL') + ")"); }); });
    if (rows.length) add('INSERT INTO ' + T + 'TEAM_MEMBER (TEAM_ID, EMAIL, ROLE, GITHUB_USERNAME) SELECT ' + teamIdSql(team.team_name) + ', column1, column2, column3 FROM VALUES ' + rows.join(', '));
    add('INSERT INTO ' + T + "TEAM_REQUEST (REQUEST_ID, TEAM_ID, REQUEST_TYPE, STATUS, PAYLOAD, SOURCE, GIT_PR_NUMBER, GIT_PR_URL, GIT_BRANCH, GIT_COMMIT_SHA, GIT_MERGED_AT) SELECT '" + requestId + "', " + teamIdSql(team.team_name) + ", 'GITHUB_PR', 'MERGED', PARSE_JSON('" + esc(JSON.stringify(team)) + "'), 'GITHUB', " + num + ", '" + url + "', '" + esc(branch) + "', '" + sha + "', CURRENT_TIMESTAMP()");
    audit(teamIdSql(team.team_name), "'" + requestId + "'", 'TEAM_SYNCED_FROM_GIT', { repo, file: f.filename, status: f.status, pr: num, author: pr.user && pr.user.login, title: pr.title });
    return;
  }
  productsTouched.add(full);
  if (f.status === 'removed') {
    add('UPDATE ' + T + "DATA_PRODUCT SET IS_ACTIVE = FALSE, STATUS = 'RETIRED', LAST_COMMIT_SHA = '" + sha + "', LAST_PR_URL = '" + url + "', UPDATED_AT = CURRENT_TIMESTAMP() WHERE PRODUCT_NAME = '" + esc(full) + "'");
    audit(teamIdSql(f.team), 'NULL', 'PRODUCT_RETIRED', { repo, product: full, file: f.filename, pr: num });
    return;
  }
  const p = decode(got[i]);
  if (!p) return;
  const path = repo + '/teams/' + f.team + '/products/' + f.product + '/';
  if (isAgent) {
    add('UPDATE ' + T + "DATA_PRODUCT SET LAST_COMMIT_SHA = '" + sha + "', LAST_PR_URL = '" + url + "', REPO_PATH = '" + esc(path) + "', UPDATED_AT = CURRENT_TIMESTAMP() WHERE PRODUCT_NAME = '" + esc(full) + "'");
    audit(teamIdSql(f.team), "'" + rid + "'", 'GIT_MERGED', { repo, product: full, file: f.filename, pr: num, branch });
    return;
  }
  const a = p.approval || {};
  const needs = ['Confidential', 'Restricted'].includes(p.classification);
  const appr = needs ? (a.status === 'APPROVED' ? 'APPROVED' : 'PENDING_APPROVAL') : 'AUTO_APPROVED';
  const requestId = uuid();
  const v = { PRODUCT_ID: p.product_id || '', PRODUCT_NAME: full, SHORT_NAME: f.product, DISPLAY_NAME: p.display_name, DESCRIPTION: p.description, BUSINESS_PURPOSE: p.business_purpose, PRODUCT_OWNER: String(p.owner || '').toLowerCase(), CLASSIFICATION: p.classification, DOMAIN: p.domain, SOURCE_SYSTEMS: lines(p.source_systems), OUTPUT_PORTS: lines(p.output_ports), REFRESH_SLA: p.refresh_sla, CONSUMERS: lines(p.consumers), APPROVAL_STATUS: appr, APPROVED_BY: a.approved_by || '', APPROVAL_NOTE: a.note || '' };
  const cols = Object.keys(v);
  const sel = cols.map(c => "'" + esc(v[c]) + "' AS " + c).join(', ');
  const upd = cols.filter(c => c !== 'PRODUCT_ID').map(c => 't.' + c + ' = s.' + c).join(', ');
  add('MERGE INTO ' + T + 'DATA_PRODUCT t USING (SELECT ' + sel + ', ' + teamIdSql(f.team) + " AS TEAM_ID) s ON t.PRODUCT_ID = s.PRODUCT_ID OR (s.PRODUCT_ID = '' AND t.PRODUCT_NAME = s.PRODUCT_NAME) WHEN MATCHED THEN UPDATE SET " + upd + ", t.TEAM_ID = s.TEAM_ID, t.APPROVED_AT = IFF(s.APPROVED_BY = '', t.APPROVED_AT, COALESCE(t.APPROVED_AT, CURRENT_TIMESTAMP())), t.STATUS = IFF(s.APPROVAL_STATUS = 'PENDING_APPROVAL', 'PENDING_APPROVAL', IFF(t.SCHEMA_NAME IS NULL, 'REGISTERED', 'PROVISIONED')), t.IS_ACTIVE = TRUE, t.SOURCE = 'GITHUB', t.REPO_PATH = '" + esc(path) + "', t.LAST_COMMIT_SHA = '" + sha + "', t.LAST_PR_URL = '" + url + "', t.UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (" + cols.join(', ') + ", TEAM_ID, APPROVED_AT, STATUS, IS_ACTIVE, SOURCE, REPO_PATH, LAST_COMMIT_SHA, LAST_PR_URL) VALUES (COALESCE(NULLIF(s.PRODUCT_ID, ''), UUID_STRING()), " + cols.slice(1).map(c => 's.' + c).join(', ') + ", s.TEAM_ID, IFF(s.APPROVED_BY = '', NULL, CURRENT_TIMESTAMP()), IFF(s.APPROVAL_STATUS = 'PENDING_APPROVAL', 'PENDING_APPROVAL', 'REGISTERED'), TRUE, 'GITHUB', '" + esc(path) + "', '" + sha + "', '" + url + "')");
  // Naming inputs (DEC-24). Invalid values are reported, not stored.
  const sf = p.snowflake || {};
  const pidSql = '(SELECT PRODUCT_ID FROM ' + T + "DATA_PRODUCT WHERE PRODUCT_NAME = '" + esc(full) + "')";
  const team0 = (files.find(x => x.kind === 'team' && x.team === f.team) || {}).team || f.team;
  const nr = normalizeRegistration({ teamName: team0, areaCode: String(f.team).split('_')[0], displayName: f.product, keepName: true,
    owningEntity: sf.owning_entity, owningEntities, dataLayers: sf.data_layers || [], servingPurpose: sf.serving_purpose, sources: sf.sources || [] });
  if (nr.errors.length) {
    audit(teamIdSql(f.team), 'NULL', 'PRODUCT_NAMING_REJECTED', { repo, product: full, pr: num, errors: nr.errors });
  } else {
    add('UPDATE ' + T + "DATA_PRODUCT SET OWNING_ENTITY = '" + esc(nr.owningEntity) + "', OWNING_ENTITY_LEVEL = '" + esc(nr.owningEntityLevel) + "', DATA_LAYERS = PARSE_JSON('" + esc(JSON.stringify(nr.dataLayers)) + "')::ARRAY, SERVING_PURPOSE = " + (nr.servingPurpose ? "'" + esc(nr.servingPurpose) + "'" : 'NULL') + ', SOURCES_UNKNOWN = ' + (nr.sourcesUnknown ? 'TRUE' : 'FALSE') + " WHERE PRODUCT_NAME = '" + esc(full) + "'");
    for (const x of nr.sources) {
      add('MERGE INTO ' + T + "SOURCE_REGISTRY r USING (SELECT '" + esc(x.system) + "' AS N, '" + esc(x.instance) + "' AS I, " + pidSql + " AS P) s ON r.SRC_SYS_NAME = s.N AND r.SRC_SYS_INSTANCE = s.I WHEN NOT MATCHED THEN INSERT (SRC_SYS_NAME, SRC_SYS_INSTANCE, IS_CDP, SOURCE_KIND, DISPLAY_NAME, STATUS, PROPOSED_BY, PROPOSED_FOR_PRODUCT) VALUES (s.N, s.I, " + (x.cdp ? 'TRUE' : 'FALSE') + ", '" + x.kind + "', '" + esc(x.displayName + (x.instance ? ' ' + x.instance : '')) + "', 'PROPOSED', '" + esc(String(p.owner || actor).toLowerCase()) + "', s.P)");
    }
    const match = nr.sources.map(x => "(SRC_SYS_NAME = '" + esc(x.system) + "' AND SRC_SYS_INSTANCE = '" + esc(x.instance) + "')").join(' OR ');
    add('UPDATE ' + T + 'DATA_PRODUCT SET SOURCE_IDS = ' + (nr.sources.length ? '(SELECT ARRAY_AGG(SOURCE_ID) FROM ' + T + 'SOURCE_REGISTRY WHERE ' + match + ')' : 'ARRAY_CONSTRUCT()') + " WHERE PRODUCT_NAME = '" + esc(full) + "'");
  }
  add('INSERT INTO ' + T + "TEAM_REQUEST (REQUEST_ID, TEAM_ID, REQUEST_TYPE, STATUS, PAYLOAD, SOURCE, GIT_PR_NUMBER, GIT_PR_URL, GIT_BRANCH, GIT_COMMIT_SHA, GIT_MERGED_AT) SELECT '" + requestId + "', " + teamIdSql(f.team) + ", 'PRODUCT_GITHUB_PR', 'MERGED', PARSE_JSON('" + esc(JSON.stringify(p)) + "'), 'GITHUB', " + num + ", '" + url + "', '" + esc(branch) + "', '" + sha + "', CURRENT_TIMESTAMP()");
  audit(teamIdSql(f.team), "'" + requestId + "'", 'PRODUCT_SYNCED_FROM_GIT', { repo, product: full, approval: appr, file: f.filename, status: f.status, pr: num, author: pr.user && pr.user.login });
});
const meta = { teams: Array.from(teamsTouched), products: Array.from(productsTouched), isAgent };
return out.map(o => ({ json: Object.assign(o.json, { meta: JSON.stringify(meta) }) }));
