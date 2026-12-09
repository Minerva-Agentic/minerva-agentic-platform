-- 037_platform_contract.sql
-- GENERATED from n8n/lib/nodes/migration.plan.js (+ n8n/lib/naming.js) by scripts/build_n8n_code.py. Do not edit by hand.
-- Run by the n8n workflow "Minerva – Naming Migration" (t9HIyvUyFSEzpedK) as N8N_SVC / N8N_AGENT_ROLE,
-- which also writes CHANGE_REQUEST and AUDIT_EVENT (and ACCESS_GRANT_LOG for 032). Statements run one by one, in order.
-- Global intake site (DEC-37): REF_TARGET_PLATFORM gets the n8n workflow IDs that preview, set up teams and register products for each warehouse; WEB_SUBMISSION records the chosen warehouse.

-- [037 / ddl]
ALTER TABLE MINERVA_AGENTIC.TEAM_SETUP.REF_TARGET_PLATFORM ADD COLUMN IF NOT EXISTS TEAM_WORKFLOW_ID VARCHAR(40);

-- [037 / ddl]
ALTER TABLE MINERVA_AGENTIC.TEAM_SETUP.REF_TARGET_PLATFORM ADD COLUMN IF NOT EXISTS PRODUCT_WORKFLOW_ID VARCHAR(40);

-- [037 / ddl]
ALTER TABLE MINERVA_AGENTIC.TEAM_SETUP.REF_TARGET_PLATFORM ADD COLUMN IF NOT EXISTS PREVIEW_WORKFLOW_ID VARCHAR(40);

-- [037 / dml]
MERGE INTO MINERVA_AGENTIC.TEAM_SETUP.REF_TARGET_PLATFORM r USING (SELECT column1 AS P, column2 AS TW, column3 AS PW, column4 AS VW, column5 AS X FROM VALUES ('SNOWFLAKE', '33KHOAd4LabyRGV4', 'fOP01ezdzo52p1vv', NULL, 'Team data and compute in the Minerva Snowflake account'), ('AWS', NULL, NULL, 'Rs9JHxI1WHzCHOHX', 'Minerva lakehouse and compute AWS accounts (S3, Glue, Lake Formation, Athena)'), ('DATABRICKS', NULL, NULL, '3lgxNtJtvVLiPSYH', 'Databricks on AWS with Unity Catalog, in the Minerva lakehouse and compute accounts')) s ON r.PLATFORM = s.P WHEN MATCHED THEN UPDATE SET r.TEAM_WORKFLOW_ID = s.TW, r.PRODUCT_WORKFLOW_ID = s.PW, r.PREVIEW_WORKFLOW_ID = s.VW, r.DESCRIPTION = s.X;

-- [037 / ddl]
ALTER TABLE MINERVA_AGENTIC.TEAM_SETUP.WEB_SUBMISSION ADD COLUMN IF NOT EXISTS TARGET_PLATFORM VARCHAR(20) DEFAULT 'SNOWFLAKE';

-- [037 / dml]
UPDATE MINERVA_AGENTIC.TEAM_SETUP.WEB_SUBMISSION SET TARGET_PLATFORM = 'SNOWFLAKE' WHERE TARGET_PLATFORM IS NULL;
