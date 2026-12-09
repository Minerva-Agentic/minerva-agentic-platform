// Minerva intake site: step-by-step team and data product requests (DEC-30).
// Pull-down data comes from /api/lists; naming previews use naming.js (the same
// code n8n runs); the server re-validates everything and a reviewer approves.
(() => {
  const $ = s => document.querySelector(s);
  const API = '/api';
  const h = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const emailRe = /^[a-z]+(-[a-z]+)*_[a-z]+(-[a-z]+)*@cargill[.]com$/;
  const anyEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  const AREA_LABEL = { FOOD: 'Food', SPEC: 'Specialized', AGT: 'Ag&Trade', CORP: 'Corporate Functions' };

  let lists = null, kind = null, step = 0, data = {};
  const draftKey = () => 'minerva-draft-' + kind;
  const teamByName = n => (lists.teams || []).find(t => t.teamName === n);
  const splitEmails = v => Array.from(new Set(String(v || '').split(/[,;\s\n]+/).map(x => x.trim().toLowerCase()).filter(Boolean)));
  const emailProblems = (label, list) => {
    const errs = [], warns = [];
    for (const e of list) {
      if (!anyEmail.test(e)) errs.push(label + ': "' + e + '" is not an email address.');
      else if (!emailRe.test(e)) warns.push(label + ': ' + e + ' is not in the firstname_lastname@cargill.com form; the reviewer may reject it.');
    }
    return { errs, warns };
  };

  // ---------- field rendering ----------
  function renderField(f) {
    const v = data[f.name];
    const help = f.help ? '<p class="help">' + f.help + '</p>' : '';
    const lbl = '<label class="lbl" for="f_' + f.name + '">' + h(f.label) + (f.required ? '' : ' <span class="muted">(optional)</span>') + '</label>';
    switch (f.type) {
      case 'textarea': return '<div class="field">' + lbl + help + '<textarea id="f_' + f.name + '" name="' + f.name + '" placeholder="' + h(f.placeholder || '') + '">' + h(v) + '</textarea></div>';
      case 'select': return '<div class="field">' + lbl + help + '<select id="f_' + f.name + '" name="' + f.name + '"><option value="">Choose…</option>' + f.options.map(o => '<option value="' + h(o.value) + '"' + (v === o.value ? ' selected' : '') + '>' + h(o.label) + '</option>').join('') + '</select></div>';
      case 'radio': return '<fieldset class="field"><legend class="lbl">' + h(f.label) + '</legend>' + help + '<div class="choices' + (f.options.length <= 3 && f.options.every(o => !o.help && o.label.length <= 5) ? ' row' : '') + '">' + f.options.map(o => '<label' + (o.disabled ? ' class="disabled"' : '') + '><input type="radio" name="' + f.name + '" value="' + h(o.value) + '"' + (v === o.value ? ' checked' : '') + (o.disabled ? ' disabled' : '') + '><span>' + h(o.label) + (o.help ? ' <span class="muted">— ' + h(o.help) + '</span>' : '') + '</span></label>').join('') + '</div></fieldset>';
      case 'checkboxes': return '<fieldset class="field"><legend class="lbl">' + h(f.label) + '</legend>' + help + '<div class="choices">' + f.options.map(o => '<label><input type="checkbox" name="' + f.name + '" value="' + h(o.value) + '"' + ((v || []).includes(o.value) ? ' checked' : '') + '><span>' + h(o.label) + (o.help ? ' <span class="muted">— ' + h(o.help) + '</span>' : '') + '</span></label>').join('') + '</div></fieldset>';
      case 'sources': return renderSources();
      default: return '<div class="field">' + lbl + help + '<input type="' + (f.type === 'email' ? 'email' : 'text') + '" id="f_' + f.name + '" name="' + f.name + '" value="' + h(v) + '" placeholder="' + h(f.placeholder || '') + '"></div>';
    }
  }
  function renderSources() {
    const rows = (data.sources && data.sources.length ? data.sources : [{ system: '', instance: '', cdp: false }]);
    const cats = Array.from(new Set(lists.sources.map(s => s.category)));
    const row = (s, i) => {
      const isOther = /^other:/i.test(s.system);
      const cat = s.system && !isOther ? (lists.sources.find(x => x.code === s.system) || {}).category || '' : (isOther ? '__other' : (s.category || ''));
      const sys = cat === '__other' ? [] : lists.sources.filter(x => x.category === cat);
      return '<div class="srcrow" data-i="' + i + '">'
        + '<div class="inline"><select name="src_cat_' + i + '"><option value="">Category…</option>' + cats.map(c => '<option value="' + h(c) + '"' + (cat === c ? ' selected' : '') + '>' + h(c) + '</option>').join('') + '<option value="__other"' + (cat === '__other' ? ' selected' : '') + '>Not in the list</option></select>'
        + (cat === '__other' ? '<input type="text" name="src_other_' + i + '" placeholder="Name of the system" value="' + h(s.system.replace(/^other:\s*/i, '')) + '">'
          : '<select name="src_sys_' + i + '"' + (cat ? '' : ' disabled') + '><option value="">Platform…</option>' + sys.map(x => '<option value="' + h(x.code) + '"' + (s.system === x.code ? ' selected' : '') + '>' + h(x.name) + '</option>').join('') + '</select>')
        + '</div><div class="inline"><input type="text" name="src_inst_' + i + '" placeholder="Instance (e.g. TC2, Incident Management, site name)" value="' + h(s.instance) + '">'
        + '<label class="chk"><input type="checkbox" name="src_cdp_' + i + '"' + (s.cdp ? ' checked' : '') + '> Arrives through the Customer Data Platform (CDP)</label></div>'
        + (rows.length > 1 ? '<button type="button" class="small secondary" data-remove="' + i + '">Remove</button>' : '') + '</div>';
    };
    return '<fieldset class="field"><legend class="lbl">Source systems</legend><p class="help">Where the data comes from. Pick a category, then the platform; the short code becomes part of the schema name. Leave empty if you are not sure yet.</p><div id="sources">' + rows.map(row).join('') + '</div><button type="button" class="small secondary" id="addsrc">+ Add another source</button></fieldset>';
  }
  function readSources(form) {
    const out = [];
    form.querySelectorAll('.srcrow').forEach(r => {
      const i = r.dataset.i, fd = new FormData(form);
      const cat = fd.get('src_cat_' + i) || '';
      let system = '';
      if (cat === '__other') { const o = String(fd.get('src_other_' + i) || '').trim(); system = o ? 'other: ' + o : ''; }
      else system = String(fd.get('src_sys_' + i) || '');
      out.push({ category: cat === '__other' ? '' : cat, system, instance: String(fd.get('src_inst_' + i) || '').trim(), cdp: !!fd.get('src_cdp_' + i) });
    });
    return out;
  }
  function collect() {
    const form = $('#form'), fd = new FormData(form), st = steps()[step];
    for (const f of st.fields || []) {
      if (f.type === 'checkboxes') data[f.name] = fd.getAll(f.name);
      else if (f.type === 'sources') data.sources = readSources(form);
      else data[f.name] = String(fd.get(f.name) == null ? '' : fd.get(f.name)).trim();
    }
    try { localStorage.setItem(draftKey(), JSON.stringify(data)); } catch (e) { /* private mode */ }
  }

  // ---------- naming previews ----------
  function productNaming(d) {
    const team = teamByName(d.teamName);
    if (!team || !d.displayName) return null;
    const norm = normalizeRegistration({ teamName: d.teamName, areaCode: team.areaCode, displayName: d.displayName, owningEntity: d.owningEntity || '', owningEntities: lists.entities,
      dataLayers: d.dataLayers && d.dataLayers.length ? d.dataLayers : ['curated'], servingPurpose: d.servingPurpose || '', sources: (d.sources || []).filter(s => s.system), existingBases: lists.dbBases });
    const names = norm.errors.length ? null : resolveNames({ team: norm.team, owningEntity: norm.owningEntity, product: norm.product, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose, sources: norm.sources });
    return { norm, names };
  }
  function productPreviewHtml(d) {
    const p = productNaming(d);
    if (!p) return '';
    const { norm, names } = p;
    let out = '<h3>What will be created</h3>';
    if (norm.warnings.length) out += '<div class="warn"><ul>' + norm.warnings.map(w => '<li>' + h(w) + '</li>').join('') + '</ul></div>';
    if (norm.errors.length) return out + '<div class="errors"><ul>' + norm.errors.map(e => '<li>' + h(e) + '</li>').join('') + '</ul></div>';
    const plat = teamPlatform(d.teamName);
    if (plat === 'AWS' && typeof resolveAwsNames === 'function') return out + '<p class="muted">Primary warehouse: AWS (sandbox shown)</p>' + awsProductPreviewHtml(norm);
    const e = names.environments, kv = (k, v) => '<div class="kv"><dt>' + k + '</dt><dd>' + v + '</dd></div>';
    out += '<dl class="kvs">'
      + kv('Product', '<code>' + h(d.teamName + '__' + norm.product.toUpperCase()) + '</code>')
      + kv('Owning entity', '<code>' + h(norm.owningEntity) + '</code>')
      + kv('Sandbox database', '<code>' + h(e.SBX.database) + '</code><span class="muted"> empty</span>')
      + kv('Warehouse', '<code>' + h(e.SBX.warehouse.name) + '</code>')
      + kv('Schemas', e.SBX.schemas.map(s => '<code>' + h(s.name) + '</code>').join(' '))
      + kv('Promotion path', ['DEV', 'UAT', 'PROD'].map(k => '<code>' + h(e[k].database) + '</code>').join('<span class="muted"> › </span>'))
      + '</dl>';
    return out;
  }
  function teamPreviewHtml(d) {
    const name = teamNameOf(d);
    if (!name) return '';
    const tn = resolveTeamNames(name, 'SBX');
    const existing = teamByName(name);
    const kv = (k, v) => '<div class="kv"><dt>' + k + '</dt><dd>' + v + '</dd></div>';
    const plat = existing ? teamPlatform(name) : platformOf(d);
    let out = '<h3>What will be created</h3><dl class="kvs">'
      + kv('Team', '<code>' + h(name) + '</code>' + (existing ? '<span class="pill warn">already exists</span>' : ''))
      + kv('Primary warehouse', h(PLATFORM_LABEL[plat] || plat) + (notLive(plat) ? '<span class="pill warn">preview</span>' : ''))
      + '</dl>';
    if (plat === 'AWS' && typeof resolveAwsTeamNames === 'function') return out + awsTeamPreviewHtml(name);
    out += '<dl class="kvs">'
      + kv('Sandbox warehouse', '<code>' + h(tn.warehouse.name) + '</code>')
      + kv('Roles', '<code>' + h(tn.roles.dataConsumer) + '</code> for everyone<br><code>' + h(tn.roles.dataEngineer) + '</code> for Data Engineers')
      + '</dl>';
    const similar = (lists.teams || []).filter(t => t.areaCode === d.areaCode && t.teamName !== name && similarTokens(t.subgroup, d.subgroup));
    if (similar.length && d.memberMode !== 'append') out += '<div class="warn">Similar team' + (similar.length > 1 ? 's' : '') + ' in this area: ' + similar.map(t => '<code>' + h(t.teamName) + '</code> (' + h(t.subgroup) + ')').join(', ') + '. If you mean one of these, choose "Add people to an existing team".</div>';
    return out;
  }
  const teamNameOf = d => (d.areaCode && d.subgroup) ? d.areaCode + '_' + String(d.subgroup).toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') : '';
  const similarTokens = (a, b) => { const A = new Set(tok(a).split('_')), B = tok(b).split('_').filter(Boolean); return B.length > 0 && B.some(x => x.length > 2 && A.has(x)); };

  // ---------- primary warehouse (DEC-32, branch platform/aws) ----------
  // Snowflake is live. AWS shows its names (naming_aws.js) but cannot be sent until the
  // AWS provisioning path exists; Databricks is listed and disabled.
  const PLATFORM_LABEL = { SNOWFLAKE: 'Snowflake', AWS: 'AWS', DATABRICKS: 'Databricks' };
  const AWS_LIVE = false;
  const platformOptions = () => {
    const ref = Array.isArray(lists.platforms) && lists.platforms.length ? lists.platforms
      : [{ code: 'SNOWFLAKE', available: true }, { code: 'AWS', available: false }, { code: 'DATABRICKS', available: false }];
    return ref.map(p => {
      const code = String(p.code || p.platform || '').toUpperCase();
      const live = code === 'SNOWFLAKE' || (code === 'AWS' && AWS_LIVE) || p.available === true;
      const preview = code === 'AWS' && !live && typeof resolveAwsNames === 'function';
      return { value: code, label: p.name || PLATFORM_LABEL[code] || code, disabled: !live && !preview,
        help: live ? 'available now' : preview ? 'preview: see the AWS names; requests open when the AWS path is live' : 'coming soon' };
    });
  };
  const platformOf = d => (d.targetPlatform || 'SNOWFLAKE').toUpperCase();
  const teamPlatform = name => { const t = teamByName(name); return t && t.targetPlatform ? String(t.targetPlatform).toUpperCase() : 'SNOWFLAKE'; };
  const notLive = p => p !== 'SNOWFLAKE' && !(p === 'AWS' && AWS_LIVE);
  const notLiveMsg = p => (PLATFORM_LABEL[p] || p) + ' is not open for requests yet. You can preview the names; to send the request now, choose Snowflake. The warehouse cannot be changed after the team is set up.';
  const acctLine = (abbr, id) => '<code>' + h(abbr) + '</code><span class="muted"> ' + h(id) + '</span>';
  function awsTeamPreviewHtml(name) {
    const t = resolveAwsTeamNames(name, name, 'SBX'), e = AWS_STAGES.SBX, oe = tok(name);
    const kv = (k, v) => '<div class="kv"><dt>' + k + '</dt><dd>' + v + '</dd></div>';
    return '<dl class="kvs">'
      + kv('Accounts', acctLine(acctAbbr(e.platEnv, 'lakehouse'), AWS_ACCOUNTS[acctAbbr(e.platEnv, 'lakehouse')]) + '<br>' + acctLine(acctAbbr(e.platEnv, 'compute'), AWS_ACCOUNTS[acctAbbr(e.platEnv, 'compute')]))
      + kv('Athena workgroup', '<code>' + h(t.workgroup) + '</code>')
      + kv('Proc roles', '<code>' + h(oe + '_' + e.platEnv + '_procdataengineer') + '</code><br><code>' + h(oe + '_' + e.platEnv + '_procingestionengineer') + '</code>')
      + kv('Groups', '<code>' + h(t.groups.dataConsumer) + '</code><br><code>' + h(t.groups.dataEngineer) + '</code>')
      + '</dl>';
  }
  function awsProductPreviewHtml(norm) {
    const a = resolveAwsNames({ team: norm.team, owningEntity: norm.owningEntity, product: norm.product, dataLayers: norm.dataLayers, servingPurpose: norm.servingPurpose, sources: norm.sources });
    if (a.errors.length) return '<div class="errors"><ul>' + a.errors.map(e => '<li>' + h(e) + '</li>').join('') + '</ul></div>';
    const s = a.environments.SBX, kv = (k, v) => '<div class="kv"><dt>' + k + '</dt><dd>' + v + '</dd></div>';
    return '<dl class="kvs">'
      + kv('Lakehouse account', acctLine(s.lakehouse.acctAbbr, s.lakehouse.accountId))
      + kv('Lakehouse buckets', Object.values(s.lakehouse.buckets).map(b => '<code>' + h(b) + '</code>').join('<br>'))
      + (s.lakehouse.databases.length ? kv('Raw databases', s.lakehouse.databases.map(d => '<code>' + h(d.name) + '</code>').join('<br>')) : '')
      + kv('Compute account', acctLine(s.compute.acctAbbr, s.compute.accountId))
      + kv('Data product bucket', '<code>' + h(s.compute.buckets.dp) + '</code>')
      + kv('Glue databases', s.compute.databases.map(d => '<code>' + h(d.name) + '</code>').join('<br>'))
      + kv('Athena workgroup', '<code>' + h(s.compute.workgroup) + '</code>')
      + kv('Promotion path', ['DEV', 'UAT', 'PROD'].map(k => '<code>' + h(a.environments[k].compute.databases[0].name) + '</code><span class="muted"> (' + h(a.environments[k].compute.acctAbbr) + ')</span>').join('<span class="muted"> › </span>'))
      + '</dl>';
  }

  // ---------- step definitions ----------
  const yourDetails = { title: 'About you', intro: 'So the reviewer can reach you with the result.', fields: [
      { name: 'submitterEmail', label: 'Your Cargill email', type: 'email', required: true, placeholder: 'firstname_lastname@cargill.com' },
      { name: 'submitterName', label: 'Your name', type: 'text' } ],
    validate: d => { const p = emailProblems('Your email', [d.submitterEmail]); if (!d.submitterEmail) p.errs.push('Your email is required.'); return p; } };

  const productSteps = () => [
    yourDetails,
    { title: 'Team and owner', intro: 'Every data product belongs to one team.', fields: [
        { name: 'teamName', label: 'Team', type: 'select', required: true, options: lists.teams.map(t => ({ value: t.teamName, label: t.teamName + ' — ' + t.subgroup + ' (' + (AREA_LABEL[t.areaCode] || t.areaCode) + ')' })), help: 'Not listed? Set up the team first.' },
        { name: 'productOwner', label: 'Product owner', type: 'email', required: true, placeholder: 'firstname_lastname@cargill.com', help: 'Usually the team\'s Data Owner.' } ],
      validate: d => { const p = emailProblems('Product owner', [d.productOwner]); if (!d.teamName) p.errs.push('Pick a team.'); if (!d.productOwner) p.errs.push('Product owner is required.'); return p; } },
    { title: 'Name and description', intro: 'Short name, no team or environment words; the platform builds the technical names from it.', fields: [
        { name: 'displayName', label: 'Data product name', type: 'text', required: true, placeholder: 'e.g. Incident Metrics' },
        { name: 'description', label: 'What data does it provide?', type: 'textarea', required: true },
        { name: 'businessPurpose', label: 'Which decisions or processes does it support?', type: 'textarea' } ],
      preview: productPreviewHtml,
      validate: d => { const errs = []; if (!d.displayName) errs.push('Name is required.'); if (!d.description) errs.push('Description is required.'); const p = productNaming(d); if (p && p.norm.errors.length) errs.push(...p.norm.errors.filter(e => /environment word|start with a letter|already exists|name is required|too long/i.test(e))); return { errs, warns: [] }; } },
    { title: 'Classification', intro: 'Three quick questions suggest a level; you can change it. Confidential and Restricted products need the Data Owner\'s approval before the sandbox database is created.', fields: [
        { name: 'q_personal', label: 'Does it contain data about identifiable people (names, IDs, contact details)?', type: 'radio', required: true, options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
        { name: 'q_health', label: 'Does it hold health, safety-incident or other regulated detail?', type: 'radio', required: true, options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
        { name: 'q_commercial', label: 'Is it commercially sensitive or financial?', type: 'radio', required: true, options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
        { name: 'classification', label: 'Classification', type: 'select', required: true, options: lists.classifications.map(c => ({ value: c, label: c })), help: 'Suggested from your answers above; override if you know better.' },
        { name: 'domain', label: 'Domain / subject area', type: 'text', placeholder: 'e.g. EHS, Supply Chain, Finance' } ],
      preview: d => { const s = suggestClass(d); return s ? '<h3>Suggested classification</h3><p><strong>' + h(s.level) + '</strong> — ' + h(s.why) + '</p>' : ''; },
      validate: d => { const errs = []; for (const q of ['q_personal', 'q_health', 'q_commercial']) if (!d[q]) errs.push('Answer all three questions.'); if (!d.classification) errs.push('Pick a classification.'); const s = suggestClass(d); const rank = { Public: 0, Internal: 1, Confidential: 2, Restricted: 3 }; const warns = s && d.classification && rank[d.classification] < rank[s.level] ? ['You chose ' + d.classification + ' but the answers suggest ' + s.level + '; the reviewer may raise it.'] : []; return { errs, warns }; } },
    { title: 'Owning entity', intro: 'The group accountable for the data. It becomes the first part of the database name.', fields: [
        { name: 'owningEntity', label: 'Owning entity', type: 'radio', required: true, options: () => (teamByName(data.teamName) || { owningEntityChoices: [] }).owningEntityChoices.map((c, i) => ({ value: c.code, label: c.code + ' — ' + c.name + ' (' + c.level.toLowerCase() + ')' + (i === 0 ? ', the team itself' : '') })) } ],
      preview: productPreviewHtml, validate: d => ({ errs: d.owningEntity ? [] : ['Pick an owning entity.'], warns: [] }) },
    { title: 'Compute layers', intro: 'Which layers the product will have. Curated is the default.', fields: [
        { name: 'dataLayers', label: 'Layers', type: 'checkboxes', required: true, options: [{ value: 'curated', label: 'curated', help: 'cleaned, modelled data' }, { value: 'serving', label: 'serving', help: 'shaped for a purpose such as reporting' }, { value: 'internal', label: 'internal', help: 'working tables for the team' }] },
        { name: 'servingPurpose', label: 'If serving: what does it serve?', type: 'text', placeholder: 'e.g. reporting' } ],
      preview: productPreviewHtml,
      validate: d => { const errs = []; if (!d.dataLayers || !d.dataLayers.length) errs.push('Pick at least one layer.'); if ((d.dataLayers || []).includes('serving') && !d.servingPurpose) errs.push('A serving layer needs a purpose (e.g. reporting).'); return { errs, warns: [] }; } },
    { title: 'Source systems', intro: 'Sources come from the Minerva source list so names stay consistent. "Not sure yet" is fine.', fields: [{ name: 'sources', type: 'sources' }],
      preview: productPreviewHtml,
      validate: d => { const errs = [], warns = []; for (const s of (d.sources || [])) { if (!s.system && (s.instance || s.category)) errs.push('Pick a platform for each source row, or remove the row.'); if (/^other:/i.test(s.system)) warns.push(s.system.replace(/^other:\s*/i, '') + ' is not in the Minerva list; it is recorded as a proposal for a data steward.'); } return { errs, warns }; } },
    { title: 'Anything else', intro: 'All optional.', fields: [
        { name: 'outputPorts', label: 'Output ports', type: 'text', placeholder: 'e.g. Snowflake views, API' },
        { name: 'refreshSla', label: 'Refresh expectation', type: 'text', placeholder: 'e.g. daily by 06:00' },
        { name: 'consumers', label: 'Who will use it?', type: 'text' } ], validate: () => ({ errs: [], warns: [] }) },
    { title: 'Review and send', intro: 'Check the request. A reviewer gets it next; nothing is created until they approve.', review: true, preview: productPreviewHtml },
  ];
  function suggestClass(d) {
    if (!d.q_personal || !d.q_health || !d.q_commercial) return null;
    if (d.q_health === 'yes') return { level: 'Restricted', why: 'health, safety-incident or regulated detail' };
    if (d.q_personal === 'yes') return { level: 'Restricted', why: 'data about identifiable people' };
    if (d.q_commercial === 'yes') return { level: 'Confidential', why: 'commercially sensitive or financial data' };
    return { level: 'Internal', why: 'routine operational data' };
  }

  const teamSteps = () => [
    yourDetails,
    { title: 'Which team?', intro: 'Team names are AREA_SUBGROUP, e.g. CORP_EHS.', fields: [
        { name: 'memberMode', label: 'What do you need?', type: 'radio', required: true, options: [{ value: 'new', label: 'New team' }, { value: 'append', label: 'Add people to an existing team' }] },
        { name: 'areaCode', label: 'Corporate area', type: 'select', required: true, options: lists.areas.map(a => ({ value: a.code, label: a.name })) },
        { name: 'subgroup', label: 'Subgroup', type: 'text', required: true, placeholder: 'e.g. EHS, Supply Chain Analytics', help: 'For an existing team, type its subgroup exactly as listed: ' + lists.teams.map(t => t.teamName).join(', ') } ],
      preview: teamPreviewHtml,
      validate: d => { const errs = []; if (!d.memberMode) errs.push('Choose new team or add people.'); if (!d.areaCode) errs.push('Pick a corporate area.'); const name = teamNameOf(d); if (!name) errs.push('Subgroup is required.'); else if (d.memberMode === 'new' && teamByName(name)) errs.push('Team ' + name + ' already exists; choose "Add people to an existing team".'); else if (d.memberMode === 'append' && !teamByName(name)) errs.push('Team ' + name + ' does not exist yet; choose "New team".'); return { errs, warns: [] }; } },
    { title: 'Primary warehouse', intro: 'Where the team\'s data products are built. Every platform has the same sandbox, DEV, UAT and PROD stages, and all approvals and logs stay in one place. This is chosen once and cannot be changed after setup.', when: d => d.memberMode !== 'append', fields: [
        { name: 'targetPlatform', label: 'Primary warehouse', type: 'radio', required: true, options: platformOptions } ],
      preview: teamPreviewHtml,
      validate: d => { const p = platformOf(d); if (!d.targetPlatform) return { errs: ['Choose a primary warehouse.'], warns: [] }; return { errs: [], warns: notLive(p) ? [notLiveMsg(p)] : [] }; } },
    { title: 'Purpose', intro: 'What the team is for, in a sentence or two.', when: d => d.memberMode !== 'append', fields: [{ name: 'purpose', label: 'Team purpose', type: 'textarea', required: true }],
      validate: d => ({ errs: d.purpose ? [] : ['Purpose is required for a new team.'], warns: [] }) },
    { title: 'Leaders', intro: d => d.memberMode === 'append' ? 'Only fill in a role to replace who holds it.' : 'One person each. The Data Owner approves classifications; the Data Leader confirms registrations.', fields: [
        { name: 'dataLeader', label: 'Data Leader', type: 'email', required: true, placeholder: 'firstname_lastname@cargill.com' },
        { name: 'dataOwner', label: 'Data Owner', type: 'email', required: true, placeholder: 'firstname_lastname@cargill.com' },
        { name: 'architect', label: 'Architect', type: 'email', required: true, placeholder: 'firstname_lastname@cargill.com' } ],
      validate: d => { const errs = [], warns = []; for (const [k, l] of [['dataLeader', 'Data Leader'], ['dataOwner', 'Data Owner'], ['architect', 'Architect']]) { if (!d[k]) { if (d.memberMode !== 'append') errs.push(l + ' is required.'); continue; } const p = emailProblems(l, [d[k].toLowerCase()]); errs.push(...p.errs); warns.push(...p.warns); } return { errs, warns }; } },
    { title: 'Members', intro: 'Up to 15 per role. One email per line or comma-separated. Data Engineers can write in DEV; everyone else reads.', fields: [
        { name: 'dataEngineers', label: 'Data Engineers', type: 'textarea' },
        { name: 'dataConsumers', label: 'Data Consumers', type: 'textarea' },
        { name: 'dataAnalysts', label: 'Data Analysts', type: 'textarea' } ],
      validate: d => { const errs = [], warns = []; let total = 0; for (const [k, l] of [['dataEngineers', 'Data Engineers'], ['dataConsumers', 'Data Consumers'], ['dataAnalysts', 'Data Analysts']]) { const list = splitEmails(d[k]); total += list.length; if (list.length > 15) errs.push(l + ': at most 15 people.'); const p = emailProblems(l, list); errs.push(...p.errs); warns.push(...p.warns); } if (d.memberMode === 'append' && !total && !d.dataLeader && !d.dataOwner && !d.architect) errs.push('Add at least one person.'); return { errs, warns }; } },
    { title: 'Review and send', intro: 'Check the request. A reviewer gets it next; nothing is created until they approve.', review: true, preview: teamPreviewHtml },
  ];
  const steps = () => (kind === 'PRODUCT' ? productSteps() : teamSteps()).filter(s => !s.when || s.when(data));

  // ---------- review ----------
  function reviewHtml() {
    const d = data, row = (k, v) => v ? '<tr><td>' + h(k) + '</td><td>' + v + '</td></tr>' : '';
    let rows = row('Your email', h(d.submitterEmail) + (d.submitterName ? ' (' + h(d.submitterName) + ')' : ''));
    if (kind === 'PRODUCT') {
      const p = productNaming(d);
      rows += row('Team', h(d.teamName)) + row('Product', h(d.displayName)) + row('Description', h(d.description)) + row('Business purpose', h(d.businessPurpose)) + row('Owner', h(d.productOwner))
        + row('Classification', h(d.classification) + (d.domain ? ' · ' + h(d.domain) : '')) + row('Owning entity', h(d.owningEntity)) + row('Layers', h((d.dataLayers || []).join(', ')) + (d.servingPurpose ? ' (serving: ' + h(d.servingPurpose) + ')' : ''))
        + row('Sources', (d.sources || []).filter(s => s.system).map(s => { const c = lists.sources.find(x => x.code === s.system); return h((c ? c.name : s.system) + (s.instance ? ' / ' + s.instance : '') + (s.cdp ? ' (via CDP)' : '')); }).join('<br>') || 'not sure yet')
        + row('Other', [d.outputPorts, d.refreshSla, d.consumers].filter(Boolean).map(h).join(' · '));
      return '<table class="summary">' + rows + '</table>';
    }
    rows += row('Request', d.memberMode === 'append' ? 'Add people to an existing team' : 'New team') + row('Team', h(teamNameOf(d))) + row('Area', h(AREA_LABEL[d.areaCode] || d.areaCode)) + (d.memberMode === 'append' ? '' : row('Primary warehouse', h(PLATFORM_LABEL[platformOf(d)] || platformOf(d)))) + row('Purpose', h(d.purpose))
      + row('Data Leader', h(d.dataLeader)) + row('Data Owner', h(d.dataOwner)) + row('Architect', h(d.architect)) + row('Data Engineers', splitEmails(d.dataEngineers).map(h).join('<br>')) + row('Data Consumers', splitEmails(d.dataConsumers).map(h).join('<br>')) + row('Data Analysts', splitEmails(d.dataAnalysts).map(h).join('<br>'));
    return '<table class="summary">' + rows + '</table>';
  }

  // ---------- engine ----------
  function show() {
    const all = steps(), st = all[step];
    $('#stepper').innerHTML = all.map((s, i) => '<li class="' + (i < step ? 'done' : i === step ? 'current' : '') + '"' + (i === step ? ' aria-current="step"' : '') + '><span class="dot" aria-hidden="true">' + (i < step ? '✓' : i + 1) + '</span><span class="lbl">' + h(s.title) + '</span></li>').join('');
    $('#stepcount').textContent = 'Step ' + (step + 1) + ' of ' + all.length;
    $('#steptitle').textContent = st.title;
    $('#stepintro').textContent = typeof st.intro === 'function' ? st.intro(data) : st.intro;
    const fields = (st.fields || []).map(f => Object.assign({}, f, { options: typeof f.options === 'function' ? f.options() : f.options }));
    $('#fields').innerHTML = st.review ? reviewHtml() : fields.map(renderField).join('');
    $('#errors').hidden = true; $('#errors').innerHTML = '';
    $('#back').textContent = step === 0 ? 'Start over' : 'Back';
    $('#next').textContent = st.review ? 'Send request' : 'Continue';
    $('#next').disabled = false;
    updatePreview();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function updatePreview() {
    const st = steps()[step];
    const empty = '<h3>What will be created</h3><p class="empty">Names appear here as you fill in the steps.</p>';
    if (!st || !st.preview) { $('#preview').innerHTML = empty; return; }
    collect();
    const html = st.preview(data);
    $('#preview').innerHTML = html || empty;
  }
  function showErrors(errs, warns) {
    const box = $('#errors');
    box.innerHTML = (errs.length ? '<ul>' + errs.map(e => '<li>' + h(e) + '</li>').join('') + '</ul>' : '') + (warns.length ? '<div class="warn"><ul>' + warns.map(w => '<li>' + h(w) + '</li>').join('') + '</ul></div>' : '');
    box.hidden = !(errs.length || warns.length);
  }
  function start(k) {
    kind = k; step = 0; data = { dataLayers: ['curated'], memberMode: 'new', sources: [], targetPlatform: 'SNOWFLAKE' };
    try { const saved = JSON.parse(localStorage.getItem(draftKey()) || 'null'); if (saved && typeof saved === 'object' && confirm('Continue the request you started earlier?')) data = Object.assign(data, saved); } catch (e) { /* ignore */ }
    document.querySelectorAll('.card').forEach(x => x.removeAttribute('aria-busy'));
    $('#home').hidden = true; $('#done').hidden = true; $('#wizard').hidden = false;
    show();
  }
  async function submit() {
    collect();
    const body = Object.assign({ kind, website: $('#website').value }, data);
    const plat = kind === 'TEAM' ? (data.memberMode === 'append' ? teamPlatform(teamNameOf(data)) : platformOf(data)) : teamPlatform(data.teamName);
    if (notLive(plat)) { showErrors([notLiveMsg(plat)], []); return; }
    if (kind === 'TEAM' && data.memberMode !== 'append') body.targetPlatform = plat; else delete body.targetPlatform;
    if (kind === 'PRODUCT') body.sources = (data.sources || []).filter(s => s.system).map(s => ({ system: s.system, instance: s.instance, cdp: s.cdp }));
    $('#next').disabled = true; $('#next').textContent = 'Sending…';
    let res, json;
    try { res = await fetch(API + '/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); json = await res.json().catch(() => ({})); }
    catch (e) { showErrors(['The request could not be sent. Check your connection and try again.'], []); $('#next').disabled = false; $('#next').textContent = 'Send request'; return; }
    if (res.status === 429) { showErrors(['Too many requests from your network right now. Try again in a few minutes.'], []); $('#next').disabled = false; $('#next').textContent = 'Send request'; return; }
    if (!res.ok || !json.ok) { showErrors(json.errors || ['Something went wrong (' + res.status + '). Try again.'], []); $('#next').disabled = false; $('#next').textContent = 'Send request'; return; }
    try { localStorage.removeItem(draftKey()); } catch (e) { /* ignore */ }
    const ai = json.aiReview, n = json.naming;
    let html = '<div class="page-head"><h1>Request sent</h1><p class="muted">Reference <code>' + h(json.submissionId) + '</code></p></div><div class="panel"><div class="panel-body"><div class="ok" style="margin-top:0"><strong>' + h(json.title) + '</strong> is waiting for a Minerva reviewer.</div><p>' + h(json.next) + '</p>';
    if (n && n.database) html += '<div class="preview"><h3>Once approved</h3><p>Empty sandbox database <code>' + h(n.database) + '</code> with ' + (n.schemas || []).map(s => '<code>' + h(s) + '</code>').join(' ') + '</p></div>';
    if (ai && (ai.reasoning || ai.decision)) html += '<div class="note"><strong>Automatic check (for the reviewer):</strong> ' + h(ai.decision || '') + (ai.matchedName ? ' — ' + h(ai.matchedName) : '') + (ai.classificationChanged ? ' · suggests ' + h(ai.classification) : '') + (ai.reasoning ? '<br>' + h(ai.reasoning) : '') + '</div>';
    html += '</div><div class="panel-foot nav"><a href="/">Make another request</a></div></div>';
    $('#wizard').hidden = true; $('#done').innerHTML = html; $('#done').hidden = false; window.scrollTo(0, 0);
  }

  $('#form').addEventListener('submit', ev => {
    ev.preventDefault();
    const st = steps()[step];
    if (st.review) return submit();
    collect();
    const { errs, warns } = st.validate ? st.validate(data) : { errs: [], warns: [] };
    if (errs.length) return showErrors(errs, warns);
    step += 1; show();
    if (warns.length) showErrors([], warns);
  });
  $('#back').addEventListener('click', () => { if (step === 0) { if (confirm('Start over? Your answers are kept as a draft.')) location.href = '/'; return; } collect(); step -= 1; show(); });
  $('#form').addEventListener('input', () => {
    updatePreview();
    const box = $('#errors'), st = steps()[step];
    if (!box.hidden && st && st.validate && !st.review) { const { errs, warns } = st.validate(data); if (!errs.length) showErrors([], warns); }
  });
  $('#form').addEventListener('change', ev => {
    const t = ev.target;
    if (t.name && /^src_cat_/.test(t.name)) { collect(); $('#fields').innerHTML = renderSources(); updatePreview(); }
    if (t.name === 'q_personal' || t.name === 'q_health' || t.name === 'q_commercial') { collect(); const s = suggestClass(data); if (s) { const sel = $('#f_classification'); if (sel) sel.value = s.level; } updatePreview(); }
    updatePreview();
  });
  $('#form').addEventListener('click', ev => {
    if (ev.target.id === 'addsrc') { collect(); data.sources = (data.sources || []).concat([{ system: '', instance: '', cdp: false }]); $('#fields').innerHTML = renderSources(); }
    if (ev.target.dataset.remove != null) { collect(); data.sources.splice(Number(ev.target.dataset.remove), 1); $('#fields').innerHTML = renderSources(); updatePreview(); }
  });
  // Cards are always clickable. If the lists are still loading, the click is
  // remembered and the wizard opens as soon as they arrive.
  let pending = null, loading = null;
  const setStatus = (cls, text) => { $('#status').className = 'status-line' + (cls ? ' ' + cls : ''); $('#status').textContent = text; };
  function loadLists(attempt) {
    setStatus('loading', attempt ? 'Still connecting to the intake service…' : 'Connecting to the intake service…');
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), 20000) : null;
    loading = fetch(API + '/lists', { cache: 'no-store', signal: ctl ? ctl.signal : undefined })
      .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(l => {
        if (!l || !Array.isArray(l.teams) || !Array.isArray(l.sources)) throw new Error('bad lists');
        lists = l;
        setStatus('', 'Intake service online · ' + l.teams.length + ' team' + (l.teams.length === 1 ? '' : 's') + ' · ' + l.sources.length + ' source platforms in the list');
        if (pending) { const k = pending; pending = null; start(k); }
      })
      .catch(() => {
        if (attempt < 2) return loadLists(attempt + 1);
        pending = null;
        document.querySelectorAll('.card').forEach(c => c.removeAttribute('aria-busy'));
        setStatus('off', 'The intake service is not reachable right now. Click a card to try again.');
        loading = null;
      })
      .finally(() => { if (timer) clearTimeout(timer); });
    return loading;
  }
  document.querySelectorAll('.card').forEach(c => c.addEventListener('click', () => {
    if (lists) return start(c.dataset.kind);
    pending = c.dataset.kind;
    document.querySelectorAll('.card').forEach(x => x.removeAttribute('aria-busy'));
    c.setAttribute('aria-busy', 'true');
    setStatus('loading', 'Opening the form as soon as the intake service answers…');
    if (!loading) loadLists(0);
  }));
  loadLists(0);
})();
