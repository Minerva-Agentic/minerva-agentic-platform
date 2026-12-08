// Minerva – Web API › Plan Decision
// The reviewer approves or rejects through the one-time link. Approve hands the
// stored request to the same Save Team / Register Data Product workflows the
// Orchestrator uses; the human gate (DEC-30) is this step.
const req = $('Decide').first().json;
const b = req.body || {};
const row = ($input.first() || { json: {} }).json || {};
const parse = v => { if (v == null || v === '') return null; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return null; } };
const cfg = parse(row.CONFIG) || {};
const reviewers = String(cfg.WEB_REVIEWERS || '').toLowerCase().split(/[,;\s]+/).filter(Boolean);
const reviewer = String(b.reviewerEmail || '').trim().toLowerCase();
const decision = String(b.decision || '').trim().toLowerCase();
const note = String(b.note || '').trim().slice(0, 2000);
const errors = [];
if (!row.SUBMISSION_ID) errors.push('This review link is not valid.');
else if (row.STATUS !== 'PENDING_REVIEW') errors.push('This request was already ' + String(row.STATUS).toLowerCase().replace(/_/g, ' ') + '.');
if (!reviewers.includes(reviewer)) errors.push('Enter the reviewer email this request was sent to.');
if (decision !== 'approve' && decision !== 'reject') errors.push('Decision must be approve or reject.');
if (decision === 'reject' && !note) errors.push('Give the submitter a short reason.');
if (errors.length) return [{ json: { route: 'invalid', httpStatus: 400, errors } }];
const route = decision === 'reject' ? 'reject' : (row.KIND === 'TEAM' ? 'team' : 'product');
return [{ json: {
  route, submissionId: row.SUBMISSION_ID, kind: row.KIND, title: row.TITLE, teamName: row.TEAM_NAME, submitter: row.SUBMITTER_EMAIL,
  reviewer, decision, note, args: parse(row.PAYLOAD) || {}, naming: parse(row.NAMING), baseUrl: String(cfg.WEB_BASE_URL || ''),
} }];
