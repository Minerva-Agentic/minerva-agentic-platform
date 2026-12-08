// Minerva Tool – Register Data Product › Plan Product
// Validates the registration, applies the Minerva naming rules (DEC-24) and
// records source system + instance in SOURCE_REGISTRY. The Product Provisioner
// builds the SND database from what is stored here.
/*@naming*/

const s = $('Register Product Request').first().json;
const c = $input.first().json;
const parse = v => { if (!v) return []; try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return []; } };
const esc = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''");
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => { const r = Math.random() * 16 | 0; return (ch === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
const re = /^[a-z]+(-[a-z]+)*_[a-z]+(-[a-z]+)*@cargill[.]com$/;
const testEmails = String(c.TEST_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
const teamName = String(s.teamName || '').trim().toUpperCase();
const displayName = String(s.displayName || '').trim();
const owner = String(s.productOwner || '').trim().toLowerCase();
const allowed = ['Public', 'Internal', 'Confidential', 'Restricted'];
const cls = allowed.find(a => a.toLowerCase() === String(s.classification || '').trim().toLowerCase());
const errors = [];
if (!c.TEAM_ID) errors.push('Team ' + teamName + ' was not found.');
if (!displayName) errors.push('Data product name is required.');
if (!String(s.description || '').trim()) errors.push('Description is required.');
if (!re.test(owner) && !testEmails.includes(owner)) errors.push('Product owner ' + owner + ' is not firstname_lastname@cargill.com.');
if (!cls) errors.push('Classification must be Public, Internal, Confidential or Restricted.');

const norm = normalizeRegistration({
  teamName, areaCode: c.AREA_CODE, displayName,
  owningEntity: s.owningEntity, owningEntities: parse(c.OWNING_ENTITIES), dataLayers: s.dataLayers, servingPurpose: s.servingPurpose, sources: s.sources,
  existingBases: parse(c.DB_BASES).map(a => tok(a[0]) + '_' + tok(a[1])),
});
if (c.TEAM_ID) errors.push(...norm.errors);
const shortName = norm.product.toUpperCase();
const productName = teamName + '__' + shortName;
if (parse(c.PRODUCT_NAMES).includes(productName) && !errors.some(e => /already exists/.test(e))) errors.push('A data product named ' + productName + ' already exists.');
if (errors.length) return [{ json: { valid: false, errors, productName, warnings: norm.warnings, owningEntityChoices: norm.owningEntityChoices } }];

const registry = parse(c.SOURCES);
const sources = norm.sources.map(x => {
  const hit = registry.find(r => r[0] === x.system && String(r[1] || '') === x.instance);
  return Object.assign({}, x, { registered: !!hit, registryStatus: hit ? hit[2] : 'NEW_PROPOSED' });
});
const names = resolveNames({ team: norm.team, owningEntity: norm.owningEntity, product: norm.product, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose, sources: norm.sources });
const preview = { database: names.environments.SBX.database, schemas: names.environments.SBX.schemas.map(x => x.name), warehouse: names.environments.SBX.warehouse, later: { DEV: names.environments.DEV.database, UAT: names.environments.UAT.database, PROD: names.environments.PROD.database } };

const autoApproved = cls === 'Public' || cls === 'Internal';
const approval = autoApproved ? 'AUTO_APPROVED' : 'PENDING_APPROVAL';
const productId = uuid();
const requestId = uuid();
const T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const sourceText = String(s.sourceSystems || '').trim() || sources.map(x => x.label).join('; ');
const rec = [productId, c.TEAM_ID, productName, shortName, displayName, s.description, s.businessPurpose, owner, cls, s.domain, sourceText, s.outputPorts, s.refreshSla, s.consumers];
const sql = [];
sql.push('INSERT INTO ' + T + "DATA_PRODUCT (PRODUCT_ID, TEAM_ID, PRODUCT_NAME, SHORT_NAME, DISPLAY_NAME, DESCRIPTION, BUSINESS_PURPOSE, PRODUCT_OWNER, CLASSIFICATION, DOMAIN, SOURCE_SYSTEMS, OUTPUT_PORTS, REFRESH_SLA, CONSUMERS, STATUS, APPROVAL_STATUS, SOURCE, OWNING_ENTITY, OWNING_ENTITY_LEVEL, DATA_LAYERS, SERVING_PURPOSE, SOURCES_UNKNOWN) SELECT '"
  + rec.map(esc).join("', '") + "', 'REGISTERED', '" + approval + "', 'AGENT', '" + esc(norm.owningEntity) + "', '" + esc(norm.owningEntityLevel) + "', PARSE_JSON('" + esc(JSON.stringify(norm.dataLayers)) + "')::ARRAY, "
  + (norm.servingPurpose ? "'" + esc(norm.servingPurpose) + "'" : 'NULL') + ', ' + (norm.sourcesUnknown ? 'TRUE' : 'FALSE'));
for (const x of sources) {
  sql.push('MERGE INTO ' + T + "SOURCE_REGISTRY r USING (SELECT '" + esc(x.system) + "' AS N, '" + esc(x.instance) + "' AS I) s ON r.SRC_SYS_NAME = s.N AND r.SRC_SYS_INSTANCE = s.I"
    + " WHEN NOT MATCHED THEN INSERT (SRC_SYS_NAME, SRC_SYS_INSTANCE, IS_CDP, SOURCE_KIND, DISPLAY_NAME, STATUS, PROPOSED_BY, PROPOSED_FOR_PRODUCT) VALUES (s.N, s.I, "
    + (x.cdp ? 'TRUE' : 'FALSE') + ", '" + x.kind + "', '" + esc(x.displayName + (x.instance ? ' ' + x.instance : '')) + "', 'PROPOSED', '" + esc(owner) + "', '" + productId + "')");
}
if (sources.length) {
  const match = sources.map(x => "(SRC_SYS_NAME = '" + esc(x.system) + "' AND SRC_SYS_INSTANCE = '" + esc(x.instance) + "')").join(' OR ');
  sql.push('UPDATE ' + T + 'DATA_PRODUCT SET SOURCE_IDS = (SELECT ARRAY_AGG(SOURCE_ID) FROM ' + T + 'SOURCE_REGISTRY WHERE ' + match + ") WHERE PRODUCT_ID = '" + productId + "'");
}
const payload = { productId, productName, displayName, teamName, owner, classification: cls, approval, domain: s.domain || '', owningEntity: norm.owningEntity, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose, sources: sources.map(x => ({ system: x.system, instance: x.instance, cdp: x.cdp, registered: x.registered, inCatalog: x.catalog })), sourcesUnknown: norm.sourcesUnknown, plannedDatabase: preview.database, via: 'orchestrator' };
sql.push('INSERT INTO ' + T + "TEAM_REQUEST (REQUEST_ID, TEAM_ID, REQUEST_TYPE, STATUS, PAYLOAD, SOURCE) SELECT '" + requestId + "', '" + esc(c.TEAM_ID) + "', 'PRODUCT_NEW', '" + (autoApproved ? 'COMPLETED' : 'PENDING_APPROVAL') + "', PARSE_JSON('" + esc(JSON.stringify(payload)) + "'), 'AGENT'");
sql.push('INSERT INTO ' + T + "AUDIT_EVENT (TEAM_ID, REQUEST_ID, EVENT_TYPE, ACTOR, DETAILS, SOURCE) SELECT '" + esc(c.TEAM_ID) + "', '" + requestId + "', 'PRODUCT_REGISTERED', 'orchestrator-agent', PARSE_JSON('" + esc(JSON.stringify({ productId, productName, classification: cls, approval, approvedInChat: true, plannedDatabase: preview.database })) + "'), 'AGENT'");
return [{ json: { valid: true, autoApproved, approval, teamId: c.TEAM_ID, productId, productName, classification: cls, requestId, owningEntity: norm.owningEntity, owningEntityLevel: norm.owningEntityLevel, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose, sources, sourcesUnknown: norm.sourcesUnknown, preview, warnings: norm.warnings, statements: sql } }];
