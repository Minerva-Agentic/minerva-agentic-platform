# Minerva Agentic Workflow — Policy Rules for the Agentic Design

**Purpose:** Machine-actionable rules and policies for the Minerva agentic workflow (n8n Orchestrator + worker agents/tools), derived **only** from the *Minerva Platform Policy* (Cargill Global Compliance Policy; owner: Kirsten Walter, Sr. Director Platform Engineering, Data Function; created 2025-02-15, last review 2026-10-15).

**How to use this file (Claude Code):** Treat every `MUST` / `MUST NOT` rule as a hard requirement to implement in the n8n Orchestrator instructions, the tool workflows (validation code), the GitHub validators, and the Snowflake grants. Every rule cites the policy section it comes from (`§x.y`). Do not add rules that are not grounded in the policy; where the policy is silent or ambiguous, the item is listed under **Open Questions** and must not be invented.

**Single permitted platform deviation:** Cargill's Minerva runs on **AWS SageMaker Unified Studio (SMUS)**; this design runs on **Snowflake**. Section 2 maps SMUS concepts to their Snowflake equivalents. Everything else (roles, approvals, metadata, privacy, lifecycle, change management) must match the policy as written, except where `org-changes.md` records a deliberate agentic-first departure (SailPoint, ServiceNow, assessment timing).

---

## 0. Rule format and enforcement points

Each rule has an ID, a level (MUST / MUST NOT / SHOULD), the policy source, and where it is enforced:

| Enforcement point | Meaning in this design |
|---|---|
| **ORCH** | Minerva Orchestrator n8n Agent instructions (plan → approve → act) |
| **TOOL** | n8n tool/worker workflows (deterministic validation before any write) |
| **GIT** | Area-repo validator (`validate_minerva.py`) + `validate-minerva` GitHub Action |
| **SF** | Snowflake objects, roles, grants, tags, policies |
| **AUDIT** | `TEAM_REQUEST`, `AUDIT_EVENT`, `ACCESS_GRANT`, `V_TEAM_LINEAGE`, Git history |

---

## 1. Core principles (apply to every agent and tool)

| ID | Rule | Source | Enforced |
|---|---|---|---|
| P-01 | Agents MUST protect Cargill data so it is accurate, secured and accessible; every action must be explainable in terms of who accesses data, how it is used, stored and moved. | Purpose | ORCH |
| P-02 | Agents MUST apply **least privilege** and **segregation of duties** to every access decision. | §1.6 RBAC | ORCH, TOOL, SF |
| P-03 | Agents MUST NOT grant write access to human users by default; read is the default for all analytics roles. | §1.6 RBAC | TOOL, SF |
| P-04 | Agents MUST NOT create or modify data products directly. Data products are created/updated **only by data framework pipelines** running under programmatic (Proc) identities. | §1.6 Note; §1.6 (3c) | ORCH, TOOL, SF |
| P-05 | Every change MUST be documented in a central repository with audit logs. | §1.16 | AUDIT, GIT |
| P-06 | Every change MUST go to a non-production environment first and be promoted DEV → (staging) → PROD through CI/CD; never directly into PROD. | §1.6 Promotion; §1.16 | ORCH, TOOL, GIT |
| P-07 | Business data-access decisions MUST stay separate from platform administration (a Platform Admin role must not be used to approve business data access). | §1.6 (1b) | ORCH, TOOL |
| P-08 | Agents MUST surface, not override, human accountability: the **Accountable** role in the RACI (Section 4) approves the agent's plan. | §1.1 | ORCH |

---

## 2. Platform mapping — SMUS (Cargill) → Snowflake (this design)

This is the **only** area where the design may differ from Cargill's platform. Behavior and controls must remain equivalent.

| Policy concept (SMUS / Minerva) | Snowflake equivalent in this design | Rule |
|---|---|---|
| Minerva environments: Ingestion, Engineering, Information Warehouse (MIW), Governance, Analytics (§1.6) | Per environment tier, separate databases (or schemas) per zone: `<TEAM>_RAW` (Ingestion), `<TEAM>_ENG` (Engineering), `<TEAM>_DB` (Information Warehouse / data products), `MINERVA_GOVERNANCE` (metadata, tags, contracts, policies), `<TEAM>_ANALYTICS` (Analytics / analyst write area). **Update 2026-12-07 (DEC-25):** one database per data product per environment; ingestion = `LH_` schemas (raw, raw_serving), engineering/warehouse = `CMP_` schemas; see `naming-conventions.md` §4. | M-01 |
| SBX / DEV / PROD environments (§1.6) | Separate Snowflake environments by suffix (`_DEV`, `_UAT`, `_PROD`); SBX = isolated sandbox DB with **no production data** | M-02 |
| SMUS project roles / Lake Formation grants (RBAC) | Snowflake account roles per team and persona (Section 5), granted to users; database/schema grants; managed-access schemas | M-03 |
| Proc / PS ID machine accounts (§1.6, Acronyms) | Snowflake `TYPE = SERVICE` users with key-pair auth (e.g. `N8N_SVC`, per-team pipeline service users) | M-04 |
| Iceberg tables, views, functions, **masking policies** created by Proc Data Engineer (Acronyms) | Snowflake tables/Iceberg tables, views, UDFs, **masking policies** and **row access policies**, created only by `<TEAM>_PROC_ENGINEER` | M-05 |
| Tags (§1.13) | Snowflake **object tags** in `MINERVA_GOVERNANCE.TAGS` (classification, PII, retention code, external-purchase, cost center) | M-06 |
| Encryption in transit / at rest (§1.6, §1.7) | Snowflake default encryption (in transit TLS, at rest AES-256); MUST NOT be disabled; no unencrypted exports | M-07 |
| FinOps / Cloudability (§1.6 (5b)) | Snowflake warehouse/resource monitors + `ACCOUNT_USAGE` cost views; DPM gets read access | M-08 |
| Snowflake and SMUS ad hoc query access for analysts (§1.6 (7b)) | Snowflake worksheets for analysts on the Information Warehouse (read) and `<TEAM>_ANALYTICS` (write) | M-09 |

**Systems referenced by the policy that this design must still represent** (not part of the Snowflake/SMUS deviation): Sailpoint IdentityIIQ (access approval), Atlan Data Catalog (registry), Clarizen (ingestion intake record), Cargill Now (change management), Cargill Data Contracts, Minerva Ingestion Framework (MIF), Minerva Engineering Framework (MEF). Where the live system is not available in the sandbox, the design MUST store the equivalent record/ID as a required field and block on it (see the relevant rules), rather than skip the control. *Agentic-first departures:* SailPoint is replaced by `ACCESS_GRANT_LOG` (OC-06) and Cargill Now by `CHANGE_REQUEST` (OC-12).

---

## 3. Personas (policy roles) the agents must use

The policy defines these roles (§1.1); agents MUST use these names in plans, team records and approvals:

| Persona | Policy definition (summary) | Default data access (§1.6 matrix) |
|---|---|---|
| Data Leader | Leads the Data & Analytics team for an enterprise/function | (not in matrix — see Open Questions) |
| Data Product Manager (DPM) | Leads data product development; ensures value/ROI and adoption | Read: Ingestion, Engineering, MIW, Governance, Analytics; FinOps |
| Governance Lead (optional per team) | Plans data access and protection for products | (not in matrix — see Open Questions) |
| Data Engineer (human, DT&D) | Ingestion, product development, support | Read on all environments; **elevated write only with approval** |
| Proc Data Engineer (programmatic only) | Automated workflows; schema-level objects | Read-Write: Ingestion, Engineering, MIW, Analytics; **no humans** |
| Technical Analyst | Requirements, design, testing, QA, monitoring | Read: Ingestion, Engineering, MIW, Governance, Analytics |
| Data Analyst | Insights and reports | Write: Analytics; Read: Governance (and MIW per §1.6 (7b)) |
| Other Data Consumers | PROD consumers | Read (PROD only) |
| Data Platform Admin | Platform security, reliability, cost | Configuration; **no business data-access decisions** |
| Platform Governance | Governance platform settings | Configuration: Governance; Read elsewhere |

| ID | Rule | Source | Enforced |
|---|---|---|---|
| R-01 | Team records MUST capture: Data Leader (1), Data Product Manager (≥1), Data Engineers, Technical Analysts, Data Analysts, Data Consumers; Governance Lead optional. | §1.1 | TOOL, GIT |
| R-02 | Data Engineers MUST be members of the DT&D organization (raw ingestion and product engineering are done only by trained DT&D Data Engineers). The agent MUST ask for confirmation of DT&D membership and record it. | §1.1; Acronyms | ORCH, TOOL |
| R-03 | Human users MUST NOT be added to any Proc Data Engineer role. | Acronyms; §1.6 (4a) | TOOL, SF |
| R-04 | A Data Platform Admin MUST NOT be the approver of a business data-access request. | §1.6 (1b) | ORCH, TOOL |

---

## 4. Approvals — who approves what the agent proposes (RACI-grounded)

The Orchestrator's **plan → approve → act** gate MUST require approval from the **Accountable** party for that activity (from the §1.1 RACI), and inform the **Informed** parties.

| Agent action | Activity (RACI) | Responsible | Accountable = approver | Inform |
|---|---|---|---|---|
| Register a data product (value case, consumption approach) | Data Product Value Case & Consumption Approach | Data Product Manager | **Data Leader** | Governance Lead |
| Start product development / engineering | Data Product Development | Data Engineer | **Data Product Manager** | Data Leader |
| New ingestion / integration of a source | Data Ingestion & Integration | Data Engineer | **Data Leader, Data Engineer** | Data Leader |
| Data model & design | Data Modeling & Design | Data Engineer | **Data Engineer** | Data Leader |
| Grant/revoke access to a data product | Data Product Access Management | Governance Lead or DPM | **Data Product Manager** | Data Leader, Data Analysts |
| Access design & product governance strategy | Data Product Governance Strategy & Access Design | Governance Lead or DPM | **Data Product Manager** | Technical Analysts, Data Analysts |
| RBAC, metadata, data-protection implementation | Technical Governance Implementation | Data Engineer | **Data Product Manager** | Data Analysts |
| Platform config, cost controls | Data Platform Operations / FinOps / Governance & Controls | Data Platform Admin | **Data Platform Admin** | All team members |

| ID | Rule | Source | Enforced |
|---|---|---|---|
| A-01 | Before any write tool runs, the agent MUST present the plan and obtain approval from the Accountable persona in the table above; approval by someone else MUST be rejected. | §1.1 | ORCH, TOOL |
| A-02 | The approval (who, when, what plan, request ID) MUST be stored in `AUDIT_EVENT` and the PR body. | §1.16 | AUDIT, GIT |
| A-03 | Informed parties SHOULD be notified (PR mention/CODEOWNERS or message) after the action. | §1.1 | GIT |

---

## 5. Access control rules (RBAC)

| ID | Rule | Source | Enforced |
|---|---|---|---|
| AC-01 | Anyone requesting data access MUST state a **business justification**; the agent MUST capture it in the request and refuse to proceed without it. | §1.6 | ORCH, TOOL |
| AC-02 | Data access MUST go through the platform access approval process (**Sailpoint IdentityIIQ**). The agent MUST record the Sailpoint request ID (or create a pending request record) before granting; grants without it are blocked. *v2 / OC-06: replaced by an `ACCESS_GRANT_LOG` entry.* | §1.6 | TOOL, AUDIT |
| AC-03 | Access MUST be role-based using the persona matrix in Section 3; agents MUST NOT grant object-level privileges directly to users. | §1.6 RBAC | SF |
| AC-04 | Human write access MUST be granted only through an **elevated permissions approval**, recorded with approver and expiry. Default: no human write to Ingestion, Engineering, or MIW. | §1.6 RBAC; (3b) | TOOL, SF |
| AC-05 | Write access to Ingestion, Engineering and MIW MUST be held only by `<TEAM>_PROC_ENGINEER`, granted only to `TYPE = SERVICE` users. | §1.6 (4); Acronyms | SF |
| AC-06 | Data Analysts MAY write only to the Analytics environment (`<TEAM>_ANALYTICS`). | §1.6 (7) | SF |
| AC-07 | Data classification MUST be a factor in every authorization decision (higher classification → narrower audience, stronger approval). | §1.3 | ORCH, TOOL |
| AC-08 | Personal Information beyond Business Contact Information MUST be accessible only to users with a business need-to-know; use masking/encryption/anonymization (Snowflake masking or row access policies) for others. | §1.15 | SF, TOOL |
| AC-09 | Production data MUST be protected with access controls, encryption, masking and regular audits during promotion. | §1.6 Data Protection | SF, AUDIT |
| AC-10 | Roles and objects MUST follow the **Minerva RBAC naming conventions** (referenced document). Until that document is supplied, the interim pattern is `<TEAM>_<ENV>_<PERSONA>` (e.g. `CORP_EHS_PROD_ANALYST`). **Update 2026-12-07:** resolved by DEC-24 — see `naming-conventions.md` (`[OWNING_ENTITY]_[ENV]_[PERSONA]`). | §1.6; Additional References | TOOL, SF |
| AC-11 | Access reviews: grants MUST be auditable and reviewed regularly (nightly reconciliation of Git vs Snowflake vs grants vs identity provider). | §1.6 Compliance & Monitoring | AUDIT |

**Target Snowflake role set per team (replaces the current READER/ENGINEER/OWNER model):**

| Role | Granted to | Privileges |
|---|---|---|
| `<TEAM>_<ENV>_DPM` | Data Product Managers | Read: RAW, ENG, DB, GOVERNANCE, ANALYTICS; FinOps views |
| `<TEAM>_<ENV>_ENGINEER` | Human Data Engineers (DT&D) | Read on all zones; **no write** |
| `<TEAM>_<ENV>_ENGINEER_ELEVATED` | Human Data Engineers, time-boxed, after approval | Write to RAW/ENG/DB (DEV only by default) |
| `<TEAM>_<ENV>_PROC_ENGINEER` | Service users only | Read-write: RAW, ENG, DB, ANALYTICS; create tables/views/functions/masking policies |
| `<TEAM>_<ENV>_TECH_ANALYST` | Technical Analysts | Read: RAW, ENG, DB, GOVERNANCE, ANALYTICS |
| `<TEAM>_<ENV>_ANALYST` | Data Analysts | Read: DB, GOVERNANCE; Write: ANALYTICS |
| `<TEAM>_PROD_CONSUMER` | Other Data Consumers | Read: DB (PROD only) |

---

## 6. Environment and change-management rules

| ID | Rule | Source | Enforced |
|---|---|---|---|
| E-01 | Agents MUST create new teams, products, schemas and pipelines in **DEV first**; PROD objects are created only by a promotion step. | §1.16; §1.6 | ORCH, TOOL |
| E-02 | Promotion to PROD MUST go through CI/CD with tests/validation passing, and MUST follow **Cargill Now** change management (record the change ID). *v2 / OC-12: the change record is `CHANGE_REQUEST`.* | §1.6 Promotion | GIT, TOOL |
| E-03 | PROD infrastructure and data are **read-only** for humans; only pipelines (Proc identities) write. | §1.6 env table | SF |
| E-04 | SANDBOX MUST contain no Cargill production data, has no promotion path, and MUST NOT be used to build or deliver solutions. Agents MUST refuse requests to deliver from SBX. *This design uses SBX as the registration stage that promotes to DEV (see `environments.md`).* | §1.6 env table | ORCH, SF |
| E-05 | Solutions running only in DEV MUST be labeled as having no production SLO/SLA. | §1.6 | ORCH, GIT |
| E-06 | Every data change MUST be documented in a central repository (Git) with logs retained for audit. | §1.16 | GIT, AUDIT |

---

## 7. Data classification, prohibited data and privacy

| ID | Rule | Source | Enforced |
|---|---|---|---|
| C-01 | All data in Minerva MUST be classified per **Cargill's Data Classification Policy**; required metadata documented. The agent MUST NOT register a product or ingestion without a classification. | §1.3 | ORCH, TOOL, GIT |
| C-02 | Classification values MUST come from Cargill's Data Classification Policy (current sandbox placeholder: Public / Internal / Confidential / Restricted — must be confirmed). | §1.3 | TOOL |
| C-03 | Personal Information MUST be classified **at the attribute (column) level** and tagged. | §1.15 | TOOL, SF |
| PD-01 | The agent MUST screen every ingestion and product request against the **Prohibited Data** list and MUST block it if it would replicate or report any of the following identified/identifiable to an individual: beneficiary & dependent info; biometrics; CCTV footage/photos; full credit card numbers; credit rating/history; criminal convictions/background; ethnicity; health & genetic information (**including identified injury information**); location tracking of individuals (e.g. GPS); nationality; passport or driver's license number; personal government ID (e.g. US SSN); political/philosophical views; religious beliefs. Also blocked: corporate communication details; highly confidential internal and external communications. | §1.4 | ORCH, TOOL, GIT |
| PD-02 | Sensitive personal information (racial/ethnic origin, religious/philosophical beliefs, political opinions, trade union membership, criminal offenses, genetic/biometric identifiers, health, sexual orientation/life) MUST NOT be replicated from source systems or used for reporting/analytics. | §1.4 | ORCH, TOOL |
| PD-03 | An exception is possible only with a recorded approval from **GIS and the Global Privacy & Responsible AI Office**; the agent MUST require the exception record ID and MUST NOT approve exceptions itself. | §1.4 | ORCH, TOOL, AUDIT |
| PV-01 | Business Contact Information (name, business email/phone, work location, digital ID/username, manager, job title, organization) MAY be stored unmasked but MUST NOT be shared outside Cargill without review. | §1.15 | ORCH, SF |
| PV-02 | Personal Information MUST be used only for the specific legitimate business purpose it was collected for; the DPM is responsible. The agent MUST record the purpose and the DPM for any product containing PI. | §1.7 | ORCH, TOOL |
| PV-03 | De-identified/pseudonymous data that can be re-linked to an individual MUST be treated as Personal Information. | §1.15 | ORCH, TOOL |
| PV-04 | Data MUST be used only for legitimate business purposes; use for personal or third-party gain is prohibited. Agents MUST refuse such requests. | §1.7 | ORCH |

> Example: an "Incident Metrics" product with **aggregate** incident counts by site may be allowed; any product exposing **identified injury information** about individuals is prohibited (§1.4) unless a GIS + Privacy exception exists.

---

## 8. Intake, ingestion and frameworks

| ID | Rule | Source | Enforced |
|---|---|---|---|
| I-01 | Every new or migration development involving ingestion and/or data engineering MUST have an **intake** submitted before development starts. | §1.5 | ORCH, TOOL |
| I-02 | Applicable **GIS security and privacy assessments** MUST be completed before development starts; the agent records the assessment IDs. *v2 / OC-13: DEV ingestion development may proceed while pending; the IDs gate DEV → UAT.* | §1.5 | TOOL |
| I-03 | Any new ingestion MUST have a **Clarizen record** for GIS review; the agent requires the Clarizen ID. | §1.7 | TOOL |
| I-04 | Ingestion requires GIS alignment, business and technical ownership, architectural alignment, business value, and long-term budget. The agent MUST capture all five before planning an ingestion. | §1.14 | ORCH, TOOL |
| I-05 | **Duplicative ingestion is prohibited.** One source system ↔ one pipeline connection. The agent MUST check the source registry; if a pipeline exists, it MUST propose adjusting that pipeline instead of creating a new one. | §1.14 | ORCH, TOOL |
| I-06 | SharePoint, Excel and other manual sources require **Data Leader alignment** before ingestion and must comply with data contracts and have operational support. | §1.14 | ORCH, TOOL |
| I-07 | All data MUST flow through the **Minerva Ingestion Framework (MIF)**; all transformation MUST use the **Minerva Engineering Framework (MEF)**. No other ETL or product-development tools are approved. The agent MUST NOT generate or deploy transformations outside the approved framework (in this design: the team's area-repo `models/` + approved pipeline). | §1.2 | ORCH, GIT |
| I-08 | Every ingested dataset MUST have a **retention code** identified. | §1.10 | TOOL, SF |
| I-09 | Externally purchased data MUST be bought through Market Data Services / InfoCenter, flagged as external in metadata, and its contract terms (use, access, retention) followed; the DPM is responsible. | §1.8 | TOOL, SF |
| I-10 | Agents MUST NOT facilitate **selling** data; only CDAS may approve selling, with Law alignment. | §1.8 | ORCH |

---

## 9. Metadata, data contracts, tags and catalog

| ID | Rule | Source | Enforced |
|---|---|---|---|
| MD-01 | Metadata is REQUIRED for all ingested data and products (files, databases, tables, views); **Data Contracts and Tags are mandatory**. | §1.13 | TOOL, GIT |
| MD-02 | Business **and** technical metadata using **Cargill Data Contracts** MUST exist before creating new databases, tables or files; follow the **Minerva Business Metadata Minimums**. | §1.13 | TOOL, GIT |
| MD-03 | A data contract MUST define: structure, format, semantics, classification, ownership, quality, and terms of use between provider and consumers. The product schema in the area repo MUST include these fields and the validator MUST reject missing ones. | §1.13 | GIT |
| MD-04 | Tags MUST be applied throughout the product lifecycle for governance, compliance, privacy, financial operations and security (Snowflake object tags: `CLASSIFICATION`, `CONTAINS_PI`, `PI_CATEGORY`, `RETENTION_CODE`, `EXTERNAL_SOURCE`, `COST_CENTER`, `DATA_PRODUCT`). | §1.13 | SF |
| MD-05 | Every new ingestion and data product MUST be registered in the **Atlan Data Catalog** (private or public collection). The agent records the Atlan asset ID/URL; until Atlan integration exists, it creates a pending registration record and flags the product as not catalog-complete. | §1.14 Registry | TOOL, AUDIT |
| MD-06 | Data Engineers and DPMs MUST keep metadata current; agents MUST update metadata whenever a product changes. | §1.13 | TOOL |
| MD-07 | Externally purchased data MUST be identified in metadata. | §1.8 | SF, GIT |

**Required product contract fields (minimum, grounded in §1.13):** `name`, `owning_team`, `data_product_manager`, `description` (semantics), `schema/structure`, `format`, `classification` (+ attribute-level PI tags), `ownership` (business + technical owner), `quality` (checks/SLOs), `terms_of_use` (purpose, permitted consumers), `retention_code`, `external_source` (+ contract ref), `catalog_registration` (Atlan id), `environment` (DEV/PROD).

---

## 10. Data quality, lifecycle and retention

| ID | Rule | Source | Enforced |
|---|---|---|---|
| Q-01 | Pipelines MUST include technical data-quality checks for completeness and accuracy of ingestion; Data Engineers are responsible. | §1.12 | GIT, TOOL |
| Q-02 | Product-level quality is Responsible: Technical Analysts/Data Engineers, Accountable: DPM; source-system quality issues are routed to source owners, not fixed in Minerva. | §1.1; §1.12 | ORCH |
| L-01 | Each database owner MUST comply with the Records & Information Management (RIM) policy and have a purge plan. The agent records the database owner and purge plan reference. | §1.10 | TOOL |
| L-02 | When a source application destroys records, the corresponding Minerva data MUST be analyzed and destroyed; no copies kept beyond the source retention requirement. | §1.10 | TOOL, SF |
| L-03 | Personal Information MUST be kept identifiable no longer than necessary, then deleted, destroyed, or anonymized. | §1.10 | SF |
| L-04 | Archival to cold storage MUST still follow Cargill's Records Retention Schedules. | §1.10 | SF |
| L-05 | All enterprises/functions MUST comply with current data standards (naming, formatting, calculations, usage guidance). | §1.11 | GIT |

---

## 11. Orchestrator behavior rules (agent prompt requirements)

These rules translate the policy into agent behavior and MUST be included in the Orchestrator instructions:

1. **Classify intent** of every request: team change, access request, ingestion, product registration, product development, promotion, or other.
2. **Gather facts with read-only tools first** (teams, products, sources, existing pipelines, grants).
3. **Run policy screens before planning:** prohibited data (PD-01..03), duplicate ingestion (I-05), required intake/assessment/Clarizen/Atlan IDs (I-01..03, MD-05), classification (C-01), business justification (AC-01).
4. **If a screen fails, do not plan a write.** Explain which rule (with § reference) blocks it and what record or approval is needed.
5. **Present the plan** with: action, environment (SBX for registration), personas and roles, classification, required approver (Section 4), policy checks passed, and the records that will be created. End with an approval request addressed to the Accountable persona.
6. **Act only after approval from the Accountable persona**; never in the same turn as the plan.
7. **Never grant human write access, never add humans to Proc roles, never write directly to PROD, never modify a data product outside a pipeline.**
8. **Log everything** (request, plan, approver, result, errors) to `AUDIT_EVENT` and the PR.
9. **Refuse** requests for personal/third-party gain, selling data, delivering from SANDBOX, or bypassing MIF/MEF.

---

## 12. Gap analysis — current build vs these rules

| # | Current state (sandbox, 2026-12-07) | Required by policy | Rules |
|---|---|---|---|
| G-01 | Team roles: Data Leader, Data Owner, Architect, Data Engineers, Data Consumers, Data Analysts | Use policy personas: Data Leader, **Data Product Manager**, optional **Governance Lead**, Data Engineers, **Technical Analysts**, Data Analysts, Data Consumers. "Data Owner" and "Architect" are not policy roles. | R-01 |
| G-02 | `<TEAM>_ENGINEER` (human) can CREATE SCHEMA/TABLE/VIEW in DEV; `_PROC` owns the DB and WH in DEV/UAT/PROD | Human engineers are **read-only** by default; writes only via `<TEAM>_PROC_ENGINEER` service users; elevated write is approval-gated and time-boxed | AC-04, AC-05, P-04 |
| G-03 | SBX/DEV/UAT/PROD built with per-item promotion | DEV and PROD environments with promotion via CI/CD + change ID; SBX isolated | E-01..E-05 |
| G-04 | One database per team per environment (*superseded by DEC-25: one per data product per environment*) | Zones per policy: Ingestion, Engineering, Information Warehouse, Governance, Analytics | M-01 |
| G-05 | No prohibited-data screening | Block prohibited/sensitive PI; exception only with GIS + Privacy record | PD-01..03 |
| G-06 | Product classification gate (Public/Internal auto, Confidential/Restricted → Data Owner approval) | Classification per Cargill Data Classification Policy; approvals per RACI | C-01/02, A-01 |
| G-07 | Access granted from team membership; logged in `ACCESS_GRANT_LOG` on promotion | Business justification + approval record before grants | AC-01, AC-02 |
| G-08 | Product record lacks contract fields | Data contract fields (structure, format, semantics, quality, terms of use), retention code, tags, Atlan registration | MD-01..07, I-08 |
| G-09 | No intake / GIS assessment / Clarizen references | Required before UAT (OC-13) | I-01..I-03 |
| G-10 | No ingestion/source registry | One source ↔ one pipeline; duplicate ingestion blocked | I-05 |
| G-11 | No Snowflake object tags / masking policies | Tags mandatory; attribute-level PI classification; masking for need-to-know | MD-04, C-03, AC-08 |
| G-12 | Product schema created by the promoter | Product objects created by pipelines under Proc identity; agent provisions containers and roles only | P-04 |
| G-13 | Nightly reconciliation not built | Continuous monitoring and regular reviews | AC-11 |

---

## 13. Open questions (policy silent or ambiguous — do not invent)

1. **Classification levels:** the policy defers to Cargill's Data Classification Policy but does not list its levels. Confirm the official labels and the controls per level.
2. **Data Engineer access matrix conflict:** §1.6 (3b) says "elevated write access … if required" while the matrix row shows Read on all environments. This design treats Read as default and write as approval-gated; confirm.
3. **Data Leader and Governance Lead access** are not in the access matrix; confirm their default environment access.
4. **Data Analyst MIW access:** §1.6 (7b) grants Read on the Information Warehouse, but the matrix shows "–" for MIW. This design follows the narrative (Read); confirm.
5. **Staging environment:** §1.16 mentions dev → staging → production, while §1.6 defines only SBX/DEV/PROD. This design uses UAT as the staging tier.
6. **Minerva RBAC Naming Conventions** document is referenced but not provided; interim naming is used (AC-10). *Superseded 2026-12-07: the Multi-Account Naming Convention was supplied (partly clipped); see `naming-conventions.md`.*
7. **Minerva Business Metadata Minimums** and the **Cargill Data Contract** specification are referenced but not provided; the contract fields in Section 9 are the policy-stated minimum.
8. **Elevated-permission approver and maximum duration** are not specified; the design assumes the DPM approves with a time limit; confirm.
9. **Atlan / Clarizen** integrations: sandbox stubs (stored IDs) are used for the Harvard project (D-4).
10. Q-10, Q-11, Q-12 from v2 are resolved by assumption; see `policy-optimizations.md` §9.

---

## 14. Policy references

Minerva Platform Policy §1.1–1.16; Related: Technology Resource Access Control Procedure; Information Access Control Procedure; Minerva KNIME PROCEDURE; Cargill Control Framework; Minerva Central – Home; Minerva Business Metadata Minimums; Records and Information Management POLICY; Global Privacy & Responsible AI Office; Information Security and Governance POLICY; Data Privacy for Business Information POLICY; Data Privacy for Employment Information POLICY; Confidential Information POLICY; Data Ownership wiki; MINERVA RBAC Naming Conventions.
