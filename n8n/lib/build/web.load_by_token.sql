SELECT s.SUBMISSION_ID, s.KIND, s.STATUS, s.SUBMITTER_EMAIL, s.SUBMITTER_NAME, s.TEAM_NAME, s.TITLE, s.PAYLOAD, s.NAMING, s.AI_REVIEW,
       s.REVIEWER_EMAIL, s.REVIEW_NOTE, s.RESULT, TO_VARCHAR(s.CREATED_AT) AS CREATED_AT, TO_VARCHAR(s.REVIEWED_AT) AS REVIEWED_AT,
       (SELECT TO_JSON(OBJECT_AGG(CONFIG_KEY, CONFIG_VALUE::VARIANT)) FROM MINERVA_AGENTIC.TEAM_SETUP.MINERVA_CONFIG
          WHERE CONFIG_KEY IN ('WEB_REVIEWERS', 'WEB_BASE_URL', 'TRIAL_MODE')) AS CONFIG
FROM MINERVA_AGENTIC.TEAM_SETUP.WEB_SUBMISSION s
WHERE s.REVIEW_TOKEN = '{{ String((($json.query || {}).token) || (($json.body || {}).token) || '').replace(/[^a-f0-9]/g, '').slice(0, 64) }}'
  AND LENGTH('{{ String((($json.query || {}).token) || (($json.body || {}).token) || '').replace(/[^a-f0-9]/g, '').slice(0, 64) }}') = 48
