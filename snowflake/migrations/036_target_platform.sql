-- 036_target_platform.sql
-- GENERATED from n8n/lib/nodes/migration.plan.js (+ n8n/lib/naming.js) by scripts/build_n8n_code.py. Do not edit by hand.
-- Run by the n8n workflow "Minerva – Naming Migration" (t9HIyvUyFSEzpedK) as N8N_SVC / N8N_AGENT_ROLE,
-- which also writes CHANGE_REQUEST and AUDIT_EVENT (and ACCESS_GRANT_LOG for 032). Statements run one by one, in order.
-- Primary warehouse per team (DEC-32): TEAM.TARGET_PLATFORM (default SNOWFLAKE), REF_TARGET_PLATFORM (what the intake site offers) and PLATFORM_ENVIRONMENT (one row per platform and stage, DEC-33). Main workflows act only on SNOWFLAKE teams.

-- [036 / ddl]
ALTER TABLE MINERVA_AGENTIC.TEAM_SETUP.TEAM ADD COLUMN IF NOT EXISTS TARGET_PLATFORM VARCHAR(20) DEFAULT 'SNOWFLAKE';

-- [036 / dml]
UPDATE MINERVA_AGENTIC.TEAM_SETUP.TEAM SET TARGET_PLATFORM = 'SNOWFLAKE' WHERE TARGET_PLATFORM IS NULL;

-- [036 / ddl]
CREATE TABLE IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.REF_TARGET_PLATFORM (PLATFORM VARCHAR(20) NOT NULL PRIMARY KEY, DISPLAY_NAME VARCHAR(100) NOT NULL, IS_AVAILABLE BOOLEAN NOT NULL DEFAULT FALSE, SORT_ORDER NUMBER(3) NOT NULL, DESCRIPTION VARCHAR(500)) COMMENT = 'Primary warehouses a team can choose (DEC-32). IS_AVAILABLE controls what the intake site offers.';

-- [036 / dml]
MERGE INTO MINERVA_AGENTIC.TEAM_SETUP.REF_TARGET_PLATFORM r USING (SELECT column1 AS P, column2 AS D, column3 AS A, column4 AS O, column5 AS X FROM VALUES ('SNOWFLAKE', 'Snowflake', TRUE, 1, 'Team data and compute in the Minerva Snowflake account'), ('AWS', 'AWS', FALSE, 2, 'Minerva lakehouse and compute AWS accounts (S3, Glue, Lake Formation, Athena, SageMaker Unified Studio)'), ('DATABRICKS', 'Databricks', FALSE, 3, 'Databricks on AWS with Unity Catalog (coming soon)')) s ON r.PLATFORM = s.P WHEN MATCHED THEN UPDATE SET r.DISPLAY_NAME = s.D, r.SORT_ORDER = s.O, r.DESCRIPTION = s.X WHEN NOT MATCHED THEN INSERT (PLATFORM, DISPLAY_NAME, IS_AVAILABLE, SORT_ORDER, DESCRIPTION) VALUES (s.P, s.D, s.A, s.O, s.X);

-- [036 / ddl]
CREATE TABLE IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.PLATFORM_ENVIRONMENT (PLATFORM VARCHAR(20) NOT NULL, ENV_STAGE VARCHAR(10) NOT NULL, DATA_ENV VARCHAR(5) NOT NULL, PLAT_ENV VARCHAR(5) NOT NULL, STATUS VARCHAR(20) NOT NULL, DEPLOY_COMMIT_SHA VARCHAR(40), BUILD_ID VARCHAR(300), CHANGE_ID VARCHAR(36), DEPLOYED_AT TIMESTAMP_NTZ, UPDATED_AT TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP(), NOTES VARCHAR(1000), PRIMARY KEY (PLATFORM, ENV_STAGE)) COMMENT = 'One row per platform and stage (DEC-33). STATUS: READY, NOT_DEPLOYED, DEPLOYING, FAILED, NOT_AVAILABLE. AWS UAT/PROD are built on the first promotion into them.';

-- [036 / dml]
MERGE INTO MINERVA_AGENTIC.TEAM_SETUP.PLATFORM_ENVIRONMENT r USING (SELECT column1 AS P, column2 AS S, column3 AS D, column4 AS E, column5 AS T, column6 AS N FROM VALUES ('SNOWFLAKE', 'SBX', 'snd', 'snd', 'READY', 'Objects are created per team and product when they reach this stage'), ('AWS', 'SBX', 'snd', 'snd', 'NOT_DEPLOYED', 'Built at setup (infra/aws/envs/snd)'), ('DATABRICKS', 'SBX', 'snd', 'snd', 'NOT_AVAILABLE', 'Not built yet'), ('SNOWFLAKE', 'DEV', 'dev', 'dev', 'READY', 'Objects are created per team and product when they reach this stage'), ('AWS', 'DEV', 'dev', 'dev', 'NOT_DEPLOYED', 'Built at setup (infra/aws/envs/dev)'), ('DATABRICKS', 'DEV', 'dev', 'dev', 'NOT_AVAILABLE', 'Not built yet'), ('SNOWFLAKE', 'UAT', 'qa', 'qa', 'READY', 'Objects are created per team and product when they reach this stage'), ('AWS', 'UAT', 'qa', 'dev', 'NOT_DEPLOYED', 'Built by CodeBuild minerva-env-deploy on the first promotion into this stage'), ('DATABRICKS', 'UAT', 'qa', 'dev', 'NOT_AVAILABLE', 'Not built yet'), ('SNOWFLAKE', 'PROD', 'prd', 'prd', 'READY', 'Objects are created per team and product when they reach this stage'), ('AWS', 'PROD', 'prd', 'prd', 'NOT_DEPLOYED', 'Built by CodeBuild minerva-env-deploy on the first promotion into this stage'), ('DATABRICKS', 'PROD', 'prd', 'prd', 'NOT_AVAILABLE', 'Not built yet')) s ON r.PLATFORM = s.P AND r.ENV_STAGE = s.S WHEN NOT MATCHED THEN INSERT (PLATFORM, ENV_STAGE, DATA_ENV, PLAT_ENV, STATUS, NOTES) VALUES (s.P, s.S, s.D, s.E, s.T, s.N);

-- [036 / dml]
MERGE INTO MINERVA_AGENTIC.TEAM_SETUP.REF_CHANGE_ACTIVITY r USING (SELECT column1 AS E, column2 AS A, column3 AS C, column4 AS K, column5 AS R, column6 AS W, column7 AS D FROM VALUES ('TEAM_PLATFORM_SET', 'TEAM_UPDATE', 'TEAM', 'STANDARD', 'LOW', FALSE, 'Team primary warehouse set'), ('ENV_DEPLOYED', 'ENV_DEPLOY', 'PLATFORM', 'NORMAL', 'MEDIUM', TRUE, 'Platform environment built'), ('ENV_DEPLOY_FAILED', 'ENV_DEPLOY', 'PLATFORM', 'NORMAL', 'MEDIUM', TRUE, 'Platform environment build failed'), ('AWS_RESOURCE_CHANGED', 'AWS_CHANGE', 'PLATFORM', 'STANDARD', 'LOW', FALSE, 'AWS resource changed (from CloudTrail)')) s ON r.EVENT_TYPE = s.E WHEN MATCHED THEN UPDATE SET r.ACTIVITY = s.A, r.CI_TYPE = s.C, r.CHANGE_TYPE = s.K, r.RISK = s.R, r.LOGGED_BY_WORKFLOW = s.W, r.DESCRIPTION = s.D WHEN NOT MATCHED THEN INSERT (EVENT_TYPE, ACTIVITY, CI_TYPE, CHANGE_TYPE, RISK, LOGGED_BY_WORKFLOW, DESCRIPTION) VALUES (s.E, s.A, s.C, s.K, s.R, s.W, s.D);
