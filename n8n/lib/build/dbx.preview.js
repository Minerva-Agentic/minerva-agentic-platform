// Minerva – Databricks Name Preview › Render Preview (branch platform/databricks, DEC-37 platform contract).
// Called by main's Web API (/api/preview) through REF_TARGET_PLATFORM.PREVIEW_WORKFLOW_ID.
// Input: request = JSON of an already-validated registration (naming.js normalizeRegistration
// output, or a team name). Output: platform-neutral rows the global intake site renders as-is.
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
// ---- begin n8n/lib/naming_dbx.js ----
// Minerva naming on Databricks (branch platform/databricks, DEC-36; docs/databricks/naming-databricks.md).
// Databricks on AWS with Unity Catalog, mapped onto the Minerva "New Naming Convention
// (Multi Account)": one lakehouse and one compute workspace per PLAT_ENV, each paired with
// the AWS account of the same alias; storage stays in that account; DATA_ENV is in the names.
// Pure; no I/O. Works in Node (require) and in the browser after naming.js (globals).

/* global tok, MINERVA_ENVS */
const _dbxBase = { tok, MINERVA_ENVS };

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
// ---- end n8n/lib/naming_dbx.js ----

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
