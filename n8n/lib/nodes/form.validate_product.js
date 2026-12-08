// Minerva – Team Setup Form › Validate Product
// Same naming rules as the Register Data Product tool (n8n/lib/naming.js):
// owning entity, layers, serving purpose and catalog-checked sources are stored
// on DATA_PRODUCT and SOURCE_REGISTRY; the Product Provisioner builds from them.
/*@naming*/

const team = $('Load Team').first().json;
const s = $('Product Details').first().json;
const ag = $input.first().json.output || {};
const all = $('Get All Products').all().map(i => i.json);
const pick = (k, l) => { const v = s[k] ?? s[l]; return Array.isArray(v) ? v : String(v ?? '').trim(); };
const esc = v => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''");
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
const re = /^[a-z]+(-[a-z]+)*_[a-z]+(-[a-z]+)*@cargill[.]com$/;
const testEmails = ['jdsmithwes@protonmail.com'];
const errors = [];
const displayName = String(ag.canonicalName || pick('displayName', 'Data product name')).trim();
const owner = String(pick('owner', 'Product owner')).toLowerCase();
if (!re.test(owner) && !testEmails.includes(owner)) errors.push('Product owner ' + owner + ' is not in firstname_lastname@cargill.com format.');
const allowed = ['Public', 'Internal', 'Confidential', 'Restricted'];
let classification = pick('classification', 'Data classification');
if (!allowed.includes(classification) || ag.classificationChanged) classification = allowed.includes(ag.classification) ? ag.classification : 'Internal';
const domain = pick('domain', 'Domain / subject area') || ag.domain || '';
if (ag.decision === 'DUPLICATE' && ag.sameTeam) errors.push('Your team already has this data product: ' + ag.duplicateOfProductName + '. ' + (ag.reasoning || ''));

// Sources: pull-down rows (label "<Category>: <Display name>") plus free lines.
const cats = Array.from(new Set(SOURCE_CATALOG.map(c => c[2])));
const stripCat = v => { const m = String(v).match(/^([^:]+):\s*(.+)$/); return m && cats.includes(m[1].trim()) ? m[2] : String(v); };
const sources = [];
for (const n of [1, 2, 3]) {
  const v = String(s['source' + n] || '').trim();
  if (!v || /^none/i.test(v)) continue;
  sources.push({ system: stripCat(v), instance: String(s['instance' + n] || '').trim(), cdp: s['cdp' + n] === 'Yes' });
}
for (const line of String(s.otherSources || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)) sources.push(line);
const oe = String(pick('owningEntity', 'Owning entity')); // matched to the owning-entity list by normalizeRegistration
const layers = pick('dataLayers', 'Data layers');
const norm = normalizeRegistration({
  teamName: team.TEAM_NAME, areaCode: team.AREA_CODE, displayName,
  owningEntity: oe, owningEntities: (() => { try { const v = team.OWNING_ENTITIES; return typeof v === 'string' ? JSON.parse(v) : (v || []); } catch (e) { return []; } })(), dataLayers: Array.isArray(layers) ? layers : parseList(layers), servingPurpose: pick('servingPurpose', 'Serving purpose (only with a serving layer)'), sources,
  existingBases: all.map(p => tok(p.TEAM_NAME) + '_' + tok(String(p.PRODUCT_NAME).split('__')[1] || '')),
});
errors.push(...norm.errors);
const short = norm.product.toUpperCase();
const productName = team.TEAM_NAME + '__' + short;
if (!norm.product) errors.push('Data product name must contain letters or numbers.');
else if (all.some(p => p.PRODUCT_NAME === productName) && !errors.some(e => /already exists/.test(e))) errors.push('A data product named ' + productName + ' already exists.');
const needsApproval = ['Confidential', 'Restricted'].includes(classification);
const approvalStatus = needsApproval ? 'PENDING_APPROVAL' : 'AUTO_APPROVED';
const productId = uuid();
const requestId = uuid();
const T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const names = norm.errors.length ? null : resolveNames({ team: norm.team, owningEntity: norm.owningEntity, product: norm.product, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose, sources: norm.sources });
const plannedDatabase = names ? names.environments.SBX.database : '';
const agent = { decision: ag.decision, duplicateOf: ag.duplicateOfProductName || null, sameTeam: !!ag.sameTeam, confidence: ag.confidence, reasoning: ag.reasoning, suggestedClassification: ag.classification, classificationChanged: !!ag.classificationChanged, suggestedDomain: ag.domain, nameEntered: pick('displayName', 'Data product name'), nameUsed: displayName };
const sourceText = norm.sources.map(x => x.displayName + (x.instance ? ' / ' + x.instance : '') + (x.cdp ? ' (CDP)' : '')).join('\n');
const rec = { approvalStatus, productId, teamId: team.TEAM_ID, productName, displayName, description: pick('description', 'Description'), purpose: pick('purpose', 'Business purpose'), owner, classification, domain, sources: sourceText, outputs: pick('outputs', 'Output ports'), sla: pick('sla', 'Refresh frequency / SLA'), consumers: pick('consumers', 'Consumers (optional)') };
const stmts = [];
stmts.push('INSERT INTO ' + T + "DATA_PRODUCT (PRODUCT_ID, TEAM_ID, PRODUCT_NAME, SHORT_NAME, DISPLAY_NAME, DESCRIPTION, BUSINESS_PURPOSE, PRODUCT_OWNER, CLASSIFICATION, DOMAIN, SOURCE_SYSTEMS, OUTPUT_PORTS, REFRESH_SLA, CONSUMERS, STATUS, APPROVAL_STATUS, SOURCE, OWNING_ENTITY, OWNING_ENTITY_LEVEL, DATA_LAYERS, SERVING_PURPOSE, SOURCES_UNKNOWN) SELECT '"
  + [rec.productId, rec.teamId, rec.productName, short, rec.displayName, rec.description, rec.purpose, rec.owner, rec.classification, rec.domain, rec.sources, rec.outputs, rec.sla, rec.consumers].map(esc).join("', '")
  + "', '" + (needsApproval ? 'PENDING_APPROVAL' : 'REGISTERED') + "', '" + approvalStatus + "', 'FORM', '" + esc(norm.owningEntity) + "', '" + esc(norm.owningEntityLevel) + "', PARSE_JSON('" + esc(JSON.stringify(norm.dataLayers)) + "')::ARRAY, "
  + (norm.servingPurpose ? "'" + esc(norm.servingPurpose) + "'" : 'NULL') + ', ' + (norm.sourcesUnknown ? 'TRUE' : 'FALSE'));
for (const x of norm.sources) {
  stmts.push('MERGE INTO ' + T + "SOURCE_REGISTRY r USING (SELECT '" + esc(x.system) + "' AS N, '" + esc(x.instance) + "' AS I) s ON r.SRC_SYS_NAME = s.N AND r.SRC_SYS_INSTANCE = s.I"
    + " WHEN NOT MATCHED THEN INSERT (SRC_SYS_NAME, SRC_SYS_INSTANCE, IS_CDP, SOURCE_KIND, DISPLAY_NAME, STATUS, PROPOSED_BY, PROPOSED_FOR_PRODUCT) VALUES (s.N, s.I, "
    + (x.cdp ? 'TRUE' : 'FALSE') + ", '" + x.kind + "', '" + esc(x.displayName + (x.instance ? ' ' + x.instance : '')) + "', 'PROPOSED', '" + esc(owner) + "', '" + productId + "')");
}
if (norm.sources.length) {
  const match = norm.sources.map(x => "(SRC_SYS_NAME = '" + esc(x.system) + "' AND SRC_SYS_INSTANCE = '" + esc(x.instance) + "')").join(' OR ');
  stmts.push('UPDATE ' + T + 'DATA_PRODUCT SET SOURCE_IDS = (SELECT ARRAY_AGG(SOURCE_ID) FROM ' + T + 'SOURCE_REGISTRY WHERE ' + match + ") WHERE PRODUCT_ID = '" + productId + "'");
}
const payload = Object.assign({}, rec, { agent, owningEntity: norm.owningEntity, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose, sourceList: norm.sources.map(x => ({ system: x.system, instance: x.instance, cdp: x.cdp, catalog: x.catalog })), plannedDatabase, warnings: norm.warnings });
const sqlRequest = 'INSERT INTO ' + T + "TEAM_REQUEST (REQUEST_ID, TEAM_ID, REQUEST_TYPE, STATUS, PAYLOAD, SOURCE) SELECT '" + requestId + "', '" + esc(team.TEAM_ID) + "', 'PRODUCT_NEW', 'COMPLETED', PARSE_JSON('" + esc(JSON.stringify(payload)) + "'), 'FORM'";
const sqlAudit = 'INSERT INTO ' + T + "AUDIT_EVENT (TEAM_ID, REQUEST_ID, EVENT_TYPE, ACTOR, DETAILS, SOURCE) SELECT '" + esc(team.TEAM_ID) + "', '" + requestId + "', 'PRODUCT_REGISTERED', '" + esc(owner) + "', PARSE_JSON('" + esc(JSON.stringify({ productId, productName, classification, agent, plannedDatabase })) + "'), 'FORM'";
const note = (ag.decision === 'DUPLICATE' && !ag.sameTeam ? ' Note: the agent found a similar product in another team (' + ag.duplicateOfProductName + ').' : '') + (norm.warnings.length ? ' ' + norm.warnings.join(' ') : '');
// Insert DATA_PRODUCT runs one statement per item through "Product Statements".
return [{ json: { productId, needsApproval, approvalStatus, valid: errors.length === 0, errorText: errors.join(' | '), productName, displayName, classification, domain, requestId, note, plannedDatabase, agentReasoning: ag.reasoning || '', statements: stmts, sqlRequest, sqlAudit } }];
