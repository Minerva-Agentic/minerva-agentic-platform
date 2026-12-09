// Minerva naming on AWS (branch platform/aws, DEC-34; docs/aws/naming-aws.md).
// Renders every AWS object name for a registered team/product, following the Minerva
// "New Naming Convention (Multi Account)": lakehouse and compute accounts per PLAT_ENV,
// DATA_ENV in names and prefixes, UAT (qa) hosted on the dev platform.
// Pure; no I/O. Works in Node (require) and in the browser after naming.js (globals).
// Endings the PDF cuts off are our assumptions and are marked (assumed) in naming-aws.md.

/* global tok, MINERVA_ENVS */
const _base = (typeof module !== 'undefined' && module.exports) ? require('./naming.js') : { tok, MINERVA_ENVS };

// Stage -> DATA_ENV (what stage the data is in) and PLAT_ENV (which accounts host it).
const AWS_STAGES = {
  SBX: { dataEnv: 'snd', platEnv: 'snd' },
  DEV: { dataEnv: 'dev', platEnv: 'dev' },
  UAT: { dataEnv: 'qa', platEnv: 'dev' },
  PROD: { dataEnv: 'prd', platEnv: 'prd' },
};

// AWS_ACCT_ABBR -> account ID (Minerva AWS Organization o-ywop7sdo7u). IDs are not secrets.
const AWS_ACCOUNTS = {
  'snd-lh1': '203967157252', 'snd-cmp1': '328450220029',
  'dev-lh1': '406647706920', 'dev-cmp1': '767950760209',
  'prd-lh1': '103218011436', 'prd-cmp1': '971402661764',
  shr: '284615794278',
};

const AWS_LIMITS = { bucket: 63, glue: 255, role: 64, workgroup: 128 };
const LAYER_ORDER = ['curated', 'serving', 'internal'];

const us = parts => parts.filter(Boolean).join('_');            // Glue, IAM, Athena: lowercase_underscore
const hy = parts => parts.filter(Boolean).join('-').replace(/_/g, '-'); // S3: lowercase-hyphen
const slash = parts => parts.filter(Boolean).join('/') + '/';

// Account abbreviation for a platform environment and kind (lakehouse | compute).
function acctAbbr(platEnv, kind) {
  return platEnv + '-' + (kind === 'lakehouse' ? 'lh1' : 'cmp1');
}

// [AWS_ACCT_ABBR]-[OWNING_ENTITY]-[dp|src|scripts|engasset]-[ACCOUNT_ID]
function bucketName(abbr, owningEntity, purpose, accounts) {
  const id = (accounts || AWS_ACCOUNTS)[abbr];
  if (!id) throw new Error('No account ID for ' + abbr);
  return hy([abbr, owningEntity, purpose, id]);
}

// Team-level AWS names for one stage: the Athena workgroup and persona groups.
function resolveAwsTeamNames(team, owningEntity, stage) {
  const st = AWS_STAGES[stage];
  if (!st) throw new Error('Unknown environment stage: ' + stage);
  const t = _base.tok(team), oe = _base.tok(owningEntity || team);
  return {
    team: t, stage, dataEnv: st.dataEnv, platEnv: st.platEnv,
    // Athena workgroup (collapsed in the PDF): [OWNING_ENTITY]_[DATA_ENV]_wg (assumed)
    workgroup: us([oe, st.dataEnv, 'wg']),
    // Okta / Identity Center groups keep the Snowflake persona names, so people see one name everywhere.
    groups: {
      dataEngineer: us([t, st.dataEnv, 'dataengineer']).toUpperCase(),
      dataConsumer: us([t, st.dataEnv, 'dataconsumer']).toUpperCase(),
    },
  };
}

// Every AWS object for every stage. n has the same shape as resolveNames() in naming.js:
// { team, owningEntity, product, dataLayers, servingPurpose, sources: [{system, instance, cdp}] }
function resolveAwsNames(n, accounts) {
  const acc = accounts || AWS_ACCOUNTS;
  const oe = _base.tok(n.owningEntity || n.team), product = _base.tok(n.product);
  const layers = LAYER_ORDER.filter(l => (n.dataLayers || ['curated']).includes(l));
  const purpose = _base.tok(n.servingPurpose);
  const environments = {};

  for (const stage of Object.keys(AWS_STAGES)) {
    const { dataEnv, platEnv } = AWS_STAGES[stage];
    const lhAbbr = acctAbbr(platEnv, 'lakehouse'), cmpAbbr = acctAbbr(platEnv, 'compute');

    // Lakehouse: one raw + raw_serving database per source system.
    const lhDatabases = [];
    for (const s of n.sources || []) {
      const label = us([s.system, s.instance]);
      lhDatabases.push({
        name: us(['lh', s.cdp ? 'cdp' : '', s.system, s.instance, dataEnv]),
        layer: 'raw', source: label, cdp: !!s.cdp,
        s3Prefix: slash(['raw', s.cdp ? 'cdp' : 'current', dataEnv, label]),
      });
      lhDatabases.push({
        name: us(['lh', s.system, s.instance, dataEnv, 'raw_serving']),
        layer: 'raw_serving', source: label, cdp: !!s.cdp,
        s3Prefix: slash(['raw_serving', dataEnv, 'src', label]),
      });
    }

    // Compute: one database per data layer; lakehouse databases arrive as resource links.
    const cmpDatabases = layers.map(l => ({
      name: us([oe, product, dataEnv, l, l === 'serving' ? purpose : '']),
      layer: l,
      s3Prefix: slash([l, dataEnv, oe, product, l === 'serving' ? purpose : '']),
    }));

    const team = resolveAwsTeamNames(n.team, oe, stage);
    environments[stage] = {
      dataEnv, platEnv,
      lakehouse: {
        acctAbbr: lhAbbr, accountId: acc[lhAbbr],
        buckets: {
          src: bucketName(lhAbbr, oe, 'src', acc),
          scripts: bucketName(lhAbbr, oe, 'scripts', acc),
          engasset: bucketName(lhAbbr, oe, 'engasset', acc),
        },
        databases: lhDatabases,
        // [OWNING_ENTITY]_[PLAT_ENV]_[ROLE_NAME]
        roles: { procIngestionEngineer: us([oe, platEnv, 'procingestionengineer']) },
      },
      compute: {
        acctAbbr: cmpAbbr, accountId: acc[cmpAbbr],
        buckets: {
          dp: bucketName(cmpAbbr, oe, 'dp', acc),
          scripts: bucketName(cmpAbbr, oe, 'scripts', acc),
          engasset: bucketName(cmpAbbr, oe, 'engasset', acc),
        },
        databases: cmpDatabases,
        resourceLinks: lhDatabases.map(d => ({ name: d.name, target: { accountId: acc[lhAbbr], database: d.name } })),
        roles: { procDataEngineer: us([oe, platEnv, 'procdataengineer']) },
        workgroup: team.workgroup,
      },
      groups: team.groups,
    };
  }

  const out = {
    version: 1, platform: 'AWS', convention: 'DEC-34 (Minerva New Naming Convention, multi-account)',
    team: _base.tok(n.team), owningEntity: oe, product, dataLayers: layers, servingPurpose: purpose,
    environments,
  };
  out.errors = validateAwsNames(out);
  return out;
}

// Length and character checks against AWS limits. Returns a list of messages (empty = valid).
function validateAwsNames(names) {
  const errors = [];
  const check = (kind, name, re, max) => {
    if (!re.test(name)) errors.push(kind + ' name has invalid characters: ' + name);
    if (name.length > max) errors.push(kind + ' name is ' + name.length + ' characters; the AWS limit is ' + max + ': ' + name);
  };
  const seen = new Set();
  for (const [stage, e] of Object.entries(names.environments)) {
    for (const side of [e.lakehouse, e.compute]) {
      for (const b of Object.values(side.buckets)) {
        if (seen.has(b)) continue; seen.add(b);
        check('S3 bucket', b, /^[a-z0-9][a-z0-9-]*[a-z0-9]$/, AWS_LIMITS.bucket);
      }
      for (const d of side.databases) check('Glue database (' + stage + ')', d.name, /^[a-z0-9_]+$/, AWS_LIMITS.glue);
      for (const r of Object.values(side.roles)) check('IAM role', r, /^[a-z0-9_+=,.@-]+$/, AWS_LIMITS.role);
    }
    check('Athena workgroup', e.compute.workgroup, /^[a-z0-9_.-]+$/, AWS_LIMITS.workgroup);
  }
  return Array.from(new Set(errors));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AWS_STAGES, AWS_ACCOUNTS, AWS_LIMITS, acctAbbr, bucketName, resolveAwsTeamNames, resolveAwsNames, validateAwsNames };
}
