// Minerva intake: reviewer page behind the one-time link in the reviewer's email.
(() => {
  const $ = s => document.querySelector(s);
  const h = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const token = new URLSearchParams(location.search).get('token') || '';
  const box = $('#review');
  // row() escapes plain text; raw() is for values already built as HTML (names in <code>)
  const row = (k, v) => (v === undefined || v === null || v === '') ? '' : '<tr><td>' + h(k) + '</td><td>' + (typeof v === 'string' ? h(v).replace(/\n/g, '<br>') : v) + '</td></tr>';
  const raw = (k, v) => v ? '<tr><td>' + h(k) + '</td><td>' + v + '</td></tr>' : '';

  function render(r) {
    const p = r.payload || {}, n = r.naming || {}, ai = r.aiReview;
    let rows = row('Submitted by', r.submitterEmail + (r.submitterName ? ' (' + r.submitterName + ')' : '')) + row('When', r.createdAt);
    if (r.kind === 'TEAM') {
      rows += row('Request', p.memberMode === 'append' ? 'Add people to an existing team' : 'New team') + row('Team', r.teamName) + row('Area', p.area) + row('Purpose', p.purpose)
        + row('Data Leader', p.dataLeader) + row('Data Owner', p.dataOwner) + row('Architect', p.architect) + row('Data Engineers', p.dataEngineers) + row('Data Consumers', p.dataConsumers) + row('Data Analysts', p.dataAnalysts)
        + raw('Snowflake', n.warehouse ? 'Warehouse <code>' + h(n.warehouse) + '</code>; roles <code>' + h(n.roles.dataConsumer) + '</code>, <code>' + h(n.roles.dataEngineer) + '</code>' : '');
    } else {
      rows += row('Team', r.teamName) + raw('Product', h(p.displayName) + (n.productName ? ' <span class="muted">›</span> <code>' + h(n.productName) + '</code>' : '')) + row('Description', p.description) + row('Business purpose', p.businessPurpose) + row('Owner', p.productOwner)
        + row('Classification', p.classification + (p.domain ? ' · ' + p.domain : '')) + row('Owning entity', n.owningEntity ? n.owningEntity + ' (' + String(n.owningEntityLevel || '').toLowerCase() + ')' : p.owningEntity)
        + row('Layers', p.dataLayers + (p.servingPurpose ? ' (serving: ' + p.servingPurpose + ')' : '')) + row('Sources', p.sourceSystems || 'not sure yet')
        + raw('Sandbox database', n.database ? '<code>' + h(n.database) + '</code> on <code>' + h(n.warehouse) + '</code><br>' + (n.schemas || []).map(s => '<code>' + h(s) + '</code>').join(' ') : '')
        + row('Other', [p.outputPorts, p.refreshSla, p.consumers].filter(Boolean).join(' · '));
      if (n.warnings && n.warnings.length) rows += raw('Naming notes', n.warnings.map(h).join('<br>'));
    }
    let aiHtml = '';
    if (ai && !ai.error) {
      const flags = [];
      if (/DUPLICATE|MATCH_EXISTING/.test(ai.decision || '')) flags.push('Possible duplicate of <code>' + h(ai.matchedName) + '</code>' + (ai.sameTeam ? ' (same team)' : ''));
      if (ai.classificationChanged) flags.push('Suggests classification <strong>' + h(ai.classification) + '</strong>');
      if (ai.canonicalName && r.kind === 'PRODUCT' && ai.canonicalName !== p.displayName) flags.push('Suggested name: ' + h(ai.canonicalName));
      if (ai.domain && !p.domain) flags.push('Suggested domain: ' + h(ai.domain));
      aiHtml = '<div class="' + (flags.length ? 'warn' : 'note') + '"><strong>Automatic check</strong> (confidence ' + h(ai.confidence) + '): ' + h(ai.decision || '') + (flags.length ? '<ul>' + flags.map(f => '<li>' + f + '</li>').join('') + '</ul>' : '') + '<p>' + h(ai.reasoning || '') + '</p></div>';
    } else if (ai && ai.error) aiHtml = '<div class="note">Automatic check unavailable: ' + h(ai.error) + '</div>';

    let html = '<div class="review-head"><h1>' + h(r.title) + '</h1><span class="badge ' + h(r.status) + '">' + h(String(r.status).replace(/_/g, ' ')) + '</span><p class="ref">' + (r.kind === 'TEAM' ? 'Team request' : 'Data product request') + ' · reference <code>' + h(r.submissionId) + '</code></p></div>';
    html += '<div class="review-grid"><div class="panel"><div class="panel-body">' + aiHtml + '<table class="summary">' + rows + '</table></div></div>';
    if (r.status === 'PENDING_REVIEW') {
      html += '<form id="decide" class="panel decision"><div class="panel-head"><h3>Your decision</h3><p>Approving creates it in the Minerva sandbox now.</p></div><div class="panel-body">'
        + '<div class="field"><label class="lbl" for="reviewer">Your email <span class="muted">(the reviewer this was sent to)</span></label><input type="email" id="reviewer" required value="' + h((r.reviewers || [])[0] || '') + '"></div>'
        + '<div class="field"><label class="lbl" for="note">Note to the submitter <span class="muted">(required when rejecting)</span></label><textarea id="note"></textarea></div>'
        + '<div class="errors" id="errors" role="alert" hidden></div></div><div class="panel-foot nav"><button type="button" id="approve">Approve and create in sandbox</button><button type="button" class="danger" id="reject">Reject</button></div></form>';
    } else {
      html += '<div class="panel decision"><div class="panel-head"><h3>Decision</h3></div><div class="panel-body"><p>' + (r.status === 'APPROVED' ? 'Approved' : r.status === 'REJECTED' ? 'Rejected' : 'Approved, but provisioning failed') + ' by <strong>' + h(r.reviewerEmail) + '</strong><br><span class="muted">' + h(r.reviewedAt) + '</span></p>' + (r.reviewNote ? '<p class="note">' + h(r.reviewNote) + '</p>' : '');
      if (r.result) html += '<details><summary class="muted">Worker result</summary><pre class="mono">' + h(JSON.stringify(r.result, null, 2)) + '</pre></details>';
      html += '</div></div>';
    }
    html += '</div>';
    box.innerHTML = html;
    if (r.status === 'PENDING_REVIEW') { $('#approve').addEventListener('click', () => decide('approve')); $('#reject').addEventListener('click', () => decide('reject')); }
  }

  async function decide(decision) {
    const reviewerEmail = $('#reviewer').value.trim(), note = $('#note').value.trim(), err = $('#errors');
    err.hidden = true;
    if (!reviewerEmail) { err.textContent = 'Enter your email.'; err.hidden = false; return; }
    if (decision === 'reject' && !note) { err.textContent = 'Give the submitter a short reason.'; err.hidden = false; return; }
    if (decision === 'approve' && !confirm('Approve? This creates it in the Minerva sandbox now.')) return;
    $('#approve').disabled = true; $('#reject').disabled = true; $('#approve').textContent = decision === 'approve' ? 'Creating…' : 'Approve and create in sandbox';
    let res, json;
    try { res = await fetch('/api/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, decision, reviewerEmail, note }) }); json = await res.json().catch(() => ({})); }
    catch (e) { err.textContent = 'Could not reach the service. Try again.'; err.hidden = false; $('#approve').disabled = false; $('#reject').disabled = false; return; }
    if (!res.ok && !json.status) { err.innerHTML = '<ul>' + (json.errors || ['Something went wrong (' + res.status + ').']).map(e => '<li>' + h(e) + '</li>').join('') + '</ul>'; err.hidden = false; $('#approve').disabled = false; $('#reject').disabled = false; return; }
    const r = json.result || {};
    let html = '<div class="review-head"><h1>' + h(json.title) + '</h1><span class="badge ' + h(json.status) + '">' + h(String(json.status).replace(/_/g, ' ')) + '</span></div><div class="panel result"><div class="panel-body">';
    if (json.status === 'APPROVED') html += '<div class="ok" style="margin-top:0">Approved and created in the sandbox.</div>' + (r.sandboxWorkspace && r.sandboxWorkspace.database ? '<p>Database <code>' + h(r.sandboxWorkspace.database) + '</code> (' + (r.sandboxWorkspace.schemas || []).map(h).join(', ') + ')</p>' : '') + (r.next ? '<p>' + h(r.next) + '</p>' : '');
    else if (json.status === 'REJECTED') html += '<div class="note" style="margin-top:0">Rejected. The submitter has been emailed your note.</div>';
    else html += '<div class="errors" style="margin-top:0">Approved, but the Minerva workflow reported a problem:<ul>' + ((r.errors || [r.error]).filter(Boolean)).map(e => '<li>' + h(e) + '</li>').join('') + '</ul>The submission is marked FAILED; fix the cause and ask the submitter to send it again.</div>';
    html += '<p class="muted" style="margin:0">Reference <code>' + h(json.submissionId) + '</code>. The submitter has been emailed.</p></div></div>';
    box.innerHTML = html;
  }

  if (!token) { box.innerHTML = '<div class="page-head"><h1>Review</h1></div><div class="errors">No review token in the link.</div>'; return; }
  fetch('/api/review?token=' + encodeURIComponent(token)).then(r => r.json()).then(r => { if (!r.found) box.innerHTML = '<div class="page-head"><h1>Review</h1></div><div class="errors">' + h(r.error || 'This review link is not valid.') + '</div>'; else render(r); })
    .catch(() => { box.innerHTML = '<div class="page-head"><h1>Review</h1></div><div class="errors">The intake service is not reachable right now.</div>'; });
})();
