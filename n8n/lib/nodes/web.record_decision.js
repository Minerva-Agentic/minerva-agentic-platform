// Minerva – Web API › Record Decision
// Closes the submission (APPROVED / REJECTED / FAILED) with the worker's result,
// and drafts the submitter's email. A worker that reported errors or threw
// marks the submission FAILED so the reviewer sees exactly what happened.
const plan = $('Plan Decision').first().json;
const inp = ($input.first() || { json: {} }).json || {};
const res = plan.route === 'reject' ? null : inp;
let status, result;
if (plan.route === 'reject') { status = 'REJECTED'; result = { note: plan.note }; }
else if (res.error) { status = 'FAILED'; result = { error: String((res.error && res.error.message) || res.error).slice(0, 500) }; }
else if (res.status === 'rejected') { status = 'FAILED'; result = { errors: res.errors || [], detail: res }; }
else { status = 'APPROVED'; result = res; }
const esc = s => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "''");
const h = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const sql = 'UPDATE ' + T + "WEB_SUBMISSION SET STATUS = '" + status + "', REVIEWER_EMAIL = '" + esc(plan.reviewer) + "', REVIEW_NOTE = '" + esc(plan.note)
  + "', RESULT = PARSE_JSON('" + esc(JSON.stringify(result)) + "'), REVIEWED_AT = CURRENT_TIMESTAMP(), UPDATED_AT = CURRENT_TIMESTAMP() WHERE SUBMISSION_ID = '" + esc(plan.submissionId) + "' AND STATUS = 'PENDING_REVIEW'";

const ws = (res && res.sandboxWorkspace) || null;
let detail = '';
if (status === 'APPROVED' && plan.kind === 'PRODUCT') detail = '<p>' + h(res.productName) + ' is registered in the SANDBOX' + (ws && ws.created ? ' and its empty sandbox database ' + h(ws.database) + ' exists (' + h((ws.schemas || []).join(', ')) + ').' : (res.status === 'pending_classification_approval' ? '; the sandbox database follows the Data Owner\'s classification approval.' : '.')) + ' ' + h(res.next || '') + '</p>';
if (status === 'APPROVED' && plan.kind === 'TEAM') detail = '<p>Team ' + h(res.teamName || plan.teamName) + ' is set up in the SANDBOX. ' + h(res.next || '') + '</p>';
if (status === 'REJECTED') detail = '<p>Reason from the reviewer: ' + h(plan.note) + '</p>';
if (status === 'FAILED') detail = '<p>The reviewer approved it, but the Minerva workflow reported a problem: ' + h((result.errors || [result.error]).join(' ')) + ' The reviewer has the details.</p>';
const submitterBody = '<h3>' + h(plan.title) + ': ' + h(status.toLowerCase()) + '</h3>' + detail + '<p>Reference: ' + h(plan.submissionId) + '</p>';
const response = { ok: status !== 'FAILED', status, title: plan.title, submissionId: plan.submissionId, result: status === 'APPROVED' ? res : result, httpStatus: status === 'FAILED' ? 502 : 200 };
return [{ json: { sql, status, submitterTo: plan.submitter, submitterSubject: '[Minerva] ' + plan.title + ': ' + status.toLowerCase(), submitterBody, response, teamName: plan.teamName } }];
