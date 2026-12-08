// Minerva – Web API › Format Review
// The review page (opened from the one-time link) sees the whole request plus
// the AI findings; the token itself is never echoed back.
const parse = v => { if (v == null || v === '') return null; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return null; } };
const r = ($input.first() || { json: {} }).json || {};
if (!r.SUBMISSION_ID) return [{ json: { found: false, httpStatus: 404, error: 'This review link is not valid.' } }];
return [{ json: {
  found: true, httpStatus: 200,
  submissionId: r.SUBMISSION_ID, kind: r.KIND, status: r.STATUS, title: r.TITLE, teamName: r.TEAM_NAME,
  submitterEmail: r.SUBMITTER_EMAIL, submitterName: r.SUBMITTER_NAME,
  payload: parse(r.PAYLOAD) || {}, naming: parse(r.NAMING), aiReview: parse(r.AI_REVIEW),
  reviewerEmail: r.REVIEWER_EMAIL || '', reviewNote: r.REVIEW_NOTE || '', result: parse(r.RESULT),
  createdAt: r.CREATED_AT, reviewedAt: r.REVIEWED_AT,
  reviewers: String((parse(r.CONFIG) || {}).WEB_REVIEWERS || '').split(/[,;\s]+/).filter(Boolean),
} }];
