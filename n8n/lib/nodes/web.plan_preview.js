// Minerva – Web API › Plan Preview
// /api/preview (DEC-37): names for a warehouse whose code is not on main. The request is
// validated here with the same naming.js rules as a submission, then handed to the preview
// workflow the platform registered in REF_TARGET_PLATFORM. Nothing is stored or created.
/*@naming*/

const body = ($('Preview').first().json || {}).body || {};
const c = $input.first().json || {};
const parse = v => { if (!v) return []; try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return []; } };
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 200);
const platforms = parse(c.PLATFORMS) || [], teams = parse(c.TEAMS) || [], products = parse(c.PRODUCTS) || [], entities = parse(c.OWNING_ENTITIES) || [];
const areaMap = { FOOD: 'Food', SPEC: 'Specialized', AGT: 'Ag&Trade', CORP: 'Corporate Functions' };
const out = (ok, x) => [{ json: Object.assign({ ok }, x) }];
const kind = str(body.kind, 10).toUpperCase();
const code = str(body.platform, 20).toUpperCase();
const plat = platforms.find(p => p.code === code);
if (!plat || !/^[A-Za-z0-9]{8,40}$/.test(String(plat.previewWorkflowId || ''))) return out(false, { errors: ['No name preview for this warehouse yet.'] });
let request;
if (kind === 'TEAM') {
  const areaCode = str(body.areaCode, 10).toUpperCase();
  const sub = str(body.subgroup, 80).toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const team = str(body.teamName, 100).toUpperCase() || (areaMap[areaCode] && sub ? areaCode + '_' + sub : '');
  if (!/^[A-Z][A-Z0-9_]{1,80}$/.test(team)) return out(false, { errors: ['Pick an area and a subgroup first.'] });
  request = { kind, team };
} else if (kind === 'PRODUCT') {
  const teamName = str(body.teamName, 100).toUpperCase();
  const team = teams.find(t => t.teamName === teamName);
  if (!team) return out(false, { errors: ['Pick a team first.'] });
  const sources = (Array.isArray(body.sources) ? body.sources : []).slice(0, 12)
    .map(s => ({ system: str(s && s.system, 80), instance: str(s && s.instance, 80), cdp: !!(s && s.cdp) })).filter(s => s.system);
  const norm = normalizeRegistration({ teamName, areaCode: team.areaCode, displayName: str(body.displayName, 120), owningEntity: str(body.owningEntity, 120), owningEntities: entities,
    dataLayers: Array.isArray(body.dataLayers) ? body.dataLayers : String(body.dataLayers || ''), servingPurpose: str(body.servingPurpose, 60), sources,
    existingBases: products.map(p => tok(p.owningEntity) + '_' + tok(p.shortName)) });
  if (norm.errors.length) return out(false, { errors: norm.errors, warnings: norm.warnings });
  request = { kind, team: norm.team, owningEntity: norm.owningEntity, product: norm.product, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose,
    sources: norm.sources.map(s => ({ system: s.system, instance: s.instance, cdp: !!s.cdp })), warnings: norm.warnings };
} else return out(false, { errors: ['kind must be TEAM or PRODUCT.'] });
return out(true, { workflowId: plat.previewWorkflowId, platform: code, request: JSON.stringify(request), warnings: request.warnings || [] });
