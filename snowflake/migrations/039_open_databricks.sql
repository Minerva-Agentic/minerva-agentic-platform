-- 039_open_databricks.sql
-- GENERATED from n8n/lib/nodes/migration.plan.js (+ n8n/lib/naming.js) by scripts/build_n8n_code.py. Do not edit by hand.
-- Run by the n8n workflow "Minerva – Naming Migration" (t9HIyvUyFSEzpedK) as N8N_SVC / N8N_AGENT_ROLE,
-- which also writes CHANGE_REQUEST and AUDIT_EVENT (and ACCESS_GRANT_LOG for 032). Statements run one by one, in order.
-- Open Databricks for intake requests (DEC-40): the site accepts it as a primary warehouse and approvals hand off to the Databricks Provisioner. Work waits in PLATFORM_OPERATION until the Databricks sandbox is READY and its runner is on.

-- [039 / dml]
UPDATE MINERVA_AGENTIC.TEAM_SETUP.REF_TARGET_PLATFORM SET IS_AVAILABLE = TRUE WHERE PLATFORM = 'DATABRICKS' AND TEAM_WORKFLOW_ID IS NOT NULL AND PRODUCT_WORKFLOW_ID IS NOT NULL;
