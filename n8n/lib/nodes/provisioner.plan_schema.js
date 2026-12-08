// Minerva – Product Provisioner › Plan Schema
// Generates every object name (DEC-24) and the DDL for the empty SND product
// database (DEC-25). Naming logic below is pasted from n8n/lib/naming.js.
/*@naming*/

const p = $input.first().json;
const ok = ['AUTO_APPROVED', 'APPROVED'];
if (!ok.includes(p.APPROVAL_STATUS)) throw new Error('Product ' + p.PRODUCT_NAME + ' is ' + p.APPROVAL_STATUS + '; it needs approval before it is registered.');
const parseJ = v => { if (v == null || v === '') return null; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return null; } };
const others = (parseJ(p.OTHER_BASES) || []).map(a => tok(a[0]) + '_' + tok(a[1]));
const norm = normalizeRegistration({
  teamName: p.TEAM_NAME, areaCode: p.AREA_CODE, displayName: p.SHORT_NAME, keepName: true,
  owningEntity: p.OWNING_ENTITY, owningEntityLevel: p.OWNING_ENTITY_LEVEL, dataLayers: parseJ(p.DATA_LAYERS) || [], servingPurpose: p.SERVING_PURPOSE,
  sources: parseJ(p.SOURCES_JSON) || [], existingBases: others, sourcesTrusted: true,
});
if (norm.errors.length) throw new Error('Cannot name ' + p.PRODUCT_NAME + ': ' + norm.errors.join(' '));
const names = resolveNames({
  team: norm.team, owningEntity: norm.owningEntity, product: norm.product, subgroup: tok(p.SUBGROUP),
  dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose, sources: norm.sources,
});
const ddl = buildEnvDdl(names, 'SBX', { displayName: p.DISPLAY_NAME || p.PRODUCT_NAME, classification: p.CLASSIFICATION });
const startedAt = new Date().toISOString();
return ddl.map((d, i) => ({ json: Object.assign({ step: i + 1, kind: d.kind, sql: d.sql }, i === 0 ? { names, norm, startedAt } : {}) }));
