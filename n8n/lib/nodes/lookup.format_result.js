// Minerva Tool – Lookup Teams and Products › Format Result
// Each team carries its owning-entity choices (DEC-28): its own subgroup first,
// then every entity above it on V_OWNING_ENTITY, up to its enterprise.
/*@naming*/

const parse = v => { if (!v) return []; try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return []; } };
const areas = { FOOD: 'Food', SPEC: 'Specialized', AGT: 'Ag&Trade', CORP: 'Corporate Functions' };
const rows = $input.all().map(i => i.json).filter(r => r.TEAM_NAME);
const entities = parse((rows[0] || {}).OWNING_ENTITIES);
const teams = rows.map(r => ({
  teamName: r.TEAM_NAME, area: areas[r.AREA_CODE] || r.AREA_CODE, subgroup: r.SUBGROUP, purpose: r.PURPOSE,
  environment: r.ENV_STAGE, stageStatus: r.STAGE_STATUS, members: parse(r.MEMBERS_JSON), dataProducts: parse(r.PRODUCTS_JSON),
  owningEntityChoices: owningEntityChoices(r.TEAM_NAME, r.AREA_CODE, entities).map(c => ({ code: c.code, name: c.name, level: c.level })),
}));
return [{ json: { teamCount: teams.length, teams, approvalsForm: 'https://jdsmithsandboxhdsi.app.n8n.cloud/form/minerva-approvals' } }];
