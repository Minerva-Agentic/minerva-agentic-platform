// Minerva – <Platform> Operation Runner › Executor Payloads (DEC-38).
// One item per claimed operation: the event the platform's provisioner Lambda receives.
const parse = v => { if (v == null || v === '') return {}; if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (e) { return {}; } };
return $('Load Ready Operations').all().map(i => ({ json: { payload: {
  opId: i.json.OP_ID, platform: i.json.PLATFORM, stage: i.json.ENV_STAGE, action: i.json.ACTION, target: i.json.TARGET,
  spec: parse(i.json.SPEC), requestId: i.json.REQUEST_ID, submissionId: i.json.SUBMISSION_ID,
} } }));
