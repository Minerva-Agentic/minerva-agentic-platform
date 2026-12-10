// Minerva – Naming Migration › Migration SQL
// 031: source catalog (REF_SOURCE_SYSTEM, from SOURCE_CATALOG), D-6 persona map.
// 034: WEB_SUBMISSION + WEB_REVIEWERS / WEB_BASE_URL config (DEC-30).
// 035: complete change log (DEC-31): SP_SYNC_CHANGE_LOG + task turn every activity into a CHANGE_REQUEST.
// 036: primary warehouse per team (DEC-32): TEAM.TARGET_PLATFORM, REF_TARGET_PLATFORM, PLATFORM_ENVIRONMENT.
// 039: Databricks opened for requests (DEC-40): REF_TARGET_PLATFORM.IS_AVAILABLE; work queues until its sandbox is READY.
// 038: platform operations queue (DEC-38): PLATFORM_OPERATION, ACCESS_GRANT_LOG.PLATFORM, provisioner workflow IDs.
// 037: global intake site platform contract (DEC-37): workflow IDs per platform, WEB_SUBMISSION.TARGET_PLATFORM.
// 033: owning-entity list (DEC-28): REF_OWNING_ENTITY + V_OWNING_ENTITY.
// 032: DEC-24 rename of the legacy CORP_EHS sandbox objects (decision C):
//   CORP_EHS_WH -> CORP_EHS_SND_WH, CORP_EHS_READER -> CORP_EHS_SND_DATACONSUMER,
//   CORP_EHS_ENGINEER -> CORP_EHS_SND_DATAENGINEER, CORP_EHS_OWNER retired
//   (humans own nothing), CORP_EHS_DB dropped only if it holds no rows.
// Renaming a role keeps its grants to users. Runs as N8N_SVC (Proc identity).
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

const T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const q = v => "'" + String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
const out = [];
const add = (phase, kind, sql) => out.push({ json: { step: out.length + 1, phase, kind, sql } });

// ---- 031 source catalog + persona map
add('031', 'ddl', 'CREATE TABLE IF NOT EXISTS ' + T + "REF_SOURCE_SYSTEM (SRC_SYS_CODE VARCHAR(50) NOT NULL PRIMARY KEY, DISPLAY_NAME VARCHAR(200) NOT NULL, CATEGORY VARCHAR(50) NOT NULL, SOURCE_KIND VARCHAR(10) NOT NULL, ALIASES ARRAY, IS_ACTIVE BOOLEAN DEFAULT TRUE, NOTE VARCHAR(500), UPDATED_AT TIMESTAMP_TZ DEFAULT CURRENT_TIMESTAMP()) COMMENT = 'Minerva source platforms offered at registration; SRC_SYS_CODE is the abbreviation used in LH_ schema names (n8n/lib/naming.js SOURCE_CATALOG)'");
const rows = SOURCE_CATALOG.map(c => '(' + [c[0], c[1], c[2], c[3] === 'FILE' ? 'MANUAL' : 'SYSTEM'].map(q).join(', ') + ', ' + q(JSON.stringify(c[4])) + ')');
add('031', 'dml', 'MERGE INTO ' + T + 'REF_SOURCE_SYSTEM r USING (SELECT column1 AS C, column2 AS D, column3 AS G, column4 AS K, PARSE_JSON(column5)::ARRAY AS A FROM VALUES ' + rows.join(', ') + ') s ON r.SRC_SYS_CODE = s.C WHEN MATCHED THEN UPDATE SET r.DISPLAY_NAME = s.D, r.CATEGORY = s.G, r.SOURCE_KIND = s.K, r.ALIASES = s.A, r.IS_ACTIVE = TRUE, r.UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (SRC_SYS_CODE, DISPLAY_NAME, CATEGORY, SOURCE_KIND, ALIASES) VALUES (s.C, s.D, s.G, s.K, s.A)');
add('031', 'dml', 'UPDATE ' + T + "REF_SOURCE_SYSTEM SET IS_ACTIVE = FALSE, UPDATED_AT = CURRENT_TIMESTAMP() WHERE SRC_SYS_CODE NOT IN (" + SOURCE_CATALOG.map(c => q(c[0])).join(', ') + ')');
add('031', 'dml', 'UPDATE ' + T + "SOURCE_REGISTRY SET SRC_SYS_NAME = 'sfdc', DISPLAY_NAME = 'Salesforce Incident Management' WHERE SRC_SYS_NAME = 'salesforce' AND NOT EXISTS (SELECT 1 FROM " + T + "SOURCE_REGISTRY x WHERE x.SRC_SYS_NAME = 'sfdc' AND x.SRC_SYS_INSTANCE = " + T + 'SOURCE_REGISTRY.SRC_SYS_INSTANCE)');
add('031', 'widen', 'ALTER TABLE ' + T + 'REF_ROLE_ACCESS ALTER COLUMN ACCESS_TIER SET DATA TYPE VARCHAR(50)');
add('031', 'widen', 'ALTER TABLE ' + T + 'ACCESS_GRANT ALTER COLUMN ACCESS_TIER SET DATA TYPE VARCHAR(50)');
add('031', 'dml', 'UPDATE ' + T + "REF_ROLE_ACCESS SET ACCESS_TIER = IFF(MEMBER_ROLE = 'DATA_ENGINEER', 'DATAENGINEER', 'DATACONSUMER')");

// ---- 032 rename CORP_EHS (sandbox)
const team = resolveTeamNames('CORP_EHS', 'SBX');
const R = team.roles;
add('032', 'ddl', 'GRANT ROLE CORP_EHS_OWNER TO ROLE N8N_AGENT_ROLE');
add('032', 'ddl', 'ALTER WAREHOUSE IF EXISTS CORP_EHS_WH RENAME TO ' + team.warehouse.name);
add('032', 'ddl', 'ALTER ROLE IF EXISTS CORP_EHS_READER RENAME TO ' + R.dataConsumer);
add('032', 'ddl', 'ALTER ROLE IF EXISTS CORP_EHS_ENGINEER RENAME TO ' + R.dataEngineer);
add('032', 'retire', "EXECUTE IMMEDIATE $$ DECLARE n INTEGER DEFAULT 0; BEGIN SELECT COALESCE(SUM(ROW_COUNT), 0) INTO :n FROM CORP_EHS_DB.INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA <> 'INFORMATION_SCHEMA'; IF (n = 0) THEN DROP DATABASE CORP_EHS_DB; RETURN 'DROPPED CORP_EHS_DB (empty)'; END IF; RETURN 'KEPT CORP_EHS_DB: ' || n || ' rows'; END; $$");
for (const d of buildTeamDdl(team)) add('032', d.kind, d.sql);
for (const u of ['JAMAAL_SMITH@CARGILL.COM', 'JDSMITHWES@PROTONMAIL.COM']) {
  add('032', 'user', 'ALTER USER IF EXISTS "' + u + '" SET DEFAULT_ROLE = ' + R.dataConsumer + ' DEFAULT_WAREHOUSE = ' + team.warehouse.name);
  add('032', 'user', 'ALTER USER IF EXISTS "' + u + '" UNSET DEFAULT_NAMESPACE');
}
add('032', 'retire', 'REVOKE ROLE CORP_EHS_OWNER FROM USER "JAMAAL_SMITH@CARGILL.COM"');
add('032', 'retire', 'DROP ROLE IF EXISTS CORP_EHS_OWNER');
add('032', 'record', 'UPDATE ' + T + "ACCESS_GRANT SET IS_ACTIVE = FALSE, STATUS = 'REVOKED', LAST_ERROR = 'Retired by DEC-24 rename: humans own nothing', UPDATED_AT = CURRENT_TIMESTAMP() WHERE SNOWFLAKE_ROLE = 'CORP_EHS_OWNER'");
add('032', 'record', 'UPDATE ' + T + "ACCESS_GRANT SET SNOWFLAKE_ROLE = '" + R.dataConsumer + "', ACCESS_TIER = 'DATACONSUMER', UPDATED_AT = CURRENT_TIMESTAMP() WHERE SNOWFLAKE_ROLE = 'CORP_EHS_READER'");
add('032', 'record', 'UPDATE ' + T + "ACCESS_GRANT SET SNOWFLAKE_ROLE = '" + R.dataEngineer + "', ACCESS_TIER = 'DATAENGINEER', UPDATED_AT = CURRENT_TIMESTAMP() WHERE SNOWFLAKE_ROLE = 'CORP_EHS_ENGINEER'");
// ---- 033 owning-entity list (DEC-28)
add('033', 'ddl', 'CREATE TABLE IF NOT EXISTS ' + T + "REF_OWNING_ENTITY (ENTITY_CODE VARCHAR(100) NOT NULL PRIMARY KEY, DISPLAY_NAME VARCHAR(200) NOT NULL, ENTITY_LEVEL VARCHAR(20) NOT NULL, PARENT_CODE VARCHAR(100), ALIASES ARRAY, IS_ACTIVE BOOLEAN DEFAULT TRUE, SOURCE VARCHAR(30) DEFAULT 'STEWARD', NOTE VARCHAR(500), UPDATED_AT TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP()) COMMENT = 'Owning entities (DEC-28): ENTERPRISE > FUNCTION > SUBGROUP. Teams are added as SUBGROUP by V_OWNING_ENTITY; add FUNCTION rows here and set a subgroup row PARENT_CODE to place a team under one.'");
const ents = Object.keys(AREA_NAMES).map(a => '(' + [a, AREA_NAMES[a], 'ENTERPRISE'].map(q).join(', ') + ', ' + q(JSON.stringify([tok(AREA_NAMES[a])])) + ')');
add('033', 'dml', 'MERGE INTO ' + T + 'REF_OWNING_ENTITY r USING (SELECT column1 AS C, column2 AS D, column3 AS L, PARSE_JSON(column4)::ARRAY AS A FROM VALUES ' + ents.join(', ') + ") s ON r.ENTITY_CODE = s.C WHEN MATCHED THEN UPDATE SET r.DISPLAY_NAME = s.D, r.ENTITY_LEVEL = s.L, r.ALIASES = s.A, r.UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (ENTITY_CODE, DISPLAY_NAME, ENTITY_LEVEL, PARENT_CODE, ALIASES, SOURCE) VALUES (s.C, s.D, s.L, NULL, s.A, 'SEED')");
add('033', 'ddl', 'CREATE OR REPLACE VIEW ' + T + 'V_OWNING_ENTITY AS SELECT ENTITY_CODE, DISPLAY_NAME, ENTITY_LEVEL, PARENT_CODE, ALIASES, SOURCE FROM ' + T + 'REF_OWNING_ENTITY WHERE IS_ACTIVE '
  + "UNION ALL SELECT LOWER(t.TEAM_NAME), COALESCE(NULLIF(t.SUBGROUP, ''), t.TEAM_NAME), 'SUBGROUP', LOWER(t.AREA_CODE), ARRAY_CONSTRUCT(TRIM(LOWER(REGEXP_REPLACE(REPLACE(t.SUBGROUP, '&', ' and '), '[^A-Za-z0-9]+', '_')), '_')), 'TEAM' FROM " + T + 'TEAM t WHERE t.IS_ACTIVE AND NOT EXISTS (SELECT 1 FROM ' + T + 'REF_OWNING_ENTITY r WHERE r.ENTITY_CODE = LOWER(t.TEAM_NAME))');
add('033', 'dml', 'UPDATE ' + T + "DATA_PRODUCT SET OWNING_ENTITY_LEVEL = 'ENTERPRISE' WHERE OWNING_ENTITY_LEVEL = 'FUNCTION' AND OWNING_ENTITY IN (" + Object.keys(AREA_NAMES).map(q).join(', ') + ')');

// ---- 034 public intake site (DEC-30): web submissions wait for a human reviewer
add('034', 'ddl', 'CREATE TABLE IF NOT EXISTS ' + T + "WEB_SUBMISSION (SUBMISSION_ID VARCHAR(36) NOT NULL PRIMARY KEY, KIND VARCHAR(10) NOT NULL, STATUS VARCHAR(20) NOT NULL, SUBMITTER_EMAIL VARCHAR(200), SUBMITTER_NAME VARCHAR(120), TEAM_NAME VARCHAR(100), TITLE VARCHAR(200), PAYLOAD VARIANT, NAMING VARIANT, AI_REVIEW VARIANT, REVIEW_TOKEN VARCHAR(100), REVIEWER_EMAIL VARCHAR(200), REVIEW_NOTE VARCHAR(2000), RESULT VARIANT, CLIENT_IP VARCHAR(64), USER_AGENT VARCHAR(300), CREATED_AT TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP(), REVIEWED_AT TIMESTAMP_NTZ, UPDATED_AT TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP()) COMMENT = 'Requests from the public intake site (DEC-30). PENDING_REVIEW until a WEB_REVIEWERS member approves (runs Save Team / Register Data Product) or rejects.'");
add('034', 'dml', 'MERGE INTO ' + T + "MINERVA_CONFIG t USING (SELECT * FROM VALUES ('WEB_REVIEWERS', 'jamaal_smith@cargill.com, jdsmithwes@protonmail.com'), ('WEB_BASE_URL', 'https://dephox829dd3d.cloudfront.net')) s(K, V) ON t.CONFIG_KEY = s.K WHEN MATCHED THEN UPDATE SET CONFIG_VALUE = s.V, UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (CONFIG_KEY, CONFIG_VALUE) VALUES (s.K, s.V)");

// ---- 035 complete change log: every activity becomes a CHANGE_REQUEST (DEC-31)
// Workflows already write AUDIT_EVENT, WEB_SUBMISSION, OKTA_ACCOUNT, ACCESS_GRANT and
// ACCESS_GRANT_LOG. SP_SYNC_CHANGE_LOG turns every row there into a closed change record
// (idempotent: SOURCE_TABLE + SOURCE_ID), so new event types are covered without
// touching the workflows. The n8n workflow "Minerva – Change Log Sync" calls it every 10 minutes.
for (const c of ['ACTIVITY VARCHAR(60)', 'SOURCE_TABLE VARCHAR(30)', 'SOURCE_ID VARCHAR(400)', 'ACTOR VARCHAR(200)']) add('035', 'ddl', 'ALTER TABLE ' + T + 'CHANGE_REQUEST ADD COLUMN IF NOT EXISTS ' + c);
add('035', 'ddl', 'CREATE TABLE IF NOT EXISTS ' + T + "REF_CHANGE_ACTIVITY (EVENT_TYPE VARCHAR(60) NOT NULL PRIMARY KEY, ACTIVITY VARCHAR(60) NOT NULL, CI_TYPE VARCHAR(20) NOT NULL, CHANGE_TYPE VARCHAR(20) DEFAULT 'STANDARD', RISK VARCHAR(10) DEFAULT 'LOW', LOGGED_BY_WORKFLOW BOOLEAN DEFAULT FALSE, DESCRIPTION VARCHAR(200)) COMMENT = 'Maps AUDIT_EVENT.EVENT_TYPE to a change-log activity (DEC-31). LOGGED_BY_WORKFLOW = the workflow already writes its own CHANGE_REQUEST. Unmapped event types are still logged, with ACTIVITY = EVENT_TYPE.'");
const ACT = [
  // event type, activity, CI type, change type, risk, logged by workflow, description
  ['TEAM_CREATED', 'TEAM_CREATE', 'TEAM', 'STANDARD', 'LOW', false, 'Team created'],
  ['TEAM_UPDATED', 'TEAM_UPDATE', 'TEAM', 'STANDARD', 'LOW', false, 'Team updated'],
  ['TEAM_MEMBERS_ADDED', 'TEAM_UPDATE', 'TEAM', 'STANDARD', 'LOW', false, 'People added to team'],
  ['TEAM_SYNCED_FROM_GIT', 'TEAM_UPDATE', 'TEAM', 'STANDARD', 'LOW', false, 'Team updated from a merged pull request'],
  ['TEAM_RETIRED', 'TEAM_DELETE', 'TEAM', 'STANDARD', 'MEDIUM', false, 'Team retired'],
  ['TEAM_OBJECTS_DROPPED', 'TEAM_OBJECTS_DROP', 'TEAM', 'STANDARD', 'MEDIUM', true, 'Retired team objects dropped'],
  ['PRODUCT_REGISTERED', 'PRODUCT_REGISTER', 'PRODUCT', 'STANDARD', 'LOW', false, 'Data product registered'],
  ['PRODUCT_SYNCED_FROM_GIT', 'PRODUCT_UPDATE', 'PRODUCT', 'STANDARD', 'LOW', false, 'Data product updated from a merged pull request'],
  ['PRODUCT_NAMING_REJECTED', 'PRODUCT_REGISTER', 'PRODUCT', 'STANDARD', 'LOW', false, 'Data product registration rejected by naming rules'],
  ['PRODUCT_RETIRED', 'PRODUCT_DELETE', 'PRODUCT', 'STANDARD', 'MEDIUM', false, 'Data product retired'],
  ['PRODUCT_PROVISIONED', 'PRODUCT_SANDBOX_PROVISION', 'PRODUCT', 'STANDARD', 'LOW', false, 'Data product sandbox provisioned'],
  ['PRODUCT_SND_PROVISIONED', 'PRODUCT_SANDBOX_PROVISION', 'PRODUCT', 'STANDARD', 'LOW', true, 'Data product sandbox provisioned'],
  ['PRODUCT_SND_PROVISION_FAILED', 'PRODUCT_SANDBOX_PROVISION', 'PRODUCT', 'STANDARD', 'LOW', true, 'Data product sandbox provisioning failed'],
  ['ACCESS_PROVISIONED', 'ACCESS_RECONCILE', 'ACCESS', 'STANDARD', 'LOW', false, 'Snowflake access reconciled for team'],
  ['OKTA_PROVISION_FAILED', 'OKTA_USER_PROVISION', 'PERSON', 'STANDARD', 'LOW', false, 'Okta provisioning failed'],
  ['OKTA_USER_DEACTIVATED', 'OKTA_USER_DEACTIVATE', 'PERSON', 'STANDARD', 'LOW', false, 'Okta user deactivated'],
  ['GITHUB_TEAM_SYNCED', 'GITHUB_TEAM_SYNC', 'TEAM', 'STANDARD', 'LOW', false, 'GitHub team created or membership synced'],
  ['GITHUB_TEAM_DELETED', 'GITHUB_TEAM_DELETE', 'TEAM', 'STANDARD', 'LOW', false, 'GitHub team deleted'],
  ['GIT_MERGED', 'GIT_PR_MERGE', 'REPO', 'STANDARD', 'LOW', false, 'Pull request merged'],
  ['ENV_PROMOTED', 'ENV_PROMOTE', 'PRODUCT', 'NORMAL', 'MEDIUM', true, 'Promoted to the next environment'],
  ['ENV_PROMOTION_FAILED', 'ENV_PROMOTE', 'PRODUCT', 'NORMAL', 'MEDIUM', true, 'Promotion failed'],
  ['PROMOTION_FAILED', 'ENV_PROMOTE', 'PRODUCT', 'NORMAL', 'MEDIUM', true, 'Promotion failed'],
  ['NAMING_MIGRATED', 'PLATFORM_MIGRATION', 'PLATFORM', 'NORMAL', 'LOW', true, 'Platform migration'],
  ['NAMING_MIGRATION_FAILED', 'PLATFORM_MIGRATION', 'PLATFORM', 'NORMAL', 'LOW', true, 'Platform migration failed'],
];
add('035', 'dml', 'MERGE INTO ' + T + 'REF_CHANGE_ACTIVITY r USING (SELECT column1 AS E, column2 AS A, column3 AS C, column4 AS K, column5 AS R, column6 AS W, column7 AS D FROM VALUES '
  + ACT.map(a => '(' + [a[0], a[1], a[2], a[3], a[4]].map(q).join(', ') + ', ' + (a[5] ? 'TRUE' : 'FALSE') + ', ' + q(a[6]) + ')').join(', ')
  + ') s ON r.EVENT_TYPE = s.E WHEN MATCHED THEN UPDATE SET r.ACTIVITY = s.A, r.CI_TYPE = s.C, r.CHANGE_TYPE = s.K, r.RISK = s.R, r.LOGGED_BY_WORKFLOW = s.W, r.DESCRIPTION = s.D WHEN NOT MATCHED THEN INSERT (EVENT_TYPE, ACTIVITY, CI_TYPE, CHANGE_TYPE, RISK, LOGGED_BY_WORKFLOW, DESCRIPTION) VALUES (s.E, s.A, s.C, s.K, s.R, s.W, s.D)');
add('035', 'ddl', 'CREATE TABLE IF NOT EXISTS ' + T + "CHANGE_LOG_SYNC_RUN (RUN_ID VARCHAR(36) DEFAULT UUID_STRING(), RAN_AT TIMESTAMP_TZ DEFAULT CURRENT_TIMESTAMP(), FROM_AUDIT NUMBER, FROM_WEB NUMBER, FROM_OKTA NUMBER, FROM_ACCESS NUMBER, FROM_GRANT_LOG NUMBER) COMMENT = 'One row per SP_SYNC_CHANGE_LOG run (DEC-31)'");
const CR = 'INSERT INTO ' + T + 'CHANGE_REQUEST (CHANGE_ID, CHANGE_TYPE, STATE, CLOSE_CODE, RISK, SHORT_DESCRIPTION, CI_TYPE, CI_ID, CI_NAME, TEAM_ID, FROM_ENV, TO_ENV, REQUESTED_BY, APPROVED_BY, APPROVAL_SOURCE, IMPLEMENTED_BY, ACTUAL_START, ACTUAL_END, EVIDENCE, CLOSED_AT, ACTIVITY, SOURCE_TABLE, SOURCE_ID, ACTOR) ';
const notLogged = (tbl, id) => ' AND NOT EXISTS (SELECT 1 FROM ' + T + "CHANGE_REQUEST c WHERE c.SOURCE_TABLE = '" + tbl + "' AND c.SOURCE_ID = " + id + ')';
const fromAudit = CR + "SELECT UUID_STRING(), COALESCE(m.CHANGE_TYPE, 'STANDARD'), 'CLOSED', "
  + "CASE WHEN e.EVENT_TYPE ILIKE '%FAILED%' THEN 'FAILED' WHEN e.EVENT_TYPE ILIKE '%REJECTED%' THEN 'CANCELLED' ELSE 'SUCCESSFUL' END, COALESCE(m.RISK, 'LOW'), "
  + "LEFT(COALESCE(m.DESCRIPTION, INITCAP(REPLACE(e.EVENT_TYPE, '_', ' '))) || COALESCE(': ' || COALESCE(e.DETAILS:productName::STRING, e.DETAILS:product::STRING, e.DETAILS:email::STRING, t.TEAM_NAME, e.DETAILS:teamName::STRING), ''), 500), "
  + "COALESCE(m.CI_TYPE, CASE WHEN e.EVENT_TYPE LIKE 'TEAM%' THEN 'TEAM' WHEN e.EVENT_TYPE LIKE 'PRODUCT%' THEN 'PRODUCT' WHEN e.EVENT_TYPE LIKE 'OKTA%' THEN 'PERSON' WHEN e.EVENT_TYPE LIKE 'ACCESS%' THEN 'ACCESS' WHEN e.EVENT_TYPE LIKE 'GIT%' THEN 'REPO' ELSE 'PLATFORM' END), "
  + "LEFT(COALESCE(e.DETAILS:productId::STRING, e.TEAM_ID), 36), LEFT(COALESCE(e.DETAILS:productName::STRING, e.DETAILS:email::STRING, t.TEAM_NAME, e.DETAILS:teamName::STRING), 300), e.TEAM_ID, "
  + "COALESCE(e.DETAILS:fromEnv::STRING, e.DETAILS:env::STRING, 'SBX'), COALESCE(e.DETAILS:toEnv::STRING, e.DETAILS:env::STRING, 'SBX'), "
  + "LEFT(COALESCE(e.DETAILS:requestedBy::STRING, e.DETAILS:submittedBy::STRING, e.DETAILS:mergedBy::STRING, e.ACTOR), 320), LEFT(COALESCE(e.DETAILS:approvedBy::STRING, e.DETAILS:approver::STRING), 320), e.SOURCE, "
  + "LEFT('N8N_SVC (' || COALESCE(e.ACTOR, 'workflow') || ')', 100), e.CREATED_AT, e.CREATED_AT, "
  + "OBJECT_CONSTRUCT('auditEventId', e.EVENT_ID, 'eventType', e.EVENT_TYPE, 'requestId', e.REQUEST_ID, 'gitPrNumber', e.GIT_PR_NUMBER, 'gitCommitSha', e.GIT_COMMIT_SHA, 'details', e.DETAILS), e.CREATED_AT, "
  + "COALESCE(m.ACTIVITY, e.EVENT_TYPE), 'AUDIT_EVENT', e.EVENT_ID, e.ACTOR "
  + 'FROM ' + T + 'AUDIT_EVENT e LEFT JOIN ' + T + 'REF_CHANGE_ACTIVITY m ON m.EVENT_TYPE = e.EVENT_TYPE LEFT JOIN ' + T + 'TEAM t ON t.TEAM_ID = e.TEAM_ID '
  + 'WHERE NOT COALESCE(m.LOGGED_BY_WORKFLOW, FALSE)' + notLogged('AUDIT_EVENT', 'e.EVENT_ID') + ' ORDER BY e.CREATED_AT';
const webStage = "SELECT w.*, s.STAGE, IFF(s.STAGE = 'SUBMITTED', w.CREATED_AT, COALESCE(w.REVIEWED_AT, w.UPDATED_AT)) AS AT FROM " + T + "WEB_SUBMISSION w, (SELECT 'SUBMITTED' AS STAGE UNION ALL SELECT 'DECIDED') s WHERE s.STAGE = 'SUBMITTED' OR w.STATUS IN ('APPROVED', 'REJECTED', 'FAILED')";
const fromWeb = CR + "SELECT UUID_STRING(), 'STANDARD', 'CLOSED', CASE WHEN x.STAGE = 'SUBMITTED' THEN 'SUCCESSFUL' WHEN x.STATUS = 'APPROVED' THEN 'SUCCESSFUL' WHEN x.STATUS = 'REJECTED' THEN 'CANCELLED' ELSE 'FAILED' END, 'LOW', "
  + "LEFT(CASE WHEN x.STAGE = 'SUBMITTED' THEN 'Intake request submitted: ' WHEN x.STATUS = 'APPROVED' THEN 'Intake request approved: ' WHEN x.STATUS = 'REJECTED' THEN 'Intake request rejected: ' ELSE 'Intake request approved but provisioning failed: ' END || COALESCE(x.TITLE, x.TEAM_NAME, ''), 500), "
  + "IFF(x.KIND = 'TEAM', 'TEAM', 'PRODUCT'), x.SUBMISSION_ID, LEFT(COALESCE(x.NAMING:productName::STRING, x.TEAM_NAME), 300), tt.TEAM_ID, 'SBX', 'SBX', "
  + "x.SUBMITTER_EMAIL, IFF(x.STAGE = 'DECIDED', x.REVIEWER_EMAIL, NULL), 'WEB_REVIEW', 'N8N_SVC (Web API)', x.AT, x.AT, "
  + "OBJECT_CONSTRUCT('submissionId', x.SUBMISSION_ID, 'kind', x.KIND, 'status', x.STATUS, 'payload', x.PAYLOAD, 'naming', x.NAMING, 'aiReview', x.AI_REVIEW, 'reviewNote', x.REVIEW_NOTE, 'result', x.RESULT), x.AT, "
  + "CASE WHEN x.STAGE = 'SUBMITTED' THEN 'INTAKE_SUBMIT' WHEN x.STATUS = 'APPROVED' THEN 'INTAKE_APPROVE' WHEN x.STATUS = 'REJECTED' THEN 'INTAKE_REJECT' ELSE 'INTAKE_FAIL' END, "
  + "'WEB_SUBMISSION', x.SUBMISSION_ID || ':' || IFF(x.STAGE = 'SUBMITTED', 'SUBMITTED', x.STATUS), IFF(x.STAGE = 'SUBMITTED', x.SUBMITTER_EMAIL, x.REVIEWER_EMAIL) "
  + 'FROM (' + webStage + ') x LEFT JOIN (SELECT TEAM_NAME, MAX(TEAM_ID) AS TEAM_ID FROM ' + T + 'TEAM GROUP BY TEAM_NAME) tt ON tt.TEAM_NAME = x.TEAM_NAME WHERE TRUE' + notLogged('WEB_SUBMISSION', "x.SUBMISSION_ID || ':' || IFF(x.STAGE = 'SUBMITTED', 'SUBMITTED', x.STATUS)") + ' ORDER BY x.AT';
const oktaKey = "'OKTA:' || o.EMAIL || ':' || COALESCE(o.OKTA_STATUS, '') || ':' || COALESCE(o.IN_ACCESS_GROUP::STRING, '')";
const fromOkta = CR + "SELECT UUID_STRING(), 'STANDARD', 'CLOSED', 'SUCCESSFUL', 'LOW', LEFT('Okta account ' || LOWER(COALESCE(o.OKTA_STATUS, 'updated')) || IFF(o.IN_ACCESS_GROUP, ', in the Snowflake access group', '') || ': ' || o.EMAIL, 500), "
  + "'PERSON', LEFT(o.OKTA_USER_ID, 36), o.EMAIL, tt.TEAM_ID, 'SBX', 'SBX', 'Access Provisioner', NULL, 'AGENT', 'N8N_SVC (Okta Provisioner)', o.UPDATED_AT, o.UPDATED_AT, "
  + "OBJECT_CONSTRUCT('email', o.EMAIL, 'oktaUserId', o.OKTA_USER_ID, 'status', o.OKTA_STATUS, 'inAccessGroup', o.IN_ACCESS_GROUP, 'activationEmailSent', o.ACTIVATION_EMAIL_SENT, 'createdByAutomation', o.CREATED_BY_AUTOMATION, 'team', o.LAST_TEAM), o.UPDATED_AT, "
  + "IFF(o.OKTA_STATUS IN ('DEPROVISIONED', 'SUSPENDED'), 'OKTA_USER_DEACTIVATE', 'OKTA_USER_PROVISION'), 'OKTA_ACCOUNT', " + oktaKey + ", 'okta-provisioner' "
  + 'FROM ' + T + 'OKTA_ACCOUNT o LEFT JOIN (SELECT TEAM_NAME, MAX(TEAM_ID) AS TEAM_ID FROM ' + T + 'TEAM GROUP BY TEAM_NAME) tt ON tt.TEAM_NAME = o.LAST_TEAM WHERE NOT (o.OKTA_STATUS = \'DEPROVISIONED\' AND EXISTS (SELECT 1 FROM ' + T + "AUDIT_EVENT a WHERE a.EVENT_TYPE = 'OKTA_USER_DEACTIVATED' AND LOWER(a.DETAILS:email::STRING) = LOWER(o.EMAIL)))" + notLogged('OKTA_ACCOUNT', oktaKey);
const grantKey = "'GRANT:' || g.TEAM_ID || ':' || g.SNOWFLAKE_ROLE || ':' || COALESCE(g.USER_NAME, g.EMAIL, '') || ':' || COALESCE(g.STATUS, '') || ':' || g.IS_ACTIVE::STRING";
const fromAccess = CR + "SELECT UUID_STRING(), 'STANDARD', 'CLOSED', IFF(g.LAST_ERROR IS NOT NULL AND g.IS_ACTIVE, 'FAILED', 'SUCCESSFUL'), 'LOW', "
  + "LEFT(IFF(g.IS_ACTIVE, 'Snowflake role granted: ', 'Snowflake role revoked: ') || g.SNOWFLAKE_ROLE || ' ' || IFF(g.IS_ACTIVE, 'to ', 'from ') || COALESCE(g.EMAIL, g.USER_NAME), 500), "
  + "'ACCESS', g.TEAM_ID, LEFT(g.SNOWFLAKE_ROLE, 300), g.TEAM_ID, 'SBX', 'SBX', 'Access Provisioner', NULL, 'AGENT', 'N8N_SVC (Access Provisioner)', g.UPDATED_AT, g.UPDATED_AT, "
  + "OBJECT_CONSTRUCT('role', g.SNOWFLAKE_ROLE, 'user', g.USER_NAME, 'email', g.EMAIL, 'tier', g.ACCESS_TIER, 'status', g.STATUS, 'active', g.IS_ACTIVE, 'error', g.LAST_ERROR, 'requestId', g.REQUEST_ID), g.UPDATED_AT, "
  + "IFF(g.IS_ACTIVE, 'ACCESS_GRANT', 'ACCESS_REVOKE'), 'ACCESS_GRANT', " + grantKey + ", 'access-provisioner' "
  + 'FROM ' + T + 'ACCESS_GRANT g WHERE TRUE' + notLogged('ACCESS_GRANT', grantKey) + ' ORDER BY g.UPDATED_AT';
const fromGrantLog = CR + "SELECT l.GRANT_ID, 'STANDARD', 'CLOSED', IFF(l.ERROR IS NULL, 'SUCCESSFUL', 'FAILED'), 'LOW', LEFT(INITCAP(COALESCE(l.STATUS, 'changed')) || ' ' || l.SNOWFLAKE_ROLE || ' for ' || l.MEMBER_EMAIL, 500), "
  + "'ACCESS', l.TEAM_ID, LEFT(l.SNOWFLAKE_ROLE, 300), l.TEAM_ID, l.ENV, l.ENV, l.MEMBER_EMAIL, l.APPROVED_BY, l.APPROVAL_SOURCE, 'N8N_SVC', l.GRANTED_AT, l.GRANTED_AT, "
  + "OBJECT_CONSTRUCT('grantId', l.GRANT_ID, 'justification', l.JUSTIFICATION, 'accessLevel', l.ACCESS_LEVEL, 'error', l.ERROR, 'expiresAt', l.EXPIRES_AT), l.GRANTED_AT, "
  + "IFF(l.STATUS = 'REVOKED', 'ACCESS_REVOKE', 'ACCESS_GRANT'), 'ACCESS_GRANT_LOG', l.GRANT_ID, l.APPROVED_BY FROM " + T + 'ACCESS_GRANT_LOG l WHERE l.CHANGE_ID IS NULL' + notLogged('ACCESS_GRANT_LOG', 'l.GRANT_ID');
const label = 'UPDATE ' + T + "CHANGE_REQUEST SET ACTIVITY = CASE WHEN IMPLEMENTED_BY ILIKE '%Promoter%' THEN 'ENV_PROMOTE' WHEN IMPLEMENTED_BY ILIKE '%Product Provisioner%' THEN 'PRODUCT_SANDBOX_PROVISION' WHEN IMPLEMENTED_BY ILIKE '%Migration%' THEN 'PLATFORM_MIGRATION' WHEN IMPLEMENTED_BY ILIKE '%cleanup%' THEN 'TEAM_OBJECTS_DROP' ELSE 'OTHER' END, SOURCE_TABLE = 'WORKFLOW', ACTOR = COALESCE(ACTOR, IMPLEMENTED_BY) WHERE ACTIVITY IS NULL";
const proc = 'CREATE OR REPLACE PROCEDURE ' + T + "SP_SYNC_CHANGE_LOG() RETURNS VARCHAR LANGUAGE SQL COMMENT = 'Turns every recorded activity into a closed CHANGE_REQUEST (DEC-31). Idempotent; safe to call any time.' EXECUTE AS OWNER AS $$\n"
  + 'DECLARE n_audit INTEGER DEFAULT 0; n_web INTEGER DEFAULT 0; n_okta INTEGER DEFAULT 0; n_access INTEGER DEFAULT 0; n_log INTEGER DEFAULT 0;\nBEGIN\n  BEGIN TRANSACTION;\n'
  + '  ' + fromAudit + ';\n  n_audit := SQLROWCOUNT;\n'
  + '  ' + fromWeb + ';\n  n_web := SQLROWCOUNT;\n'
  + '  ' + fromOkta + ';\n  n_okta := SQLROWCOUNT;\n'
  + '  ' + fromAccess + ';\n  n_access := SQLROWCOUNT;\n'
  + '  ' + fromGrantLog + ';\n  n_log := SQLROWCOUNT;\n'
  + '  UPDATE ' + T + "ACCESS_GRANT_LOG l SET CHANGE_ID = l.GRANT_ID WHERE l.CHANGE_ID IS NULL AND EXISTS (SELECT 1 FROM " + T + "CHANGE_REQUEST c WHERE c.SOURCE_TABLE = 'ACCESS_GRANT_LOG' AND c.SOURCE_ID = l.GRANT_ID);\n"
  + '  ' + label + ';\n'
  + '  INSERT INTO ' + T + 'CHANGE_LOG_SYNC_RUN (FROM_AUDIT, FROM_WEB, FROM_OKTA, FROM_ACCESS, FROM_GRANT_LOG) SELECT :n_audit, :n_web, :n_okta, :n_access, :n_log;\n'
  + "  COMMIT;\n  RETURN 'audit ' || n_audit || ', web ' || n_web || ', okta ' || n_okta || ', access ' || n_access || ', grant log ' || n_log;\nEXCEPTION\n  WHEN OTHER THEN\n    ROLLBACK;\n    RAISE;\nEND;\n$$";
add('035', 'ddl', proc);
add('035', 'ddl', 'CREATE OR REPLACE VIEW ' + T + "V_CHANGE_LIST AS SELECT 'CHG' || LPAD(c.CHANGE_SEQ::STRING, 7, '0') AS CHANGE_NUMBER, c.ACTIVITY, c.CHANGE_TYPE, c.STATE, c.CLOSE_CODE, c.RISK, "
  + 'c.SHORT_DESCRIPTION, t.TEAM_NAME, c.CI_TYPE, c.CI_NAME, c.FROM_ENV, c.TO_ENV, c.REQUESTED_BY, c.APPROVED_BY, c.APPROVAL_SOURCE, c.ACTOR, c.IMPLEMENTED_BY, c.PLANNED_START, c.ACTUAL_START, c.ACTUAL_END, '
  + "DATEDIFF('second', c.ACTUAL_START, c.ACTUAL_END) AS IMPLEMENT_SECONDS, (SELECT COUNT(*) FROM " + T + 'ACCESS_GRANT_LOG g WHERE g.CHANGE_ID = c.CHANGE_ID) AS GRANTS_APPLIED, '
  + 'c.SOURCE_TABLE, c.SOURCE_ID, c.VALIDATION, c.EVIDENCE, c.CHANGE_ID, c.CREATED_AT FROM ' + T + 'CHANGE_REQUEST c LEFT JOIN ' + T + 'TEAM t ON t.TEAM_ID = c.TEAM_ID');
add('035', 'backfill', 'CALL ' + T + 'SP_SYNC_CHANGE_LOG()');

// 031/032 were applied 2026-12-07 (executions 128 and 130; change a0058b40-52e4-4efa-a797-2342e638ac6c).
// ---- 036 primary warehouse per team (DEC-32): TARGET_PLATFORM + PLATFORM_ENVIRONMENT
// Snowflake stays the system of record for every platform. main's workflows act only on SNOWFLAKE
// teams; AWS and Databricks teams are handled by their own workflows (branch platform/aws).
add('036', 'ddl', 'ALTER TABLE ' + T + "TEAM ADD COLUMN IF NOT EXISTS TARGET_PLATFORM VARCHAR(20) DEFAULT 'SNOWFLAKE'");
add('036', 'dml', 'UPDATE ' + T + "TEAM SET TARGET_PLATFORM = 'SNOWFLAKE' WHERE TARGET_PLATFORM IS NULL");
add('036', 'ddl', 'CREATE TABLE IF NOT EXISTS ' + T + "REF_TARGET_PLATFORM (PLATFORM VARCHAR(20) NOT NULL PRIMARY KEY, DISPLAY_NAME VARCHAR(100) NOT NULL, IS_AVAILABLE BOOLEAN NOT NULL DEFAULT FALSE, SORT_ORDER NUMBER(3) NOT NULL, DESCRIPTION VARCHAR(500)) COMMENT = 'Primary warehouses a team can choose (DEC-32). IS_AVAILABLE controls what the intake site offers.'");
const plats = [['SNOWFLAKE', 'Snowflake', true, 1, 'Team data and compute in the Minerva Snowflake account'],
  ['AWS', 'AWS', false, 2, 'Minerva lakehouse and compute AWS accounts (S3, Glue, Lake Formation, Athena, SageMaker Unified Studio)'],
  ['DATABRICKS', 'Databricks', false, 3, 'Databricks on AWS with Unity Catalog (coming soon)']];
add('036', 'dml', 'MERGE INTO ' + T + 'REF_TARGET_PLATFORM r USING (SELECT column1 AS P, column2 AS D, column3 AS A, column4 AS O, column5 AS X FROM VALUES '
  + plats.map(x => '(' + q(x[0]) + ', ' + q(x[1]) + ', ' + (x[2] ? 'TRUE' : 'FALSE') + ', ' + x[3] + ', ' + q(x[4]) + ')').join(', ')
  + ') s ON r.PLATFORM = s.P WHEN MATCHED THEN UPDATE SET r.DISPLAY_NAME = s.D, r.SORT_ORDER = s.O, r.DESCRIPTION = s.X WHEN NOT MATCHED THEN INSERT (PLATFORM, DISPLAY_NAME, IS_AVAILABLE, SORT_ORDER, DESCRIPTION) VALUES (s.P, s.D, s.A, s.O, s.X)');
add('036', 'ddl', 'CREATE TABLE IF NOT EXISTS ' + T + "PLATFORM_ENVIRONMENT (PLATFORM VARCHAR(20) NOT NULL, ENV_STAGE VARCHAR(10) NOT NULL, DATA_ENV VARCHAR(5) NOT NULL, PLAT_ENV VARCHAR(5) NOT NULL, STATUS VARCHAR(20) NOT NULL, DEPLOY_COMMIT_SHA VARCHAR(40), BUILD_ID VARCHAR(300), CHANGE_ID VARCHAR(36), DEPLOYED_AT TIMESTAMP_NTZ, UPDATED_AT TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP(), NOTES VARCHAR(1000), PRIMARY KEY (PLATFORM, ENV_STAGE)) COMMENT = 'One row per platform and stage (DEC-33). STATUS: READY, NOT_DEPLOYED, DEPLOYING, FAILED, NOT_AVAILABLE. AWS UAT/PROD are built on the first promotion into them.'");
const envs = [['SBX', 'snd', 'snd'], ['DEV', 'dev', 'dev'], ['UAT', 'qa', 'dev'], ['PROD', 'prd', 'prd']];
const seed = [];
for (const [stage, dataEnv, platEnv] of envs) {
  seed.push(['SNOWFLAKE', stage, dataEnv, dataEnv, 'READY', 'Objects are created per team and product when they reach this stage']);
  seed.push(['AWS', stage, dataEnv, platEnv, 'NOT_DEPLOYED', stage === 'UAT' || stage === 'PROD' ? 'Built by CodeBuild minerva-env-deploy on the first promotion into this stage' : 'Built at setup (infra/aws/envs/' + dataEnv + ')']);
  seed.push(['DATABRICKS', stage, dataEnv, platEnv, 'NOT_AVAILABLE', 'Not built yet']);
}
// Insert only: statuses are owned by the deploy workflows after seeding.
add('036', 'dml', 'MERGE INTO ' + T + 'PLATFORM_ENVIRONMENT r USING (SELECT column1 AS P, column2 AS S, column3 AS D, column4 AS E, column5 AS T, column6 AS N FROM VALUES '
  + seed.map(x => '(' + x.map(q).join(', ') + ')').join(', ')
  + ') s ON r.PLATFORM = s.P AND r.ENV_STAGE = s.S WHEN NOT MATCHED THEN INSERT (PLATFORM, ENV_STAGE, DATA_ENV, PLAT_ENV, STATUS, NOTES) VALUES (s.P, s.S, s.D, s.E, s.T, s.N)');
// The change log (DEC-31) covers the new platform activities as soon as they are written.
const act036 = [['TEAM_PLATFORM_SET', 'TEAM_UPDATE', 'TEAM', 'STANDARD', 'LOW', false, 'Team primary warehouse set'],
  ['ENV_DEPLOYED', 'ENV_DEPLOY', 'PLATFORM', 'NORMAL', 'MEDIUM', true, 'Platform environment built'],
  ['ENV_DEPLOY_FAILED', 'ENV_DEPLOY', 'PLATFORM', 'NORMAL', 'MEDIUM', true, 'Platform environment build failed'],
  ['AWS_RESOURCE_CHANGED', 'AWS_CHANGE', 'PLATFORM', 'STANDARD', 'LOW', false, 'AWS resource changed (from CloudTrail)']];
add('036', 'dml', 'MERGE INTO ' + T + 'REF_CHANGE_ACTIVITY r USING (SELECT column1 AS E, column2 AS A, column3 AS C, column4 AS K, column5 AS R, column6 AS W, column7 AS D FROM VALUES '
  + act036.map(x => '(' + [x[0], x[1], x[2], x[3], x[4]].map(q).join(', ') + ', ' + (x[5] ? 'TRUE' : 'FALSE') + ', ' + q(x[6]) + ')').join(', ')
  + ') s ON r.EVENT_TYPE = s.E WHEN MATCHED THEN UPDATE SET r.ACTIVITY = s.A, r.CI_TYPE = s.C, r.CHANGE_TYPE = s.K, r.RISK = s.R, r.LOGGED_BY_WORKFLOW = s.W, r.DESCRIPTION = s.D WHEN NOT MATCHED THEN INSERT (EVENT_TYPE, ACTIVITY, CI_TYPE, CHANGE_TYPE, RISK, LOGGED_BY_WORKFLOW, DESCRIPTION) VALUES (s.E, s.A, s.C, s.K, s.R, s.W, s.D)');

// ---- 037 global intake site: platform contract (DEC-37)
// One site for every warehouse. Main stays platform-agnostic: each platform registers the n8n
// workflows that preview names, set up a team and register a product. Snowflake's are main's own;
// AWS and Databricks register theirs from their branches. A platform is offered for requests only
// while IS_AVAILABLE is TRUE; its preview can be shown before that.
for (const c of ['TEAM_WORKFLOW_ID', 'PRODUCT_WORKFLOW_ID', 'PREVIEW_WORKFLOW_ID']) add('037', 'ddl', 'ALTER TABLE ' + T + 'REF_TARGET_PLATFORM ADD COLUMN IF NOT EXISTS ' + c + ' VARCHAR(40)');
const wf037 = [['SNOWFLAKE', '33KHOAd4LabyRGV4', 'fOP01ezdzo52p1vv', null, 'Team data and compute in the Minerva Snowflake account'],
  ['AWS', null, null, 'Rs9JHxI1WHzCHOHX', 'Minerva lakehouse and compute AWS accounts (S3, Glue, Lake Formation, Athena)'],
  ['DATABRICKS', null, null, '3lgxNtJtvVLiPSYH', 'Databricks on AWS with Unity Catalog, in the Minerva lakehouse and compute accounts']];
const qn = v => v == null ? 'NULL' : q(v);
add('037', 'dml', 'MERGE INTO ' + T + 'REF_TARGET_PLATFORM r USING (SELECT column1 AS P, column2 AS TW, column3 AS PW, column4 AS VW, column5 AS X FROM VALUES '
  + wf037.map(x => '(' + [x[0], x[1], x[2], x[3], x[4]].map(qn).join(', ') + ')').join(', ')
  + ') s ON r.PLATFORM = s.P WHEN MATCHED THEN UPDATE SET r.TEAM_WORKFLOW_ID = s.TW, r.PRODUCT_WORKFLOW_ID = s.PW, r.PREVIEW_WORKFLOW_ID = s.VW, r.DESCRIPTION = s.X');
add('037', 'ddl', 'ALTER TABLE ' + T + "WEB_SUBMISSION ADD COLUMN IF NOT EXISTS TARGET_PLATFORM VARCHAR(20) DEFAULT 'SNOWFLAKE'");
add('037', 'dml', 'UPDATE ' + T + "WEB_SUBMISSION SET TARGET_PLATFORM = 'SNOWFLAKE' WHERE TARGET_PLATFORM IS NULL");

// ---- 038 platform operations queue (DEC-38)
// Non-Snowflake team and product workflows write their Snowflake records, then queue what the platform
// must build. Each platform's runner sends a queued operation to its executor only when the stage is
// READY, the product is approved, and <PLATFORM>_RUNNER_ENABLED is 'true'; the outcome is written back
// here, to AUDIT_EVENT and to ACCESS_GRANT_LOG (now with PLATFORM). IS_AVAILABLE is not changed:
// opening a platform for requests stays a separate, logged decision.
add('038', 'ddl', 'CREATE TABLE IF NOT EXISTS ' + T + "PLATFORM_OPERATION (OP_ID VARCHAR(36) NOT NULL PRIMARY KEY, PLATFORM VARCHAR(20) NOT NULL, ENV_STAGE VARCHAR(10) NOT NULL, ACTION VARCHAR(40) NOT NULL, OP_SEQ NUMBER(4) DEFAULT 1, TARGET VARCHAR(300), SPEC VARIANT, TEAM_ID VARCHAR(36), PRODUCT_ID VARCHAR(36), SUBMISSION_ID VARCHAR(36), REQUEST_ID VARCHAR(36), STATUS VARCHAR(20) NOT NULL, ATTEMPTS NUMBER(4) DEFAULT 0, RESULT VARIANT, LAST_ERROR VARCHAR(2000), REQUESTED_BY VARCHAR(200), CREATED_AT TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP(), UPDATED_AT TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP(), APPLIED_AT TIMESTAMP_NTZ) COMMENT = 'Work a non-Snowflake platform must do (DEC-38). STATUS: QUEUED, RUNNING, APPLIED, FAILED, CANCELLED. Nothing retries on its own: set a FAILED row back to QUEUED through a logged change.'");
add('038', 'ddl', 'ALTER TABLE ' + T + "ACCESS_GRANT_LOG ADD COLUMN IF NOT EXISTS PLATFORM VARCHAR(20) DEFAULT 'SNOWFLAKE'");
add('038', 'dml', 'UPDATE ' + T + "ACCESS_GRANT_LOG SET PLATFORM = 'SNOWFLAKE' WHERE PLATFORM IS NULL");
add('038', 'dml', 'MERGE INTO ' + T + 'REF_CHANGE_ACTIVITY r USING (SELECT column1 AS E, column2 AS A, column3 AS C, column4 AS K, column5 AS R, column6 AS W, column7 AS D FROM VALUES '
  + "('PLATFORM_OPS_QUEUED', 'PLATFORM_CHANGE', 'PLATFORM', 'STANDARD', 'LOW', FALSE, 'Platform work queued for a team or product'), "
  + "('PLATFORM_OP_APPLIED', 'PLATFORM_CHANGE', 'PLATFORM', 'STANDARD', 'LOW', FALSE, 'Platform work applied'), "
  + "('PLATFORM_OP_FAILED', 'PLATFORM_CHANGE', 'PLATFORM', 'STANDARD', 'MEDIUM', FALSE, 'Platform work failed')"
  + ') s ON r.EVENT_TYPE = s.E WHEN MATCHED THEN UPDATE SET r.ACTIVITY = s.A, r.CI_TYPE = s.C, r.CHANGE_TYPE = s.K, r.RISK = s.R, r.LOGGED_BY_WORKFLOW = s.W, r.DESCRIPTION = s.D WHEN NOT MATCHED THEN INSERT (EVENT_TYPE, ACTIVITY, CI_TYPE, CHANGE_TYPE, RISK, LOGGED_BY_WORKFLOW, DESCRIPTION) VALUES (s.E, s.A, s.C, s.K, s.R, s.W, s.D)');
// Provisioners from the platform branches: one workflow handles both teams and products.
for (const [p, id] of [['AWS', 'I9cr3HVeG1UFHFdB'], ['DATABRICKS', '0rcPGM1iGZxrWWxV']]) add('038', 'dml', 'UPDATE ' + T + 'REF_TARGET_PLATFORM SET TEAM_WORKFLOW_ID = ' + q(id) + ', PRODUCT_WORKFLOW_ID = ' + q(id) + ' WHERE PLATFORM = ' + q(p));
add('038', 'dml', 'MERGE INTO ' + T + "MINERVA_CONFIG t USING (SELECT * FROM VALUES ('AWS_RUNNER_ENABLED', 'false'), ('DATABRICKS_RUNNER_ENABLED', 'false')) s(K, V) ON t.CONFIG_KEY = s.K WHEN NOT MATCHED THEN INSERT (CONFIG_KEY, CONFIG_VALUE) VALUES (s.K, s.V)");

// ---- 039 open Databricks for requests (DEC-40, Jamaal 2026-12-10)
// The intake site accepts Databricks as a team's primary warehouse and approvals hand off to the Databricks
// Provisioner. Its work waits in PLATFORM_OPERATION until the Databricks sandbox is READY and
// DATABRICKS_RUNNER_ENABLED is 'true'; neither is changed here.
add('039', 'dml', 'UPDATE ' + T + "REF_TARGET_PLATFORM SET IS_AVAILABLE = TRUE WHERE PLATFORM = 'DATABRICKS' AND TEAM_WORKFLOW_ID IS NOT NULL AND PRODUCT_WORKFLOW_ID IS NOT NULL");

// 032's retire and rename steps are not re-runnable, so inside n8n only the newest phase runs.
// The generated .sql files keep every step.
const APPLIED = typeof $input === 'undefined' ? [] : ['031', '032', '033', '034', '035', '036', '037', '038'];
return out.filter(i => !APPLIED.includes(i.json.phase)).map((i, n) => ({ json: { ...i.json, step: n + 1 } }));
