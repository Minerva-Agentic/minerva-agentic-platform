-- Minerva naming (DEC-24) and per-product databases (DEC-25). Run by the
-- "Minerva – Product Naming Setup" workflow as N8N_SVC / N8N_AGENT_ROLE.
-- Idempotent: safe to re-run.

-- 1. Registration inputs and the generated names on DATA_PRODUCT.
ALTER TABLE MINERVA_AGENTIC.TEAM_SETUP.DATA_PRODUCT ADD COLUMN IF NOT EXISTS
  OWNING_ENTITY VARCHAR(100),          -- lowercase token; defaults to the team
  OWNING_ENTITY_LEVEL VARCHAR(20),     -- SUBGROUP (team) | FUNCTION (area)
  DATA_LAYERS ARRAY,                   -- subset of curated, serving, internal
  SERVING_PURPOSE VARCHAR(50),         -- required when serving is a layer
  SOURCES_UNKNOWN BOOLEAN,             -- requestor did not know the sources yet
  SOURCE_IDS ARRAY,                    -- SOURCE_REGISTRY.SOURCE_ID values
  RESOLVED_NAMES VARIANT;              -- every object name per environment (n8n/lib/naming.js)

-- 2. Source systems: system + instance, unique together. Instance '' when none.
CREATE TABLE IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.SOURCE_REGISTRY (
  SOURCE_ID VARCHAR(36) NOT NULL DEFAULT UUID_STRING() PRIMARY KEY,
  SRC_SYS_NAME VARCHAR(100) NOT NULL,          -- e.g. sap, salesforce
  SRC_SYS_INSTANCE VARCHAR(100) NOT NULL DEFAULT '',  -- e.g. tc2, incident_management
  IS_CDP BOOLEAN DEFAULT FALSE,
  SOURCE_KIND VARCHAR(10) DEFAULT 'SYSTEM',    -- SYSTEM | MANUAL (SharePoint/Excel, I-06)
  DISPLAY_NAME VARCHAR(300),
  STATUS VARCHAR(20) DEFAULT 'PROPOSED',       -- PROPOSED (from a registration) | REGISTERED
  PROPOSED_BY VARCHAR(320), PROPOSED_FOR_PRODUCT VARCHAR(36),
  CONFIRMED_BY VARCHAR(320), CONFIRMED_AT TIMESTAMP_TZ,
  CREATED_AT TIMESTAMP_TZ DEFAULT CURRENT_TIMESTAMP(),
  UNIQUE (SRC_SYS_NAME, SRC_SYS_INSTANCE)       -- not enforced by Snowflake; writers MERGE on it
);

-- 3. Seed (D-10: seed by hand). The two examples Jamaal gave.
MERGE INTO MINERVA_AGENTIC.TEAM_SETUP.SOURCE_REGISTRY r
USING (SELECT 'sap' N, 'tc2' I, 'SAP TC2' D UNION ALL SELECT 'salesforce', 'incident_management', 'Salesforce Incident Management') s
ON r.SRC_SYS_NAME = s.N AND r.SRC_SYS_INSTANCE = s.I
WHEN NOT MATCHED THEN INSERT (SRC_SYS_NAME, SRC_SYS_INSTANCE, IS_CDP, SOURCE_KIND, DISPLAY_NAME, STATUS, PROPOSED_BY, CONFIRMED_BY, CONFIRMED_AT)
VALUES (s.N, s.I, FALSE, 'SYSTEM', s.D, 'REGISTERED', 'seed (030_product_naming)', 'jamaal_smith@cargill.com', CURRENT_TIMESTAMP());

-- 4. Naming view for people and the posture checks.
CREATE OR REPLACE VIEW MINERVA_AGENTIC.TEAM_SETUP.V_PRODUCT_NAMES AS
SELECT t.TEAM_NAME, p.PRODUCT_NAME, p.DISPLAY_NAME, p.OWNING_ENTITY, p.OWNING_ENTITY_LEVEL, p.SHORT_NAME,
       p.DATA_LAYERS, p.SERVING_PURPOSE, p.SOURCES_UNKNOWN, p.ENV_STAGE,
       p.RESOLVED_NAMES:environments:SBX:database::STRING  AS SND_DATABASE,
       p.RESOLVED_NAMES:environments:DEV:database::STRING  AS DEV_DATABASE,
       p.RESOLVED_NAMES:environments:UAT:database::STRING  AS QA_DATABASE,
       p.RESOLVED_NAMES:environments:PROD:database::STRING AS PRD_DATABASE,
       ARRAY_SIZE(p.RESOLVED_NAMES:environments:SBX:schemas) AS SCHEMA_COUNT,
       p.PROVISIONED_AT, p.PRODUCT_ID
FROM MINERVA_AGENTIC.TEAM_SETUP.DATA_PRODUCT p
JOIN MINERVA_AGENTIC.TEAM_SETUP.TEAM t ON t.TEAM_ID = p.TEAM_ID
WHERE p.IS_ACTIVE;

-- 5. Object tags (replace Minerva's auto-propagated tags). Needs Enterprise
--    edition; the setup workflow continues if these fail.
CREATE TAG IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.OWNING_ENTITY COMMENT = 'Minerva owning entity (DEC-24)';
CREATE TAG IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.PRODUCT_NAME COMMENT = 'Minerva data product name (DEC-24)';
CREATE TAG IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.SUBGROUP COMMENT = 'Minerva enterprise function subgroup';
CREATE TAG IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.ENV ALLOWED_VALUES 'snd', 'dev', 'qa', 'prd' COMMENT = 'Minerva environment token (DEC-24)';
CREATE TAG IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.DATA_LAYER ALLOWED_VALUES 'raw', 'raw_serving', 'curated', 'serving', 'internal' COMMENT = 'Minerva data layer';
CREATE TAG IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.SRC_SYS_NAME COMMENT = 'Source system name';
CREATE TAG IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.SRC_SYS_INSTANCE COMMENT = 'Source system instance';
CREATE TAG IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.CDP ALLOWED_VALUES 'true', 'false' COMMENT = 'Data originates from CDP';
