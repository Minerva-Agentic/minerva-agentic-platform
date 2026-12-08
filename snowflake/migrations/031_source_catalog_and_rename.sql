-- 031_source_catalog_and_rename.sql
-- GENERATED from n8n/lib/nodes/migration.plan.js (+ n8n/lib/naming.js) by scripts/build_n8n_code.py. Do not edit by hand.
-- Run by the n8n workflow "Minerva – Naming Migration" (t9HIyvUyFSEzpedK) as N8N_SVC / N8N_AGENT_ROLE,
-- which also writes CHANGE_REQUEST and AUDIT_EVENT (and ACCESS_GRANT_LOG for 032). Statements run one by one, in order.
-- Phase 031: source catalog + D-6 persona map. Phase 032: DEC-24 rename of the CORP_EHS sandbox objects (decision C).

-- [031 / ddl]
CREATE TABLE IF NOT EXISTS MINERVA_AGENTIC.TEAM_SETUP.REF_SOURCE_SYSTEM (SRC_SYS_CODE VARCHAR(50) NOT NULL PRIMARY KEY, DISPLAY_NAME VARCHAR(200) NOT NULL, CATEGORY VARCHAR(50) NOT NULL, SOURCE_KIND VARCHAR(10) NOT NULL, ALIASES ARRAY, IS_ACTIVE BOOLEAN DEFAULT TRUE, NOTE VARCHAR(500), UPDATED_AT TIMESTAMP_TZ DEFAULT CURRENT_TIMESTAMP()) COMMENT = 'Minerva source platforms offered at registration; SRC_SYS_CODE is the abbreviation used in LH_ schema names (n8n/lib/naming.js SOURCE_CATALOG)';

-- [031 / dml]
MERGE INTO MINERVA_AGENTIC.TEAM_SETUP.REF_SOURCE_SYSTEM r USING (SELECT column1 AS C, column2 AS D, column3 AS G, column4 AS K, PARSE_JSON(column5)::ARRAY AS A FROM VALUES ('sap', 'SAP ERP (ECC)', 'ERP', 'SYSTEM', '["sap ecc","ecc","sap r3","r3","r/3"]'), ('sap_s4', 'SAP S/4HANA', 'ERP', 'SYSTEM', '["s4","s/4","s4hana","s/4hana","sap s4hana","sap s/4hana"]'), ('sap_bw', 'SAP BW / BW/4HANA', 'ERP', 'SYSTEM', '["bw","bw4hana","sap bw4hana","sap bw/4hana"]'), ('jde', 'Oracle JD Edwards', 'ERP', 'SYSTEM', '["jd edwards","jdedwards","oracle jde"]'), ('oracle_ebs', 'Oracle E-Business Suite', 'ERP', 'SYSTEM', '["ebs","oracle e business suite"]'), ('oracle_erp', 'Oracle Fusion Cloud ERP', 'ERP', 'SYSTEM', '["oracle fusion","fusion","oracle cloud erp"]'), ('d365', 'Microsoft Dynamics 365', 'ERP', 'SYSTEM', '["dynamics","dynamics 365","ms dynamics","dynamics ax","ax","d365 fo"]'), ('infor', 'Infor (M3 / LN)', 'ERP', 'SYSTEM', '["infor m3","m3","infor ln"]'), ('netsuite', 'Oracle NetSuite', 'ERP', 'SYSTEM', '["oracle netsuite"]'), ('sfdc', 'Salesforce', 'CRM / SaaS', 'SYSTEM', '["salesforce","sales force","salesforce com"]'), ('servicenow', 'ServiceNow', 'CRM / SaaS', 'SYSTEM', '["service now"]'), ('workday', 'Workday', 'CRM / SaaS', 'SYSTEM', '[]'), ('sap_sf', 'SAP SuccessFactors', 'CRM / SaaS', 'SYSTEM', '["successfactors","success factors"]'), ('ariba', 'SAP Ariba', 'CRM / SaaS', 'SYSTEM', '["sap ariba"]'), ('coupa', 'Coupa', 'CRM / SaaS', 'SYSTEM', '[]'), ('blue_yonder', 'Blue Yonder (JDA)', 'CRM / SaaS', 'SYSTEM', '["blueyonder","jda"]'), ('pi', 'AVEVA PI (OSIsoft PI historian)', 'Plant / IoT', 'SYSTEM', '["osisoft","osisoft pi","osi pi","aveva pi","pi historian"]'), ('oracle', 'Oracle Database', 'Database', 'SYSTEM', '["oracle db","oracle database"]'), ('sqlserver', 'Microsoft SQL Server / Azure SQL', 'Database', 'SYSTEM', '["sql server","mssql","ms sql","azure sql"]'), ('postgres', 'PostgreSQL', 'Database', 'SYSTEM', '["postgresql"]'), ('mysql', 'MySQL', 'Database', 'SYSTEM', '[]'), ('db2', 'IBM Db2 (incl. AS/400)', 'Database', 'SYSTEM', '["ibm db2","as400","as 400","iseries"]'), ('teradata', 'Teradata', 'Database', 'SYSTEM', '[]'), ('hana', 'SAP HANA (database)', 'Database', 'SYSTEM', '["sap hana"]'), ('snowflake', 'Snowflake (share or other account)', 'Database', 'SYSTEM', '[]'), ('databricks', 'Databricks', 'Database', 'SYSTEM', '[]'), ('mongodb', 'MongoDB', 'Database', 'SYSTEM', '["mongo"]'), ('bigquery', 'Google BigQuery', 'Database', 'SYSTEM', '["big query"]'), ('redshift', 'Amazon Redshift', 'Database', 'SYSTEM', '[]'), ('api', 'REST / SOAP API', 'API / Stream', 'SYSTEM', '["rest","rest api","soap","web service"]'), ('kafka', 'Kafka / event stream', 'API / Stream', 'SYSTEM', '["confluent","event hub","eventhub","event stream"]'), ('edi', 'EDI (X12 / EDIFACT)', 'API / Stream', 'SYSTEM', '["x12","edifact"]'), ('csv', 'CSV file', 'File', 'MANUAL', '["csv file"]'), ('flatfile', 'Flat file (delimited / fixed-width text)', 'File', 'MANUAL', '["flat file","txt","text file","fixed width","delimited"]'), ('excel', 'Excel workbook', 'File', 'MANUAL', '["xlsx","xls","spreadsheet"]'), ('json', 'JSON file', 'File', 'MANUAL', '["json file"]'), ('xml', 'XML file', 'File', 'MANUAL', '["xml file"]'), ('parquet', 'Parquet file', 'File', 'MANUAL', '["parquet file"]'), ('sharepoint', 'SharePoint', 'File', 'MANUAL', '["sharepoint online","spo","share point"]'), ('onedrive', 'OneDrive', 'File', 'MANUAL', '["one drive"]'), ('sftp', 'SFTP / FTP drop', 'File', 'MANUAL', '["ftp","ftps"]'), ('s3', 'Amazon S3', 'File', 'MANUAL', '["aws s3","amazon s3"]'), ('adls', 'Azure Data Lake / Blob Storage', 'File', 'MANUAL', '["azure blob","blob","blob storage","azure data lake"]')) s ON r.SRC_SYS_CODE = s.C WHEN MATCHED THEN UPDATE SET r.DISPLAY_NAME = s.D, r.CATEGORY = s.G, r.SOURCE_KIND = s.K, r.ALIASES = s.A, r.IS_ACTIVE = TRUE, r.UPDATED_AT = CURRENT_TIMESTAMP() WHEN NOT MATCHED THEN INSERT (SRC_SYS_CODE, DISPLAY_NAME, CATEGORY, SOURCE_KIND, ALIASES) VALUES (s.C, s.D, s.G, s.K, s.A);

-- [031 / dml]
UPDATE MINERVA_AGENTIC.TEAM_SETUP.REF_SOURCE_SYSTEM SET IS_ACTIVE = FALSE, UPDATED_AT = CURRENT_TIMESTAMP() WHERE SRC_SYS_CODE NOT IN ('sap', 'sap_s4', 'sap_bw', 'jde', 'oracle_ebs', 'oracle_erp', 'd365', 'infor', 'netsuite', 'sfdc', 'servicenow', 'workday', 'sap_sf', 'ariba', 'coupa', 'blue_yonder', 'pi', 'oracle', 'sqlserver', 'postgres', 'mysql', 'db2', 'teradata', 'hana', 'snowflake', 'databricks', 'mongodb', 'bigquery', 'redshift', 'api', 'kafka', 'edi', 'csv', 'flatfile', 'excel', 'json', 'xml', 'parquet', 'sharepoint', 'onedrive', 'sftp', 's3', 'adls');

-- [031 / dml]
UPDATE MINERVA_AGENTIC.TEAM_SETUP.SOURCE_REGISTRY SET SRC_SYS_NAME = 'sfdc', DISPLAY_NAME = 'Salesforce Incident Management' WHERE SRC_SYS_NAME = 'salesforce' AND NOT EXISTS (SELECT 1 FROM MINERVA_AGENTIC.TEAM_SETUP.SOURCE_REGISTRY x WHERE x.SRC_SYS_NAME = 'sfdc' AND x.SRC_SYS_INSTANCE = MINERVA_AGENTIC.TEAM_SETUP.SOURCE_REGISTRY.SRC_SYS_INSTANCE);

-- [031 / widen]
ALTER TABLE MINERVA_AGENTIC.TEAM_SETUP.REF_ROLE_ACCESS ALTER COLUMN ACCESS_TIER SET DATA TYPE VARCHAR(50);

-- [031 / widen]
ALTER TABLE MINERVA_AGENTIC.TEAM_SETUP.ACCESS_GRANT ALTER COLUMN ACCESS_TIER SET DATA TYPE VARCHAR(50);

-- [031 / dml]
UPDATE MINERVA_AGENTIC.TEAM_SETUP.REF_ROLE_ACCESS SET ACCESS_TIER = IFF(MEMBER_ROLE = 'DATA_ENGINEER', 'DATAENGINEER', 'DATACONSUMER');

-- [032 / ddl]
GRANT ROLE CORP_EHS_OWNER TO ROLE N8N_AGENT_ROLE;

-- [032 / ddl]
ALTER WAREHOUSE IF EXISTS CORP_EHS_WH RENAME TO CORP_EHS_SND_WH;

-- [032 / ddl]
ALTER ROLE IF EXISTS CORP_EHS_READER RENAME TO CORP_EHS_SND_DATACONSUMER;

-- [032 / ddl]
ALTER ROLE IF EXISTS CORP_EHS_ENGINEER RENAME TO CORP_EHS_SND_DATAENGINEER;

-- [032 / retire]
EXECUTE IMMEDIATE $$ DECLARE n INTEGER DEFAULT 0; BEGIN SELECT COALESCE(SUM(ROW_COUNT), 0) INTO :n FROM CORP_EHS_DB.INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA <> 'INFORMATION_SCHEMA'; IF (n = 0) THEN DROP DATABASE CORP_EHS_DB; RETURN 'DROPPED CORP_EHS_DB (empty)'; END IF; RETURN 'KEPT CORP_EHS_DB: ' || n || ' rows'; END; $$;

-- [032 / role]
CREATE ROLE IF NOT EXISTS CORP_EHS_SND_PROCDATAENGINEER COMMENT = 'Proc role: owns corp_ehs snd product databases and CMP_ schemas; service identities only';

-- [032 / role]
CREATE ROLE IF NOT EXISTS CORP_EHS_SND_PROCINGESTIONENGINEER COMMENT = 'Proc role: owns corp_ehs snd LH_ (lakehouse) schemas; ingestion workflow only';

-- [032 / role]
GRANT ROLE CORP_EHS_SND_PROCDATAENGINEER TO ROLE N8N_AGENT_ROLE;

-- [032 / role]
GRANT ROLE CORP_EHS_SND_PROCDATAENGINEER TO ROLE SYSADMIN;

-- [032 / role]
GRANT ROLE CORP_EHS_SND_PROCINGESTIONENGINEER TO ROLE N8N_AGENT_ROLE;

-- [032 / role]
GRANT ROLE CORP_EHS_SND_PROCINGESTIONENGINEER TO ROLE SYSADMIN;

-- [032 / role]
CREATE ROLE IF NOT EXISTS CORP_EHS_SND_DATACONSUMER COMMENT = 'Persona role: corp_ehs snd data consumers (read CMP_ schemas)';

-- [032 / role]
CREATE ROLE IF NOT EXISTS CORP_EHS_SND_DATAENGINEER COMMENT = 'Persona role: corp_ehs snd data engineers (read only)';

-- [032 / role]
GRANT ROLE CORP_EHS_SND_DATACONSUMER TO ROLE CORP_EHS_SND_DATAENGINEER;

-- [032 / role]
GRANT ROLE CORP_EHS_SND_DATAENGINEER TO ROLE SYSADMIN;

-- [032 / warehouse]
CREATE WAREHOUSE IF NOT EXISTS CORP_EHS_SND_WH WITH WAREHOUSE_SIZE = 'XSMALL' AUTO_SUSPEND = 60 AUTO_RESUME = TRUE INITIALLY_SUSPENDED = TRUE COMMENT = 'Minerva snd warehouse for corp_ehs';

-- [032 / warehouse]
ALTER WAREHOUSE CORP_EHS_SND_WH SET WAREHOUSE_SIZE = 'XSMALL' AUTO_SUSPEND = 60;

-- [032 / warehouse]
GRANT USAGE ON WAREHOUSE CORP_EHS_SND_WH TO ROLE CORP_EHS_SND_PROCINGESTIONENGINEER;

-- [032 / warehouse]
GRANT USAGE ON WAREHOUSE CORP_EHS_SND_WH TO ROLE CORP_EHS_SND_DATACONSUMER;

-- [032 / warehouse]
GRANT OWNERSHIP ON WAREHOUSE CORP_EHS_SND_WH TO ROLE CORP_EHS_SND_PROCDATAENGINEER COPY CURRENT GRANTS;

-- [032 / user]
ALTER USER IF EXISTS "JAMAAL_SMITH@CARGILL.COM" SET DEFAULT_ROLE = CORP_EHS_SND_DATACONSUMER DEFAULT_WAREHOUSE = CORP_EHS_SND_WH;

-- [032 / user]
ALTER USER IF EXISTS "JAMAAL_SMITH@CARGILL.COM" UNSET DEFAULT_NAMESPACE;

-- [032 / user]
ALTER USER IF EXISTS "JDSMITHWES@PROTONMAIL.COM" SET DEFAULT_ROLE = CORP_EHS_SND_DATACONSUMER DEFAULT_WAREHOUSE = CORP_EHS_SND_WH;

-- [032 / user]
ALTER USER IF EXISTS "JDSMITHWES@PROTONMAIL.COM" UNSET DEFAULT_NAMESPACE;

-- [032 / retire]
REVOKE ROLE CORP_EHS_OWNER FROM USER "JAMAAL_SMITH@CARGILL.COM";

-- [032 / retire]
DROP ROLE IF EXISTS CORP_EHS_OWNER;

-- [032 / record]
UPDATE MINERVA_AGENTIC.TEAM_SETUP.ACCESS_GRANT SET IS_ACTIVE = FALSE, STATUS = 'REVOKED', LAST_ERROR = 'Retired by DEC-24 rename: humans own nothing', UPDATED_AT = CURRENT_TIMESTAMP() WHERE SNOWFLAKE_ROLE = 'CORP_EHS_OWNER';

-- [032 / record]
UPDATE MINERVA_AGENTIC.TEAM_SETUP.ACCESS_GRANT SET SNOWFLAKE_ROLE = 'CORP_EHS_SND_DATACONSUMER', ACCESS_TIER = 'DATACONSUMER', UPDATED_AT = CURRENT_TIMESTAMP() WHERE SNOWFLAKE_ROLE = 'CORP_EHS_READER';

-- [032 / record]
UPDATE MINERVA_AGENTIC.TEAM_SETUP.ACCESS_GRANT SET SNOWFLAKE_ROLE = 'CORP_EHS_SND_DATAENGINEER', ACCESS_TIER = 'DATAENGINEER', UPDATED_AT = CURRENT_TIMESTAMP() WHERE SNOWFLAKE_ROLE = 'CORP_EHS_ENGINEER';
