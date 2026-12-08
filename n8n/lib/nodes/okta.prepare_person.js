// Minerva – Okta Provisioner › Prepare Person
// No admin step anywhere: the person is created, activated and added to the Minerva
// group (which assigns the Snowflake SAML app). Okta emails the activation link to the
// person only when trial mode is off (MINERVA_CONFIG.TRIAL_MODE = 'false'; anything
// else means trial, fails closed) or the address is on OKTA_EMAIL_ALLOWLIST.
const cfg = $('Load Okta Config').first().json;
const allow = String(cfg.ALLOWLIST || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const live = String(cfg.TRIAL_MODE == null ? '' : cfg.TRIAL_MODE).trim().toLowerCase() === 'false';
const cap = w => w ? w.charAt(0).toUpperCase() + w.slice(1) : w;
return $('Called With Email').all().map(i => {
  const email = String(i.json.email || '').trim().toLowerCase();
  const local = email.split('@')[0];
  const parts = local.split('_');
  const firstName = parts[0].split('-').map(cap).join('-') || 'Minerva';
  const lastName = parts.length > 1 ? parts.slice(1).join(' ').split('-').map(cap).join('-') : 'User';
  return { json: { email, firstName, lastName, teamName: i.json.teamName || '', groupId: cfg.GROUP_ID, sendEmail: live || allow.includes(email) } };
}).filter(i => i.json.email);
