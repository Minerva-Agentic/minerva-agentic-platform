// Minerva – Web API › Format Lists
// Everything the public intake site needs for its pull-downs. The site has no
// sign-in, so this returns names only: no emails, purposes or descriptions.
/*@naming*/

const parse = v => { if (!v) return []; try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return []; } };
const r = $input.first().json || {};
const entities = parse(r.OWNING_ENTITIES);
const products = parse(r.PRODUCTS);
const teams = parse(r.TEAMS).map(t => ({
  teamName: t.teamName, areaCode: t.areaCode, subgroup: t.subgroup, targetPlatform: String(t.targetPlatform || 'SNOWFLAKE').toUpperCase(),
  owningEntityChoices: owningEntityChoices(t.teamName, t.areaCode, entities).map(c => ({ code: c.code, name: c.name, level: c.level })),
  products: products.filter(p => p.teamName === t.teamName).map(p => ({ displayName: p.displayName, classification: p.classification })),
}));
return [{ json: {
  areas: Object.keys(AREA_NAMES).map(k => ({ code: k.toUpperCase(), name: AREA_NAMES[k] })),
  teams,
  // Primary warehouses (DEC-32, DEC-37). available: requests accepted; preview: names can be shown (/api/preview);
  // sandboxReady: approved requests are built right away, otherwise they wait in the queue until the sandbox is live (DEC-40).
  platforms: parse(r.PLATFORMS).map(p => ({ code: p.code, name: p.name, available: p.available === true, preview: p.code === 'SNOWFLAKE' || !!p.previewWorkflowId,
    sandboxReady: p.code === 'SNOWFLAKE' || p.sandboxStatus === 'READY' })),
  sources: SOURCE_CATALOG.map(c => ({ code: c[0], name: c[1], category: c[2], kind: c[3] })),
  layers: ['curated', 'serving', 'internal'],
  classifications: ['Public', 'Internal', 'Confidential', 'Restricted'],
  // owning_entity + product tokens already in use, for the live duplicate check
  dbBases: products.map(p => tok(p.owningEntity) + '_' + tok(p.shortName)),
  productNames: products.map(p => p.productName),
  entities: entities.map(e => ({ code: e.code, name: e.name, level: e.level, parent: e.parent })),
} }];
