// Minerva – Web API › Build Insert
// Stores the validated request as PENDING_REVIEW together with the AI findings,
// and drafts the reviewer's email (sent through the Notifier, so trial mode applies).
const v = $('Validate Submission').first().json;
const j0 = ($input.first() || { json: {} }).json || {};
const ai = j0.error ? { error: String((j0.error && j0.error.message) || j0.error).slice(0, 300) }
  : (j0.output && typeof j0.output === 'object' ? j0.output : { raw: String(j0.output || '') });
const esc = s => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "''");
const h = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const js = o => "PARSE_JSON('" + esc(JSON.stringify(o == null ? null : o)) + "')";
const sql = 'INSERT INTO ' + T + 'WEB_SUBMISSION (SUBMISSION_ID, KIND, STATUS, SUBMITTER_EMAIL, SUBMITTER_NAME, TEAM_NAME, TITLE, PAYLOAD, NAMING, AI_REVIEW, REVIEW_TOKEN, CLIENT_IP, USER_AGENT, TARGET_PLATFORM) SELECT '
  + [v.submissionId, v.kind, 'PENDING_REVIEW', v.submitter, v.submitterName, v.teamName, v.title].map(x => "'" + esc(x) + "'").join(', ')
  + ', ' + js(v.payload) + ', ' + js(v.naming) + ', ' + js(ai) + ", '" + esc(v.token) + "', '" + esc(v.clientIp) + "', '" + esc(v.userAgent) + "', '" + esc(v.targetPlatform || 'SNOWFLAKE') + "'";

const p = v.payload || {}, n = v.naming || {};
const rows = v.kind === 'TEAM'
  ? [['Team', v.teamName], ['Mode', p.memberMode === 'append' ? 'add people' : 'new team'], ['Area', p.area], ['Purpose', p.purpose],
     ['Data Leader', p.dataLeader], ['Data Owner', p.dataOwner], ['Architect', p.architect], ['Data Engineers', p.dataEngineers], ['Data Consumers', p.dataConsumers], ['Data Analysts', p.dataAnalysts]]
  : [['Team', v.teamName], ['Product', p.displayName + ' (' + (n.productName || '') + ')'], ['Description', p.description], ['Business purpose', p.businessPurpose], ['Owner', p.productOwner],
     ['Classification', p.classification], ['Domain', p.domain], ['Owning entity', (n.owningEntity || '') + (n.owningEntityLevel ? ' (' + n.owningEntityLevel.toLowerCase() + ')' : '')],
     ['Layers', p.dataLayers + (p.servingPurpose ? ' (serving: ' + p.servingPurpose + ')' : '')], ['Sources', p.sourceSystems || 'not given'],
     ['Sandbox database', (n.database || '') + (n.schemas ? ' — ' + n.schemas.join(', ') : '')]];
const aiHtml = ai.error ? '<p><em>AI check unavailable: ' + h(ai.error) + '</em></p>'
  : '<ul>' + ['decision', 'matchedName', 'canonicalName', 'classification', 'classificationChanged', 'domain', 'confidence', 'reasoning']
      .filter(k => ai[k] !== undefined && ai[k] !== '' && ai[k] !== null).map(k => '<li>' + h(k) + ': ' + h(typeof ai[k] === 'object' ? JSON.stringify(ai[k]) : ai[k]) + '</li>').join('') + '</ul>';
const reviewerBody = '<h3>Review needed: ' + h(v.title) + '</h3><p>Submitted on the Minerva intake site by ' + h(v.submitter) + (v.submitterName ? ' (' + h(v.submitterName) + ')' : '') + '.</p>'
  + '<table cellpadding="4">' + rows.filter(r => r[1]).map(r => '<tr><td><strong>' + h(r[0]) + '</strong></td><td>' + h(r[1]) + '</td></tr>').join('') + '</table>'
  + '<h4>AI check</h4>' + aiHtml
  + '<p><a href="' + h(v.reviewLink) + '">Open the review page</a> to approve or reject. Approving creates it in the SANDBOX through the normal Minerva workflow; nothing exists until then.</p>';

const response = {
  ok: true, submissionId: v.submissionId, status: 'PENDING_REVIEW', kind: v.kind, title: v.title, naming: v.naming,
  aiReview: ai.error ? null : { decision: ai.decision, matchedName: ai.matchedName, canonicalName: ai.canonicalName, classification: ai.classification, classificationChanged: ai.classificationChanged, domain: ai.domain, reasoning: ai.reasoning },
  next: 'A Minerva reviewer has been notified. You will get an email when it is approved or rejected. Nothing is created until then.',
};
return [{ json: { sql, reviewerTo: v.reviewers, reviewerSubject: '[Minerva] Review needed: ' + v.title, reviewerBody, response, submissionId: v.submissionId, teamName: v.teamName } }];
