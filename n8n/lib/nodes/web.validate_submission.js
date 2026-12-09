// Minerva – Web API › Validate Submission
// Public intake site (DEC-30). Checks a team or data product request with the
// same rules as the Orchestrator tools (naming.js, email format, role limits),
// computes the naming preview, and prepares the record that waits for a human
// reviewer. Nothing is provisioned here.
/*@naming*/

const req = $('Submit').first().json;
const body = req.body || {};
const headers = req.headers || {};
const c = $input.first().json || {};
const parse = v => { if (!v) return []; try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return []; } };
const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => { const r = Math.random() * 16 | 0; return (ch === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
const hex = n => { let s = ''; for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 16).toString(16); return s; };
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 500);

const cfg = (parse(c.CONFIG) || {});
const testEmails = String(cfg.TEST_EMAIL_ALLOWLIST || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
const emailRe = /^[a-z]+(-[a-z]+)*_[a-z]+(-[a-z]+)*@cargill[.]com$/;
const okEmail = e => emailRe.test(e) || testEmails.includes(e);
const teams = parse(c.TEAMS) || [];
const products = parse(c.PRODUCTS) || [];
const entities = parse(c.OWNING_ENTITIES) || [];
// Primary warehouses (DEC-37): a request is accepted only for a warehouse that is open (IS_AVAILABLE).
const platforms = parse(c.PLATFORMS) || [];
const platOf = code => platforms.find(p => p.code === code);
const platOpen = code => code === 'SNOWFLAKE' ? !(platOf(code) && platOf(code).available === false) : !!(platOf(code) && platOf(code).available === true);
const platName = code => (platOf(code) || {}).name || code;
const areaMap = { FOOD: 'Food', SPEC: 'Specialized', AGT: 'Ag&Trade', CORP: 'Corporate Functions' };
const errors = [];

// Bot trap: a hidden field real people never fill in.
if (str(body.website)) return [{ json: { valid: false, spam: true, httpStatus: 400, errors: ['Submission rejected.'] } }];

const kind = str(body.kind, 10).toUpperCase();
const submitter = str(body.submitterEmail, 200).toLowerCase();
const submitterName = str(body.submitterName, 120);
if (!okEmail(submitter)) errors.push('Your email must be firstname_lastname@cargill.com.');

let payload = {}, title = '', teamName = '', naming = null, summary = {}, aiPrompt = '', targetPlatform = 'SNOWFLAKE';

if (kind === 'TEAM') {
  const areaCode = str(body.areaCode, 10).toUpperCase();
  if (!areaMap[areaCode]) errors.push('Pick a corporate area.');
  const subgroup = str(body.subgroup, 80);
  const subgroupNorm = subgroup.toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!subgroupNorm) errors.push('Subgroup is required.');
  teamName = areaMap[areaCode] && subgroupNorm ? areaCode + '_' + subgroupNorm : '';
  const mode = str(body.memberMode, 10).toLowerCase() === 'append' ? 'append' : 'new';
  const existing = teams.find(t => t.teamName === teamName);
  if (teamName && mode === 'new' && existing) errors.push('Team ' + teamName + ' already exists. Choose "Add people to an existing team" instead.');
  if (teamName && mode === 'append' && !existing) errors.push('Team ' + teamName + ' does not exist yet. Choose "New team".');
  // Primary warehouse (DEC-32, DEC-37): chosen once for a new team; an existing team keeps its own.
  const plat = mode === 'append' ? String((existing && existing.targetPlatform) || 'SNOWFLAKE').toUpperCase() : (str(body.targetPlatform, 20).toUpperCase() || 'SNOWFLAKE');
  if (!platOf(plat) && plat !== 'SNOWFLAKE') errors.push('Pick a primary warehouse.');
  else if (!platOpen(plat)) errors.push('Primary warehouse ' + platName(plat) + ' is not open for requests yet. You can preview its names; choose an open warehouse to send the request.');
  targetPlatform = plat;
  const purpose = str(body.purpose, 1000);
  if (mode === 'new' && !purpose) errors.push('Purpose is required for a new team.');
  const list = v => Array.from(new Set((Array.isArray(v) ? v : String(v || '').split(/[,;\s\n]+/)).map(x => String(x).trim().toLowerCase()).filter(Boolean)));
  const singles = { dataLeader: 'Data Leader', dataOwner: 'Data Owner', architect: 'Architect' };
  const multis = { dataEngineers: 'Data Engineers', dataConsumers: 'Data Consumers', dataAnalysts: 'Data Analysts' };
  const members = {};
  for (const k of Object.keys(singles)) {
    const v = str(body[k], 200).toLowerCase();
    if (!v) { if (mode === 'new') errors.push(singles[k] + ' is required.'); }
    else if (!okEmail(v)) errors.push(singles[k] + ': ' + v + ' is not firstname_lastname@cargill.com.');
    members[k] = v;
  }
  for (const k of Object.keys(multis)) {
    const l = list(body[k]);
    const bad = l.filter(e => !okEmail(e));
    if (bad.length) errors.push(multis[k] + ': ' + bad.join(', ') + ' not firstname_lastname@cargill.com.');
    if (l.length > 15) errors.push(multis[k] + ': at most 15 people.');
    members[k] = l.join(', ');
  }
  const memberCount = Object.values(members).join(',').split(',').map(x => x.trim()).filter(Boolean).length;
  if (mode === 'append' && !memberCount) errors.push('Add at least one person.');
  payload = Object.assign({ area: areaMap[areaCode] || '', subgroup, purpose, memberMode: mode === 'append' ? 'append' : 'replace', targetPlatform: plat }, members);
  title = (mode === 'new' ? 'New team ' : 'Add people to team ') + teamName;
  if (teamName && plat !== 'SNOWFLAKE') naming = { teamName, platform: plat };
  else if (teamName) {
    const tn = resolveTeamNames(teamName, 'SBX');
    naming = { teamName, warehouse: tn.warehouse.name, roles: { dataConsumer: tn.roles.dataConsumer, dataEngineer: tn.roles.dataEngineer } };
  }
  summary = { mode, teamName, memberCount, areaCode };
  aiPrompt = 'Request kind: TEAM\nRequest mode: ' + (mode === 'new' ? 'NEW' : 'UPDATE') + '\nCurrent team (UPDATE mode only): ' + (mode === 'append' ? teamName : 'n/a')
    + '\nCorporate area: ' + (areaMap[areaCode] || areaCode) + '\nRequested subgroup (free text): ' + subgroup + '\nTeam purpose: ' + purpose
    + '\nExisting teams in this area (JSON array of TEAM_NAME, SUBGROUP, PURPOSE): ' + JSON.stringify(teams.filter(t => t.areaCode === areaCode).map(t => ({ TEAM_NAME: t.teamName, SUBGROUP: t.subgroup, PURPOSE: t.purpose })));
} else if (kind === 'PRODUCT') {
  teamName = str(body.teamName, 100).toUpperCase();
  const team = teams.find(t => t.teamName === teamName);
  const plat = team ? String(team.targetPlatform || 'SNOWFLAKE').toUpperCase() : 'SNOWFLAKE';
  if (team && !platOpen(plat)) errors.push('Team ' + teamName + ' builds on ' + platName(plat) + ', which is not open for data product requests yet.');
  targetPlatform = plat;
  if (!team) errors.push('Pick a team.');
  const displayName = str(body.displayName, 120);
  const description = str(body.description, 2000);
  const businessPurpose = str(body.businessPurpose, 2000);
  const productOwner = str(body.productOwner, 200).toLowerCase();
  const allowed = ['Public', 'Internal', 'Confidential', 'Restricted'];
  const classification = allowed.find(a => a.toLowerCase() === str(body.classification, 20).toLowerCase()) || '';
  if (!displayName) errors.push('Data product name is required.');
  if (!description) errors.push('Description is required.');
  if (!okEmail(productOwner)) errors.push('Product owner must be firstname_lastname@cargill.com.');
  if (!classification) errors.push('Pick a classification.');
  const domain = str(body.domain, 80);
  const sources = (Array.isArray(body.sources) ? body.sources : []).slice(0, 12)
    .map(s => ({ system: str(s && s.system, 80), instance: str(s && s.instance, 80), cdp: !!(s && s.cdp) })).filter(s => s.system);
  const norm = team ? normalizeRegistration({
    teamName, areaCode: team.areaCode, displayName, owningEntity: str(body.owningEntity, 120), owningEntities: entities,
    dataLayers: Array.isArray(body.dataLayers) ? body.dataLayers : String(body.dataLayers || ''), servingPurpose: str(body.servingPurpose, 60), sources,
    existingBases: products.map(p => tok(p.owningEntity) + '_' + tok(p.shortName)),
  }) : null;
  if (norm) errors.push(...norm.errors);
  const productName = teamName + '__' + (norm ? norm.product.toUpperCase() : '');
  if (norm && products.some(p => p.productName === productName) && !errors.some(e => /already exists/.test(e))) errors.push('A data product named ' + productName + ' already exists.');
  if (norm && !errors.length && plat !== 'SNOWFLAKE') naming = { productName, platform: plat, owningEntity: norm.owningEntity, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose, sources: norm.sources.map(s => ({ system: s.system, instance: s.instance, cdp: !!s.cdp })), warnings: norm.warnings };
  else if (norm && !errors.length) {
    const names = resolveNames({ team: norm.team, owningEntity: norm.owningEntity, product: norm.product, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose, sources: norm.sources });
    const e = names.environments;
    naming = {
      productName, database: e.SBX.database, schemas: e.SBX.schemas.map(x => x.name), warehouse: e.SBX.warehouse.name,
      later: { DEV: e.DEV.database, UAT: e.UAT.database, PROD: e.PROD.database },
      owningEntity: norm.owningEntity, owningEntityLevel: norm.owningEntityLevel, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose,
      sources: norm.sources.map(s => ({ system: s.system, instance: s.instance, cdp: !!s.cdp, displayName: s.displayName, inCatalog: !!s.catalog })),
      warnings: norm.warnings,
    };
  }
  payload = {
    teamName, displayName, description, businessPurpose, productOwner, classification, domain,
    sourceSystems: sources.map(s => s.system + (s.instance ? ' / ' + s.instance : '')).join('; '),
    outputPorts: str(body.outputPorts, 500), refreshSla: str(body.refreshSla, 120), consumers: str(body.consumers, 500),
    owningEntity: norm ? norm.owningEntity : '', dataLayers: norm ? norm.dataLayers.join(',') : 'curated', servingPurpose: norm ? norm.servingPurpose : '',
    sources: JSON.stringify(sources), targetPlatform: plat,
  };
  title = 'New data product ' + (norm ? productName : displayName);
  summary = { teamName, productName: norm ? productName : '', classification, sourceCount: sources.length };
  aiPrompt = 'Request kind: PRODUCT\nOwning team: ' + teamName + ' (subgroup: ' + (team ? team.subgroup : '') + '; team purpose: ' + (team ? team.purpose : '') + ')'
    + '\nRequested data product name: ' + displayName + '\nDescription: ' + description + '\nBusiness purpose: ' + (businessPurpose || 'not given')
    + '\nRequested classification: ' + classification + '\nRequested domain: ' + (domain || 'not given') + '\nSource systems: ' + (payload.sourceSystems || 'not given')
    + '\nExisting data products across ALL teams (JSON): ' + JSON.stringify(products.map(p => ({ PRODUCT_NAME: p.productName, DISPLAY_NAME: p.displayName, DESCRIPTION: p.description, TEAM_NAME: p.teamName })));
} else {
  errors.push('kind must be TEAM or PRODUCT.');
}

if (errors.length) return [{ json: { valid: false, httpStatus: 400, errors, kind, naming } }];

const token = hex(48);
const base = String(cfg.WEB_BASE_URL || '').replace(/\/+$/, '');
return [{ json: {
  valid: true, httpStatus: 200, submissionId: uuid(), token, kind, status: 'PENDING_REVIEW',
  submitter, submitterName, teamName, title, payload, naming, summary, aiPrompt, targetPlatform,
  reviewers: String(cfg.WEB_REVIEWERS || '').trim(), reviewLink: base + '/review.html?token=' + token,
  clientIp: str(headers['cloudfront-viewer-address'] || headers['x-forwarded-for'], 64), userAgent: str(headers['user-agent'], 300),
} }];
