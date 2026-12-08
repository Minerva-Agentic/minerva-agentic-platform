// Minerva – Naming Migration › Migration SQL
// 031: source catalog (REF_SOURCE_SYSTEM, from SOURCE_CATALOG), D-6 persona map.
// 034: WEB_SUBMISSION + WEB_REVIEWERS / WEB_BASE_URL config (DEC-30).
// 033: owning-entity list (DEC-28): REF_OWNING_ENTITY + V_OWNING_ENTITY.
// 032: DEC-24 rename of the legacy CORP_EHS sandbox objects (decision C):
//   CORP_EHS_WH -> CORP_EHS_SND_WH, CORP_EHS_READER -> CORP_EHS_SND_DATACONSUMER,
//   CORP_EHS_ENGINEER -> CORP_EHS_SND_DATAENGINEER, CORP_EHS_OWNER retired
//   (humans own nothing), CORP_EHS_DB dropped only if it holds no rows.
// Renaming a role keeps its grants to users. Runs as N8N_SVC (Proc identity).
/*@naming*/

const T = 'MINERVA_AGENTIC.TEAM_SETUP.';
const q = v => "'" + String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
const out = [];
const add = (phase, kind, sql) => out.push({ json: { step: out.length + 1, phase, kind, sql } });

// ---- 031 source catalog + persona map
add('031', 'ddl', 'CREATE TABLE IF NOT EXISTS ' + T + "REF_SOURCE_SYSTEM (SRC_SYS_CODE VARCHAR(50) NOT NULL PRIMARY KEY, DISPLAY_NAME VARCHAR(200) NOT NULL, CATEGORY VARCHAR(50) NOT NULL, SOURCE_KIND VARCHAR(10) NOT NULL, ALIASES ARRAY, IS_ACTIVE BOOLEAN DEFAULT TRUE, NOTE VARCHAR(500), UPDATED_AT TIMESTAMP_TZ DEFAULT CURRENT_TIMESTAMP()) COMMENT = 'Minerva source platforms offered at registration; SRC_SYS_CODE is the abbreviation used in LH_ schema names (n8n/lib/naming.js SOURCE_CATALOG)'");
const rows = SOURCE_CATALOG.map(c => '(' + [c[0], c[1], c[2], c[3] === 'FILE' ? 'MANUAL' : 'SYSTEM'].map(q).join(', ') + ', ' + q(JSON.stringify(c[4])) + ')');
add('031', 'dml', 'MERGE INTO ' + T + 'REF_SOURCE_SYSTEM r USING (SELECT column1 AS C, column2 AS D, column3 AS G, column4 AS K, PARSE_JSON(column5)::ARRAY AS A FROM VALUES ' + rows.join(', ') + ') s ON r.SRC_SYS_CODE = s.C WHEN MATCHED THEN UPDATE SET r.DISPLAY_NAME = s.D, r.CATEGORY = s.G, r.SOURCE_KIND = s.K, r.ALIASES = s.A, r.IS_ACTIVE = TRUE, r.UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (SRC_SYS_CODE, DISPLAY_NAME, CATEGORY, SOURCE_KIND, ALIASES) VALUES (s.C, s.D, s.G, s.K, s.A)');
add('031', 'dml', 'UPDATE ' + T + "REF_SOURCE_SYSTEM SET IS_ACTIVE = FALSE, UPDATED_AT = CURRENT_TIMESTAMP() WHERE SRC_SYS_CODE NOT IN (" + SOURCE_CATALOG.map(c => q(c[0])).join(', ') + ')');
add('031', 'dml', 'UPDATE ' + T + "SOURCE_REGISTRY SET SRC_SYS_NAME = 'sfdc', DISPLAY_NAME = 'Salesforce Incident Management' WHERE SRC_SYS_NAME = 'salesforce' AND NOT EXISTS (SELECT 1 FROM " + T + "SOURCE_REGISTRY x WHERE x.SRC_SYS_NAME = 'sfdc' AND x.SRC_SYS_INSTANCE = " + T + 'SOURCE_REGISTRY.SRC_SYS_INSTANCE)');
add('031', 'widen', 'ALTER TABLE ' + T + 'REF_ROLE_ACCESS ALTER COLUMN ACCESS_TIER SET DATA TYPE VARCHAR(50)');
add('031', 'widen', 'ALTER TABLE ' + T + 'ACCESS_GRANT ALTER COLUMN ACCESS_TIER SET DATA TYPE VARCHAR(50)');
add('031', 'dml', 'UPDATE ' + T + "REF_ROLE_ACCESS SET ACCESS_TIER = IFF(MEMBER_ROLE = 'DATA_ENGINEER', 'DATAENGINEER', 'DATACONSUMER')");

// ---- 032 rename CORP_EHS (sandbox)
const team = resolveTeamNames('CORP_EHS', 'SBX');
const R = team.roles;
add('032', 'ddl', 'GRANT ROLE CORP_EHS_OWNER TO ROLE N8N_AGENT_ROLE');
add('032', 'ddl', 'ALTER WAREHOUSE IF EXISTS CORP_EHS_WH RENAME TO ' + team.warehouse.name);
add('032', 'ddl', 'ALTER ROLE IF EXISTS CORP_EHS_READER RENAME TO ' + R.dataConsumer);
add('032', 'ddl', 'ALTER ROLE IF EXISTS CORP_EHS_ENGINEER RENAME TO ' + R.dataEngineer);
add('032', 'retire', "EXECUTE IMMEDIATE $$ DECLARE n INTEGER DEFAULT 0; BEGIN SELECT COALESCE(SUM(ROW_COUNT), 0) INTO :n FROM CORP_EHS_DB.INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA <> 'INFORMATION_SCHEMA'; IF (n = 0) THEN DROP DATABASE CORP_EHS_DB; RETURN 'DROPPED CORP_EHS_DB (empty)'; END IF; RETURN 'KEPT CORP_EHS_DB: ' || n || ' rows'; END; $$");
for (const d of buildTeamDdl(team)) add('032', d.kind, d.sql);
for (const u of ['JAMAAL_SMITH@CARGILL.COM', 'JDSMITHWES@PROTONMAIL.COM']) {
  add('032', 'user', 'ALTER USER IF EXISTS "' + u + '" SET DEFAULT_ROLE = ' + R.dataConsumer + ' DEFAULT_WAREHOUSE = ' + team.warehouse.name);
  add('032', 'user', 'ALTER USER IF EXISTS "' + u + '" UNSET DEFAULT_NAMESPACE');
}
add('032', 'retire', 'REVOKE ROLE CORP_EHS_OWNER FROM USER "JAMAAL_SMITH@CARGILL.COM"');
add('032', 'retire', 'DROP ROLE IF EXISTS CORP_EHS_OWNER');
add('032', 'record', 'UPDATE ' + T + "ACCESS_GRANT SET IS_ACTIVE = FALSE, STATUS = 'REVOKED', LAST_ERROR = 'Retired by DEC-24 rename: humans own nothing', UPDATED_AT = CURRENT_TIMESTAMP() WHERE SNOWFLAKE_ROLE = 'CORP_EHS_OWNER'");
add('032', 'record', 'UPDATE ' + T + "ACCESS_GRANT SET SNOWFLAKE_ROLE = '" + R.dataConsumer + "', ACCESS_TIER = 'DATACONSUMER', UPDATED_AT = CURRENT_TIMESTAMP() WHERE SNOWFLAKE_ROLE = 'CORP_EHS_READER'");
add('032', 'record', 'UPDATE ' + T + "ACCESS_GRANT SET SNOWFLAKE_ROLE = '" + R.dataEngineer + "', ACCESS_TIER = 'DATAENGINEER', UPDATED_AT = CURRENT_TIMESTAMP() WHERE SNOWFLAKE_ROLE = 'CORP_EHS_ENGINEER'");
// ---- 033 owning-entity list (DEC-28)
add('033', 'ddl', 'CREATE TABLE IF NOT EXISTS ' + T + "REF_OWNING_ENTITY (ENTITY_CODE VARCHAR(100) NOT NULL PRIMARY KEY, DISPLAY_NAME VARCHAR(200) NOT NULL, ENTITY_LEVEL VARCHAR(20) NOT NULL, PARENT_CODE VARCHAR(100), ALIASES ARRAY, IS_ACTIVE BOOLEAN DEFAULT TRUE, SOURCE VARCHAR(30) DEFAULT 'STEWARD', NOTE VARCHAR(500), UPDATED_AT TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP()) COMMENT = 'Owning entities (DEC-28): ENTERPRISE > FUNCTION > SUBGROUP. Teams are added as SUBGROUP by V_OWNING_ENTITY; add FUNCTION rows here and set a subgroup row PARENT_CODE to place a team under one.'");
const ents = Object.keys(AREA_NAMES).map(a => '(' + [a, AREA_NAMES[a], 'ENTERPRISE'].map(q).join(', ') + ', ' + q(JSON.stringify([tok(AREA_NAMES[a])])) + ')');
add('033', 'dml', 'MERGE INTO ' + T + 'REF_OWNING_ENTITY r USING (SELECT column1 AS C, column2 AS D, column3 AS L, PARSE_JSON(column4)::ARRAY AS A FROM VALUES ' + ents.join(', ') + ") s ON r.ENTITY_CODE = s.C WHEN MATCHED THEN UPDATE SET r.DISPLAY_NAME = s.D, r.ENTITY_LEVEL = s.L, r.ALIASES = s.A, r.UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (ENTITY_CODE, DISPLAY_NAME, ENTITY_LEVEL, PARENT_CODE, ALIASES, SOURCE) VALUES (s.C, s.D, s.L, NULL, s.A, 'SEED')");
add('033', 'ddl', 'CREATE OR REPLACE VIEW ' + T + 'V_OWNING_ENTITY AS SELECT ENTITY_CODE, DISPLAY_NAME, ENTITY_LEVEL, PARENT_CODE, ALIASES, SOURCE FROM ' + T + 'REF_OWNING_ENTITY WHERE IS_ACTIVE '
  + "UNION ALL SELECT LOWER(t.TEAM_NAME), COALESCE(NULLIF(t.SUBGROUP, ''), t.TEAM_NAME), 'SUBGROUP', LOWER(t.AREA_CODE), ARRAY_CONSTRUCT(TRIM(LOWER(REGEXP_REPLACE(REPLACE(t.SUBGROUP, '&', ' and '), '[^A-Za-z0-9]+', '_')), '_')), 'TEAM' FROM " + T + 'TEAM t WHERE t.IS_ACTIVE AND NOT EXISTS (SELECT 1 FROM ' + T + 'REF_OWNING_ENTITY r WHERE r.ENTITY_CODE = LOWER(t.TEAM_NAME))');
add('033', 'dml', 'UPDATE ' + T + "DATA_PRODUCT SET OWNING_ENTITY_LEVEL = 'ENTERPRISE' WHERE OWNING_ENTITY_LEVEL = 'FUNCTION' AND OWNING_ENTITY IN (" + Object.keys(AREA_NAMES).map(q).join(', ') + ')');

// ---- 034 public intake site (DEC-30): web submissions wait for a human reviewer
add('034', 'ddl', 'CREATE TABLE IF NOT EXISTS ' + T + "WEB_SUBMISSION (SUBMISSION_ID VARCHAR(36) NOT NULL PRIMARY KEY, KIND VARCHAR(10) NOT NULL, STATUS VARCHAR(20) NOT NULL, SUBMITTER_EMAIL VARCHAR(200), SUBMITTER_NAME VARCHAR(120), TEAM_NAME VARCHAR(100), TITLE VARCHAR(200), PAYLOAD VARIANT, NAMING VARIANT, AI_REVIEW VARIANT, REVIEW_TOKEN VARCHAR(100), REVIEWER_EMAIL VARCHAR(200), REVIEW_NOTE VARCHAR(2000), RESULT VARIANT, CLIENT_IP VARCHAR(64), USER_AGENT VARCHAR(300), CREATED_AT TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP(), REVIEWED_AT TIMESTAMP_NTZ, UPDATED_AT TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP()) COMMENT = 'Requests from the public intake site (DEC-30). PENDING_REVIEW until a WEB_REVIEWERS member approves (runs Save Team / Register Data Product) or rejects.'");
add('034', 'dml', 'MERGE INTO ' + T + "MINERVA_CONFIG t USING (SELECT * FROM VALUES ('WEB_REVIEWERS', 'jamaal_smith@cargill.com, jdsmithwes@protonmail.com'), ('WEB_BASE_URL', 'https://dephox829dd3d.cloudfront.net')) s(K, V) ON t.CONFIG_KEY = s.K WHEN MATCHED THEN UPDATE SET CONFIG_VALUE = s.V, UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (CONFIG_KEY, CONFIG_VALUE) VALUES (s.K, s.V)");

// 031/032 were applied 2026-12-07 (executions 128 and 130; change a0058b40-52e4-4efa-a797-2342e638ac6c).
// 032's retire and rename steps are not re-runnable, so inside n8n only the newest phase runs.
// The generated .sql files keep every step.
const APPLIED = typeof $input === 'undefined' ? [] : ['031', '032', '033'];
return out.filter(i => !APPLIED.includes(i.json.phase)).map((i, n) => ({ json: { ...i.json, step: n + 1 } }));
