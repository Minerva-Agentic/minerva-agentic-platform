// Minerva – Team Setup Form › Build Product Page
// Product registration page. Source systems are pull-downs from the Minerva
// source list (SOURCE_CATALOG in n8n/lib/naming.js) so names and abbreviations
// stay controlled; anything else goes in "Other sources" for a data steward.
/*@naming*/

const team = $('Load Team').first().json;
const owner = String(team.OWNER || team.LEADER || '').split(',')[0];
const parseJ = v => { if (!v) return []; try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return []; } };
// Owning entity pull-down from the owning-entity list (DEC-28): the team, then each entity above it.
const levelLabel = { SUBGROUP: 'Team (subgroup)', FUNCTION: 'Function', ENTERPRISE: 'Enterprise' };
const entityOptions = owningEntityChoices(team.TEAM_NAME, team.AREA_CODE, parseJ(team.OWNING_ENTITIES))
  .map(c => ({ option: (levelLabel[c.level] || c.level) + ': ' + c.code + (c.name && tok(c.name) !== c.code ? ' - ' + c.name : '') }));
const NONE = 'None / not sure yet';
const sourceOptions = [{ option: NONE }].concat(SOURCE_CATALOG.map(c => ({ option: c[2] + ': ' + c[1] })));
const sourceRow = n => [
  { fieldLabel: 'Source system ' + n, fieldName: 'source' + n, fieldType: 'dropdown', requiredField: false, defaultValue: NONE, fieldOptions: { values: sourceOptions } },
  { fieldLabel: 'Instance of source ' + n, fieldName: 'instance' + n, fieldType: 'text', requiredField: false, placeholder: n === 1 ? 'e.g. TC2, Incident Management, EHS site' : '' },
  { fieldLabel: 'Source ' + n + ' arrives through CDP?', fieldName: 'cdp' + n, fieldType: 'dropdown', requiredField: false, defaultValue: 'No', fieldOptions: { values: [{ option: 'No' }, { option: 'Yes' }] } },
];
const fields = [
  { fieldType: 'html', html: '<p>Registering a data product for <strong>' + team.TEAM_NAME + '</strong>. The agent checks for duplicates across all teams and fills in anything you leave blank. An empty sandbox database is created for Public and Internal products.</p>' },
  { fieldLabel: 'Data product name', fieldName: 'displayName', fieldType: 'text', requiredField: true, placeholder: 'e.g. Incident Metrics (no team or environment words)' },
  { fieldLabel: 'Description', fieldName: 'description', fieldType: 'textarea', requiredField: true, placeholder: 'What data does it provide?' },
  { fieldLabel: 'Business purpose', fieldName: 'purpose', fieldType: 'textarea', requiredField: false, placeholder: 'Which decisions or processes does it support?' },
  { fieldLabel: 'Product owner', fieldName: 'owner', fieldType: 'email', requiredField: true, defaultValue: owner, placeholder: 'firstname_lastname@cargill.com' },
  { fieldLabel: 'Data classification', fieldName: 'classification', fieldType: 'dropdown', requiredField: true, defaultValue: 'Let the agent suggest', fieldOptions: { values: [ { option: 'Let the agent suggest' }, { option: 'Public' }, { option: 'Internal' }, { option: 'Confidential' }, { option: 'Restricted' } ] } },
  { fieldLabel: 'Domain / subject area', fieldName: 'domain', fieldType: 'text', requiredField: false, placeholder: 'Leave blank for the agent to suggest' },
  { fieldLabel: 'Owning entity', fieldName: 'owningEntity', fieldType: 'dropdown', requiredField: true, defaultValue: entityOptions[0].option, fieldOptions: { values: entityOptions } },

  { fieldLabel: 'Data layers', fieldName: 'dataLayers', fieldType: 'dropdown', multiselect: true, requiredField: false, fieldOptions: { values: [{ option: 'curated' }, { option: 'serving' }, { option: 'internal' }] } },
  { fieldLabel: 'Serving purpose (only with a serving layer)', fieldName: 'servingPurpose', fieldType: 'text', requiredField: false, placeholder: 'e.g. reporting' },
].concat(sourceRow(1), sourceRow(2), sourceRow(3), [
  { fieldLabel: 'Other sources', fieldName: 'otherSources', fieldType: 'textarea', requiredField: false, placeholder: 'More sources, one per line as system / instance (e.g. SAP S/4HANA / P01). Not in the list? Write other: <name> / <instance>' },
  { fieldLabel: 'Output ports', fieldName: 'outputs', fieldType: 'textarea', requiredField: false, placeholder: 'One per line, e.g. Snowflake views, API' },
  { fieldLabel: 'Refresh frequency / SLA', fieldName: 'sla', fieldType: 'text', requiredField: false, placeholder: 'e.g. Daily by 6am ET' },
  { fieldLabel: 'Consumers (optional)', fieldName: 'consumers', fieldType: 'textarea', requiredField: false, placeholder: 'Teams or people who will use it' },
]);
return [{ json: { productFields: JSON.stringify(fields) } }];
