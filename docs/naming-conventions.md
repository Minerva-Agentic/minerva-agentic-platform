# Minerva Naming Conventions — Snowflake Translation

**Date:** 2026-12-07 · **Status:** Decided (DEC-24, DEC-25); built for registration and SND (see §10)
**Source reviewed:** Minerva Central "New Naming Convention (Multi Account)" (SharePoint page, printed to PDF 2026-12-07).
**Related:** `product-intake-design.md` (registration questions), `policy-rules.md` (AC-10, M-01), `environments.md`, `org-changes.md` (OC-23).

---

## 0. Source caveats

- The PDF clips the wide convention tables at the right edge. Every pattern ends mid-string (e.g. `[OWNING_ENTITY]_[PRODUCT_NAME]_<DA…`). Patterns below mark the unseen tail with `…`. **Get the full table text from SharePoint** to close this (gap in `decisions-and-handoff.md`).
- These sections were collapsed when printed and are unread: Resource Policy Template, Glue Crawler, Glue Connections, Data Federation, Resource Link, Athena Workgroup, Glue Usage Profile, SageMaker Unified Studio (role/project, project profile, domain units), Secrets Manager, Security Group.
- Notation from the source: `[ ]` mandatory, `< >` optional.
- `DATA_PRODUCT_TEAM` and `PIIPRODUCT` are marked *under design, not for use*. We do not collect or use them.

---

## 1. Why the Snowflake version is smaller

Minerva's convention names objects across many AWS accounts (lakehouse `lh1`, compute `cmp1..4`, per environment). This platform runs in **one Snowflake account** (DEC-02), so most of those infrastructure objects have no equivalent and need no naming rule.

| Minerva object (AWS) | Snowflake equivalent | Naming rule here? |
|---|---|---|
| Lakehouse vs compute accounts, `AWS_ACCT_ABBR` (`dev-lh1`, `prd-cmp2`…) | `LH_` / `CMP_` schema groups inside each product database, separated by Proc ownership (§4) | Prefix only; no account token |
| Glue database (raw, raw_serving, curated, serving, internal) | **Schema** in the product database | **Yes (core)** |
| S3 buckets; S3 data prefixes | Snowflake-managed storage | **No** |
| S3 prefixes for scripts, logs, Athena components | Git area repo (`models/`), `QUERY_HISTORY` / event tables | **No** |
| Glue crawler + crawler IAM roles | `INFORMATION_SCHEMA`; no crawler | **No** |
| IAM Proc roles (`ProcDataEngineer`, `ProcIngestionEngineer`, …) | Snowflake `_PROC…` roles, granted only to `N8N_AGENT_ROLE` | **Yes** |
| Snowflake catalog federation roles | Not needed — same account, role grants | **No** |
| Athena workgroup (+ `WG_PURPOSE`) | Warehouse | **Yes**, only for a dedicated serving warehouse |
| Glue usage profile, `T-SIZE` | Warehouse size (a setting, not a name token) | **No** (value recorded) |
| SageMaker Unified Studio project / profile / domain units, `PERSONA` | Product database + persona roles | Persona only, as a role suffix |
| Secrets Manager, security groups | n8n credentials, Snowflake network policy | **No** |
| Auto-propagated tags ("Eligible Tags") | **Snowflake object tags** in `MINERVA_AGENTIC.TEAM_SETUP` | **Yes**, applied by the agent |
| `ENV` (Git branch for scripts), `ENGINE`, `OBJ_SUFFIX` | Git branches; one engine; no crawler collisions | **No** |

---

## 2. Naming contributors kept

| Contributor | Meaning | Values / rule | Registration bucket |
|---|---|---|---|
| `OWNING_ENTITY` | Smallest accountable group owning the data (Enterprise, Function, Subgroup) | Lowercase code from the owning-entity list (`V_OWNING_ENTITY`, DEC-28); defaults to the team (`corp_ehs`). The data owner may choose an entity above the team (a function, or the enterprise, e.g. `corp`). | INFER → CONFIRM (menu) |
| `PRODUCT_NAME` | Standardized data product name | Lowercase `[a-z][a-z0-9_]*`; no env words, no owning-entity repeat. Same value as `SHORT_NAME`. | INFER → CONFIRM |
| `DATA_LAYER` | Minerva layer | `curated`, `serving`, `internal` (products); `raw`, `raw_serving` (sources). A product may have several. | INFER → CONFIRM |
| `PURPOSE` | Why a serving schema/warehouse exists | Short lowercase token, e.g. `reporting` | **ASK**, only if `serving` is a layer |
| `SRC_SYS_NAME` | Standardized source system name | Lowercase, e.g. `sap`, `salesforce`, `concur` | **ASK** (Q5), matched to `SOURCE_REGISTRY` |
| `SRC_SYS_INSTANCE` | Sub-instance of the source (optional) | Lowercase, e.g. `tc2`, `incident_management` | **ASK** (Q5), matched to `SOURCE_REGISTRY` |
| `CDP` | Data originates from CDP | Boolean → `cdp` token when true | LOOKUP from `SOURCE_REGISTRY`, else INFER → CONFIRM |
| `SUBGROUP` | Minerva Enterprise Function Subgroup | Must be in the Minerva abbreviations list (`REF_SUBGROUP_ABBR`) | LOOKUP (team) |
| `ENV` | Environment (replaces `PLAT_ENV` + `DATA_ENV`, see §3) | `snd`, `dev`, `qa`, `prd` | DERIVE (stage) |
| `PERSONA` / `ROLE_NAME` | Role suffix | Persona matrix; Minerva Proc role names | DERIVE |

**Instance rendering.** The source gives `sap_tc1` and `sap_tcf` as instance examples, i.e. name and instance rendered together. We store them separately (`sap` + `tc2`) and render `[SRC_SYS_NAME]_[SRC_SYS_INSTANCE]` → `sap_tc2`, `salesforce_incident_management`.

---

## 3. Environment token

Minerva needs both `PLAT_ENV` (where it's hosted: `dev`/`prd`) and `DATA_ENV` (data stage: `dev`/`qa`/`stg`/`prd`) because a dev and a prod *account* can hold identically named databases. Here every database name carries the environment, so names cannot collide and one `ENV` token is enough. Values use Minerva's own tokens (decision A):

| Platform stage | `ENV` token |
|---|---|
| SBX | `snd` (from the account abbreviation list) |
| DEV | `dev` |
| UAT | `qa` |
| PROD | `prd` |

The stage names SBX/DEV/UAT/PROD stay in `ENV_STAGE` and the docs; only object names use the tokens.

---

## 4. Snowflake patterns (DEC-24, DEC-25)

Canonical values are stored lowercase; Snowflake renders unquoted identifiers in uppercase.

### 4.1 One database per data product per environment

Snowflake has no sub-schemas (account → database → schema → object). The Minerva lakehouse and compute accounts are reproduced **inside each product database** as two groups of schemas, marked by an `LH_` or `CMP_` prefix and separated by ownership.

```
CORP_EHS_INCIDENTS_SND                          database: [OWNING_ENTITY]_[PRODUCT_NAME]_[ENV]
├── LH_SAP_TC2                                  lakehouse · raw          (one per source)
├── LH_SAP_TC2_RAW_SERVING                      lakehouse · raw_serving  (one per source)
├── LH_SALESFORCE_INCIDENT_MANAGEMENT
├── LH_SALESFORCE_INCIDENT_MANAGEMENT_RAW_SERVING
├── CMP_CURATED                                 compute · per DATA_LAYERS
├── CMP_SERVING_REPORTING                       compute · serving + SERVING_PURPOSE
└── CMP_INTERNAL
```

| Object | Pattern | Example |
|---|---|---|
| Product database | `[OWNING_ENTITY]_[PRODUCT_NAME]_[ENV]` | `CORP_EHS_INCIDENTS_SND` |
| Raw schema (lakehouse) | `lh_<cdp>_[SRC_SYS_NAME]_<SRC_SYS_INSTANCE>…` | `LH_SAP_TC2`, `LH_CDP_SAP_TC2` |
| Raw-serving schema (lakehouse) | `lh_[SRC_SYS_NAME]_<SRC_SYS_INSTANCE>…` + interim tail `_raw_serving` | `LH_SAP_TC2_RAW_SERVING` |
| Curated / internal schema (compute) | `cmp_[DATA_LAYER]` | `CMP_CURATED`, `CMP_INTERNAL` |
| Serving schema (compute) | `cmp_serving_[PURPOSE]` | `CMP_SERVING_REPORTING` |
| Team warehouse | `[TEAM]_[ENV]_WH` | `CORP_EHS_SND_WH` |
| Dedicated serving warehouse (QA/PRD only, optional) | `[TEAM]_[ENV]_[PURPOSE]_WH` | `CORP_EHS_PRD_REPORTING_WH` |
| Human persona roles | `[TEAM]_[ENV]_[PERSONA]` | `CORP_EHS_PRD_DATACONSUMER`, `CORP_EHS_DEV_DATAENGINEER` |
| Compute Proc role (owns product DB and `CMP_` schemas) | `[TEAM]_[ENV]_PROCDATAENGINEER` | `CORP_EHS_DEV_PROCDATAENGINEER` |
| Lakehouse Proc role (owns `LH_` schemas) | `[TEAM]_[ENV]_PROCINGESTIONENGINEER` | `CORP_EHS_DEV_PROCINGESTIONENGINEER` |
| External stage (only if files land from outside) | `[SRC_SYS_NAME]_<SRC_SYS_INSTANCE>_STG`, in the `LH_` raw schema | `LH_SAP_TC2.SAP_TC2_STG` |

Roles and warehouses belong to the team (`[TEAM]` = `[AREA]_[SUBGROUP]`), so they use the team token even when a product's owning entity is the area (e.g. a `CORP_…` database is still served by `CORP_EHS_SND_WH`).

Why the schemas don't repeat the owning entity and product name: the database already carries them, and Minerva's leading `[OWNING_ENTITY]_[PRODUCT_NAME]` is kept there. The `lh_` prefix and layer tokens follow Minerva; `cmp_` is the agentic addition that marks the compute side.

### 4.2 When the structure is created

| Moment | What is created |
|---|---|
| **Registration (SBX)** | `..._SND` product database; one `LH_` raw + raw-serving pair per known source; the `CMP_` schemas in `DATA_LAYERS`; tags. **Empty containers only** — no data, no ingestion, no design work in SND. |
| Registration approval (SBX → DEV) | `..._DEV`, same structure |
| DEV → UAT | `..._QA` |
| PROD schedule | `..._PRD` |
| Source added later (e.g. by the ingestion workflow) | its `LH_` pair in every environment the product has reached |

Raw data is loaded into the `LH_` schemas **only** by the ingestion workflow (to be designed next). The registration step never loads or copies data.

### 4.3 Ownership boundary (replaces the account boundary)

| Schema group | Owner | Who may write |
|---|---|---|
| `LH_` | `…_PROCINGESTIONENGINEER` | Ingestion workflow only (Proc). Humans never write. |
| `CMP_` | `…_PROCDATAENGINEER` | Engineering pipeline (Proc); in **DEV only**, `…_DATAENGINEER` may create tables and views |
| Database | `…_PROCDATAENGINEER` | Nobody else may create schemas (no `CREATE SCHEMA` for humans) |

- All schemas use `WITH MANAGED ACCESS`, so only the owning Proc role grants access.
- Compute reads lakehouse through `SELECT` grants from `LH_` to the compute Proc role, the way Minerva compute accounts read federated lakehouse data.
- Both Proc roles are granted only to `N8N_AGENT_ROLE`. Humans are never added (hard guardrail).
- Readers (`…_DATACONSUMER` etc.) get `USAGE` + `SELECT` on `CMP_` schemas. Access to `LH_` schemas is by justified request only (AC-01).

### 4.4 Warehouses

- **SND and DEV always use `XSMALL`** (the smallest size), `AUTO_SUSPEND = 60`, `AUTO_RESUME = TRUE`, `INITIALLY_SUSPENDED = TRUE`. The registered `T-SIZE` is ignored there, and a resize attempt is a policy violation the reconciliation job reverts.
- QA and PRD are sized from `T-SIZE` (registration's volume and refresh answer).
- Warehouses are per team per environment; product databases have none of their own.

### 4.5 Notes

- **Persona suffixes** (interim mapping from today's roles): `_READER` → `_DATACONSUMER`, `_ENGINEER` → `_DATAENGINEER`, `_PROC` → `_PROCDATAENGINEER` (+ the new `_PROCINGESTIONENGINEER`). Analyst/technical-analyst personas follow the D-6 renames.
- **No team database.** A team has roles and a warehouse per environment; all data lives in product databases.
- **Source reuse (I-05)** across products is left to the ingestion workflow design; each product has its own `LH_` schemas.
- **Length (DEC-35):** a data product's name, the database `OWNING_ENTITY_PRODUCT_ENV`, is at most **63 characters** in every environment. Snowflake itself allows 255; 63 is the S3 bucket limit, so the same name carries to AWS and Databricks. Registration rejects a longer name (`MAX_PRODUCT_NAME` in `naming.js`).

---

## 5. Tags (replaces Minerva's auto-propagated "Eligible Tags")

The agent sets these Snowflake object tags (defined in `MINERVA_AGENTIC.TEAM_SETUP`, migration 030) on every database, schema and warehouse it creates: `OWNING_ENTITY`, `SUBGROUP`, `PRODUCT_NAME`, `DATA_LAYER`, `ENV`, `SRC_SYS_NAME`, `SRC_SYS_INSTANCE`, `CDP`. Tags let Atlan (stub) and the posture view find objects without parsing names.

---

## 6. What registration records

Added to the intake design (`product-intake-design.md` §4–5):

| Data point | Where | Gathered by |
|---|---|---|
| `OWNING_ENTITY`, `OWNING_ENTITY_LEVEL` (ENTERPRISE / FUNCTION / SUBGROUP) | `DATA_PRODUCT` | Q2 confirm |
| `SHORT_NAME` (= `PRODUCT_NAME`) | `DATA_PRODUCT` (exists) | Q2 confirm |
| `DATA_LAYERS` (array), `SERVING_PURPOSE` | `DATA_PRODUCT` | Q2 confirm; purpose asked only for serving |
| `SRC_SYS_NAME`, `SRC_SYS_INSTANCE`, `IS_CDP` | `SOURCE_REGISTRY` (new columns, unique on name + instance) | Q5 ask, matched to the registry |
| `SOURCE_IDS` (array) | `DATA_PRODUCT` (already planned) | links to registry rows |
| `SOURCES_UNKNOWN` (boolean) | `DATA_PRODUCT` | Q5 — "not sure yet" is allowed |
| `RESOLVED_NAMES` (variant) | `DATA_PRODUCT` | DERIVE — database, schemas, roles and warehouse per environment, computed at registration and shown in the plan |
| `REF_OWNING_ENTITY` / `V_OWNING_ENTITY` | migration 033 (DEC-28; replaces the planned `REF_SUBGROUP_ABBR`) | enterprises seeded; teams added by the view; functions by a steward; later loaded from the Minerva abbreviations list |

`RESOLVED_NAMES` is the single source the Environment Promoter reads; it never builds names itself.

---

## 7. Validation

The agent validates at registration; the Git validator (`validate_minerva.py`) rejects records that fail:

1. Every token lowercase `[a-z0-9_]`, starting with a letter; no double underscores.
2. `PRODUCT_NAME` contains no environment token (`snd`, `dev`, `qa`, `stg`, `prd`, `prod`, `uat`) and does not repeat `OWNING_ENTITY`.
3. `OWNING_ENTITY` is the team or an entity above it in `V_OWNING_ENTITY`.
4. `SRC_SYS_NAME` + `SRC_SYS_INSTANCE` exist in `SOURCE_REGISTRY` (a new source is added to the registry first, as a proposal the human confirms).
5. `serving` in `DATA_LAYERS` ⇒ `SERVING_PURPOSE` present.
6. `RESOLVED_NAMES` matches the patterns in §4 and does not collide with an existing object.

---

## 8. Existing objects (decision C)

Existing objects are renamed to the new patterns rather than grandfathered. This replaces the deferred `<TEAM>_SBX` rename.

| Today | New |
|---|---|
| `CORP_EHS_WH` (SBX) | `CORP_EHS_SND_WH` (XSMALL) |
| `CORP_EHS_DB` (SBX team database) | Retired once confirmed empty; products get `[OWNING_ENTITY]_[PRODUCT_NAME]_SND` |
| `CORP_EHS_DEV` / `_UAT` / `_PROD` team databases (if created) | Product databases `…_DEV` / `_QA` / `_PRD`; team database retired |
| `<TEAM>_<ENV>_READER` / `_ENGINEER` / `_PROC` | `_DATACONSUMER` / `_DATAENGINEER` / `_PROCDATAENGINEER`, plus new `_PROCINGESTIONENGINEER` |
| Product schema `<TEAM>_<ENV>.<PRODUCT>` | Product database with `LH_` / `CMP_` schemas |

Done as one migration run by the agent (Proc identity, never a human), with a `CHANGE_REQUEST`, `AUDIT_EVENT`s and re-issued grants written to `ACCESS_GRANT_LOG`. Contents are checked before anything is retired. The Environment Promoter (`Fg7CyhoABAuDTlgG`), Product Provisioner (`LUgsiwXiDn1qEE6G`) and Git records switch to `RESOLVED_NAMES` in the same change.

---

## 9. Open items

1. Full convention text from SharePoint (the clipped tails), then replace the interim `_[DATA_LAYER]` tails.
2. Load functions and official subgroup abbreviations into `REF_OWNING_ENTITY` from the Minerva `abbreviations.yaml` list, and read the `data_product_name.yaml` best practices (both are on internal Git, not accessible from here).
3. Confirm the persona suffix list against the governance-approved personas.

---

## 10. Implementation status (2026-12-07)

| Piece | Where | State |
|---|---|---|
| Naming logic (normalize, resolve, DDL, persona grants, source list) | `n8n/lib/naming.js`, tests in `n8n/lib/naming.test.js` (`node --test n8n/lib/naming.test.js`, 20 tests) | Built; pasted into Code nodes by `scripts/build_n8n_code.py` |
| Columns, `SOURCE_REGISTRY`, `V_PRODUCT_NAMES`, tags | `snowflake/migrations/030_product_naming.sql` (`xV2asiUCEI1mjBos`) | Run |
| Controlled source list (DEC-26) | `SOURCE_CATALOG` in `naming.js` → `REF_SOURCE_SYSTEM` (migration 031) | Run 2026-12-07 |
| Registration inputs (owning entity, layers, serving purpose, sources) | Register Data Product `fOP01ezdzo52p1vv`; Team Setup Form `xcqiTr7S0PgYhIdf` (pull-downs); Git Ingest `eHLR7UuDqlnOq5EW` (`product.json` `snowflake` block) | Published (Form saved but unpublished, as before) |
| Empty `…_SND` database at registration | Product Provisioner `LUgsiwXiDn1qEE6G` | Published |
| DEV/QA/PRD from `RESOLVED_NAMES` + persona grants (DEC-27) | Environment Promoter `Fg7CyhoABAuDTlgG` | Published |
| Area-repo records | Git Publisher `TmHY0z2rNeodo0mw` writes names into `product.json` `snowflake` (free-form, so the area-repo validator is unchanged) | Published |
| Owning-entity list (DEC-28) | `REF_OWNING_ENTITY` / `V_OWNING_ENTITY` (migration 033); `owningEntityChoices` in `naming.js`; Lookup `vr24fZZS2mVQKW9H` returns each team's choices; Register, Form, Git Ingest and Provisioner check against it | Run and published 2026-12-07 (Form saved, unpublished) |
| Orchestrator questions + source list | Agent `RVqlQfj4LvQ8SDLP` | Published 2026-12-07, including the owning-entity menu |
| Rename of existing objects (§8) and new Access Provisioner | Naming Migration `t9HIyvUyFSEzpedK` (031/032); `n8n/lib/nodes/access.plan_access.js` | Run 2026-12-07 |

### Source list (DEC-26)

Registration offers these platforms; the code in brackets is the abbreviation used in schema names (`LH_<code>_<instance>`). Anything else is entered as `other: <name>` and recorded as a proposal for the data steward. The codes are proposals until the Minerva `abbreviations.yaml` list is available.

| Category | Platforms |
|---|---|
| ERP | SAP ERP (ECC) (`sap`), SAP S/4HANA (`sap_s4`), SAP BW / BW/4HANA (`sap_bw`), Oracle JD Edwards (`jde`), Oracle E-Business Suite (`oracle_ebs`), Oracle Fusion Cloud ERP (`oracle_erp`), Microsoft Dynamics 365 (`d365`), Infor (M3 / LN) (`infor`), Oracle NetSuite (`netsuite`) |
| CRM / SaaS | Salesforce (`sfdc`), ServiceNow (`servicenow`), Workday (`workday`), SAP SuccessFactors (`sap_sf`), SAP Ariba (`ariba`), Coupa (`coupa`), Blue Yonder (JDA) (`blue_yonder`) |
| Plant / IoT | AVEVA PI (OSIsoft PI historian) (`pi`) |
| Database | Oracle Database (`oracle`), Microsoft SQL Server / Azure SQL (`sqlserver`), PostgreSQL (`postgres`), MySQL (`mysql`), IBM Db2 (incl. AS/400) (`db2`), Teradata (`teradata`), SAP HANA (database) (`hana`), Snowflake (share or other account) (`snowflake`), Databricks (`databricks`), MongoDB (`mongodb`), Google BigQuery (`bigquery`), Amazon Redshift (`redshift`) |
| API / Stream | REST / SOAP API (`api`), Kafka / event stream (`kafka`), EDI (X12 / EDIFACT) (`edi`) |
| File | CSV file (`csv`), Flat file (delimited / fixed-width text) (`flatfile`), Excel workbook (`excel`), JSON file (`json`), XML file (`xml`), Parquet file (`parquet`), SharePoint (`sharepoint`), OneDrive (`onedrive`), SFTP / FTP drop (`sftp`), Amazon S3 (`s3`), Azure Data Lake / Blob Storage (`adls`) |
