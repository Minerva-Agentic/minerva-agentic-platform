# Minerva Agentic Workflow — Decision Log and Claude Code Handoff

**Last updated:** 2026-12-07
**Owner:** Jamaal Smith
**Purpose:** a single record of the major design decisions made so far, the current state of the build, and what Claude Code should do to finalize the agentic workflow.

**Read with:** `system-overview.md`, `environments.md`, `architecture.md` (diagrams), `policy-rules.md` (v1), `policy-optimizations.md` (v2 tiers), `org-changes.md` (OC register).

---

## 1. Major decisions

| # | Decision | Date | Why / notes |
|---|---|---|---|
| DEC-01 | **Orchestration, not a swarm.** One Orchestrator agent calls specialist tools. | 2026-12-02 | Predictable control flow and auditability. |
| DEC-02 | **Snowflake stands in for AWS SageMaker Unified Studio.** This is the only platform misalignment with Cargill. | 2026-12-02 | Available sandbox. |
| DEC-03 | Four areas with one Git repo each: FOOD, SPEC, AGT, CORP (`minerva-food`, `-spec`, `-agt`, `-corp`) plus the control repo `minerva-teams`. | 2026-12-03 | Mirrors Cargill's organization. |
| DEC-04 | Email format is `firstname_lastname@cargill.com`. | 2026-12-03 | User correction. |
| DEC-05 | The subgroup matching agent has full autonomy. | 2026-12-03 | Agentic-first (OC-03). |
| DEC-06 | Git is the paper trail. Agent PRs auto-merge after validation; human PRs are ingested by an HMAC-verified webhook. | 2026-12-04 | OC-04. The user merges anything the classifier blocks. |
| DEC-07 | Persona access model: analysts and consumers read only; engineers can read and create schemas and tables (DEV); the data owner is team admin. Humans never get PROD write. | 2026-12-04 | Policy §1.6. |
| DEC-08 | Members have no Snowflake accounts beforehand. Okta creates accounts automatically, and Snowflake is SSO-only (`MINERVA_SSO_ONLY`). | 2026-12-05 | OC-05. |
| DEC-09 | The Orchestrator shows its plan and gets approval before acting (requireApproval on the write tools). It is published. | 2026-12-04/06 | User instruction. The v2 tier model (D-1) would relax this. Not yet adopted. |
| DEC-10 | Policy rules come only from the Minerva Platform Policy PDF (v1), then are optimized for agentic-first (v2 tiers T0–T3). | 2026-12-06/07 | — |
| DEC-11 | **Environments SBX → DEV → UAT → PROD.** Everything lands in SBX. SBX is for registration only, with no ingestion or design work. | 2026-12-07 | OC-08. |
| DEC-12 | SBX → DEV and DEV → UAT promote **per item, automatically, at the moment of human approval**. Snowflake records the timestamp and approver (`PROMOTION_EVENT`). | 2026-12-07 | OC-09. |
| DEC-13 | DEV → UAT requires both an **ingestion approver** and a **design approver**. | 2026-12-07 | OC-10. |
| DEC-14 | UAT simulations auto-nominate for PROD. A human sets the PROD date and time, and the agent executes on schedule. | 2026-12-07 | OC-11. Simulation is a stub. |
| DEC-15 | **Trial mode.** All platform emails go only to jdsmithwes@protonmail.com, with a `[TRIAL]` subject and an intended-recipients banner. The setting fails closed: only `TRIAL_MODE='false'` leaves trial mode. The user decides when to go live. | 2026-12-07 | OC-15. Okta emails are allowlisted the same way. |
| DEC-16 | **SailPoint is replaced.** Grants are executed directly in Snowflake by the agent and recorded in `ACCESS_GRANT_LOG` (12-month expiry). | 2026-12-07 | OC-06. Assumption: Cargill's SailPoint can't support agentic approvals. |
| DEC-17 | **ServiceNow is replaced** by in-platform change management: `CHANGE_REQUEST` records with CHG numbers, created and closed by agents, with Git and promotion evidence. A ServiceNow sync could come later. | 2026-12-07 | OC-12. |
| DEC-18 | **Ingestion pipelines may be built and tested in DEV before GIS/Privacy assessments finish.** Assessment IDs gate the DEV → UAT ingestion sign-off. | 2026-12-07 | OC-13. Resolves Q-10 and D-5. |
| DEC-19 | Atlan, Clarizen and similar systems are **stubs**: stored IDs and agent-drafted packs, no live integration. | 2026-12-07 | OC-17 / D-4. |
| DEC-20 | Every deliberate departure from the human-first operating model is logged in `org-changes.md` (OC-nn). | 2026-12-07 | Standing rule for future work. |
| DEC-21 | The platform design lives in its own repo, `minerva-agentic-platform`, separate from the team-record repos the agents write to. Claude Code finishes the build from here. | 2026-12-07 | Shareable with colleagues; version control for workflows and DDL. |
| DEC-22 | Data product registration focuses on three agentic-unique wins — verify-don't-attest PII detection, continuous re-screening, pipeline-derived lineage — plus compliance-as-code gates. The conversational intake is a thin convenience layer. | 2026-12-07 | OC-18..22. The form could feed the same record; the build effort goes to safety, compliance and lineage. |
| DEC-38 | **Platform provisioning: records first, then a queue that each platform's executor drains.** For a team or product on AWS or Databricks, the platform's Provisioner workflow (AWS `I9cr3HVeG1UFHFdB`, Databricks `0rcPGM1iGZxrWWxV`, from their branches) writes the same Snowflake records as Save Team and Register Data Product, using the shared, platform-agnostic `n8n/lib/platform_records.js`. It then queues the sandbox work in `PLATFORM_OPERATION` (migration 038) and logs persona access as `ACCESS_GRANT_LOG` rows (new `PLATFORM` column) with status PENDING, because people reach a platform only through Okta groups pushed by SCIM. Each platform's Operation Runner (AWS `HpWQVrYT96Sawiyd`, Databricks `gA2thQJiLIZdjf75`) runs every 15 minutes. It sends an operation to the platform's executor Lambda in shared services (`minerva-provisioner`, `minerva-dbx-provisioner`) only when the stage is READY, the product is approved and `<PLATFORM>_RUNNER_ENABLED` is `'true'`; it writes every outcome and grant back to Snowflake. Databricks credentials stay in Secrets Manager inside the Lambda, never in n8n. The Lambda applies Unity Catalog SQL as the account service principal and hands ownership to the Proc service principal, instead of running as the Proc service principal (a change from DEC-36). Opening a platform for requests (`IS_AVAILABLE`) stays a separate, logged decision. | 2026-12-09 | Jamaal: build the AWS and Databricks provisioning workflows. Lambdas and Terraform are written, not applied; the runners stay unpublished until the AWS accounts are active and n8n has an AWS (IAM) credential per platform. |
| DEC-40 | **Databricks is open as a primary warehouse; requests no longer wait for the sandbox.** A requester can choose Databricks for a new team on the intake site, and `/api/submit` accepts it (migration 039 sets `REF_TARGET_PLATFORM.IS_AVAILABLE = TRUE`, change `3b65c992`). On approval the Web API hands the request to the Databricks Provisioner (`0rcPGM1iGZxrWWxV`): it writes the Snowflake records and queues the sandbox work in `PLATFORM_OPERATION`. That work runs only once the Databricks sandbox is `READY` and `DATABRICKS_RUNNER_ENABLED = 'true'`, so being open for requests and building are now separate switches. `/api/lists` reports `sandboxReady` per platform, and the site tells requesters when a warehouse's sandbox is still being set up. AWS stays closed. | 2026-12-10 | Jamaal: make sure an end user can designate Databricks as their primary warehouse on the web UI, supported by the n8n workflow. Reviewer approval is unchanged. |
| DEC-37 | **One global intake site for every warehouse; platforms plug in by registration.** The public site (`web/`) is the only place people request teams and data products, on Snowflake, AWS or Databricks. Main holds no platform-specific code: `REF_TARGET_PLATFORM` (migration 037) records, per platform, the n8n workflows that preview names, set up a team and register a product. The Web API validates every request with `naming.js`, serves `/api/preview` through the platform's preview workflow, accepts requests only for platforms marked available, stores `WEB_SUBMISSION.TARGET_PLATFORM`, and on approval hands off to the platform's registered workflow. AWS and Databricks previews (`Rs9JHxI1WHzCHOHX`, `3lgxNtJtvVLiPSYH`) are built from their branches; their provisioning workflows come later, and until then those platforms show as previews. Contract: `docs/platform-contract.md`. | 2026-12-09 | Jamaal: the UI is the global interface for intake and registration. Replaces the separate branch site planned in DEC-32 / AWS phase 7. |
| DEC-35 | **A data product's name is at most 63 characters.** The name is the product's database, `OWNING_ENTITY_PRODUCT_ENV`, and the limit holds in every environment (the longest suffix, `_SND`/`_DEV`/`_PRD`, counts). `normalizeRegistration` in `n8n/lib/naming.js` (`MAX_PRODUCT_NAME`) rejects a longer name and says how many characters to drop, so the intake site, the Orchestrator's Register Data Product tool and the Web API all refuse it before anything is created. Existing products are well under it (the longest is 32). | 2026-12-09 | Jamaal's rule for all data products. 63 is the S3 bucket limit, so one product name fits Snowflake, AWS and Databricks alike. |
| DEC-34 | **AWS follows the Minerva multi-account model** (branch `platform/aws` only). An AWS Organization under management account 573509103721 holds the legend's accounts: `snd-lh1`, `snd-cmp1`, `dev-lh1`, `dev-cmp1`, `prd-lh1`, `prd-cmp1`, plus `minerva-shared-services-001` (`shr`) for platform tooling. Lakehouse accounts hold source data, written only by ingestion Proc roles; compute accounts hold data products and read lakehouse data through Lake Formation cross-account grants and resource links. SCPs enforce the hard guardrails. Names follow the Minerva PDF directly, with an account-ID suffix on buckets (`docs/aws/naming-aws.md`). | 2026-12-09 | Jamaal asked for the same lakehouse/compute separation Minerva uses for data products. Replaces the single-account default proposed earlier the same day. |
| DEC-33 | **Every platform has the four Snowflake stages; on AWS, UAT and PROD are built on first promotion.** SBX (`snd`) and DEV (`dev`) are built at setup. UAT (DATA_ENV `qa`, hosted on the dev accounts) and PROD (`prd` accounts) are kept in Terraform (`infra/aws/envs/qa`, `envs/prd`). They are applied by CodeBuild `minerva-env-deploy` only when the Environment Promoter promotes the first product into that stage. Status is tracked in Snowflake `PLATFORM_ENVIRONMENT`, and each build gets its own change record. | 2026-12-09 | Jamaal's instruction. Nothing is built for a stage until it has its first product; the guard, trust policy and buildspec keep the Promoter as the only path. |
| DEC-32 | **Primary warehouse is chosen per team: Snowflake, AWS or Databricks.** Snowflake stays the system of record for all platforms (registry, approvals, change log, grant log, audit). AWS and Databricks only host the team's data and compute. AWS work lives on branch `platform/aws`, which never merges into main. The only change on main is an additive `TEAM.TARGET_PLATFORM` column (default `SNOWFLAKE`), with main's workflows acting only on Snowflake teams (option A). Extended by DEC-37: the intake site and Web API on main are platform-agnostic and hand non-Snowflake requests to registered platform workflows. The Web API's `/lists` returns each team's `targetPlatform` and the `REF_TARGET_PLATFORM` list, and refuses a new team on another warehouse or a product for a non-Snowflake team. | 2026-12-09 | One log and one approval trail whatever the warehouse. Databricks implements the same provisioner contract later. |
| DEC-31 | **The change log covers every activity.** `CHANGE_REQUEST` (read through `V_CHANGE_LIST`) now holds a closed change for everything the platform does, not only promotions, migrations and sandbox provisioning: team create, update and delete; data product register, update and delete; object drops; Snowflake role grants and revokes; Okta provisioning and deactivation; GitHub team sync and delete; merged pull requests; intake submissions and reviewer decisions. Each row carries `ACTIVITY`, `ACTOR`, `SOURCE_TABLE` and `SOURCE_ID`. The procedure `SP_SYNC_CHANGE_LOG` (migration 035) derives them from `AUDIT_EVENT`, `WEB_SUBMISSION`, `OKTA_ACCOUNT`, `ACCESS_GRANT` and `ACCESS_GRANT_LOG`; it is idempotent and backfilled all history. `REF_CHANGE_ACTIVITY` maps event types to activities; an unmapped event type is still logged under its own name, so new workflows are covered without changes. The n8n workflow `Minerva – Change Log Sync` (`WJM1CGQWBrxbJXEI`) calls it every 10 minutes. A Snowflake task was the first choice but needs account-level task privileges for `N8N_AGENT_ROLE`, which were not granted. | 2026-12-07 | Jamaal asked for full coverage of all activities in the change log, including team and product deletions. |
| DEC-30 | **Public intake site with a human gate.** A step-by-step website (S3 + CloudFront, `https://dephox829dd3d.cloudfront.net`, code in `web/`) collects team and data product requests one question at a time, previews every Snowflake name with the same `naming.js`, and posts to n8n (`Minerva – Web API`, `DN4PvReY30LuqEjm`). No sign-in: the site shows names only, never emails or descriptions. Each request is stored in `WEB_SUBMISSION` as PENDING_REVIEW with one AI check attached; a reviewer in `MINERVA_CONFIG.WEB_REVIEWERS` (Jamaal) approves or rejects through a one-time link. Approve runs the same Save Team / Register Data Product workflows the Orchestrator uses. Abuse controls: WAF per-IP rate limits, a bot-trap field, server-side length caps, and an origin key so n8n only answers CloudFront. Okta is untouched and remains the Snowflake sign-in only. | 2026-12-07 | Jamaal asked for a granular alternative to the chat so people are not asked for everything at once, public access, and human approval before anything is created in the sandbox. OC-26. |
| DEC-29 | **Okta provisioning is hands-off and never blocks Snowflake access.** No admin approval exists in the flow: people are created, activated and added to the Minerva group (which assigns the Snowflake SAML app). Accounts left STAGED by an earlier failure are activated on the next run. Okta sends the activation link to the person only when trial mode is off (fails closed) or the address is allowlisted. An Okta failure (e.g. the org's active-user limit) is recorded as `OKTA_PROVISION_FAILED` in `AUDIT_EVENT` and does not fail Save Team, Git Ingest or the Orchestrator; re-running Provision All Teams retries it. | 2026-12-07 | The Okta org hit its active-user limit while FOOD_LATAM was set up, which aborted team saves after Snowflake access was already granted. |
| DEC-28 | **Owning entity comes from a controlled list** (`REF_OWNING_ENTITY` + `V_OWNING_ENTITY`, migration 033). Levels ENTERPRISE (the area: FOOD, SPEC, AGT, CORP) > FUNCTION (added by a data steward) > SUBGROUP (the team; every active team is added automatically by the view). A product may be owned by its team or any entity above it, never a sibling team. Registration (Orchestrator, Form, Git Ingest) rejects anything else and returns the team's choices; stored values are kept on re-provisioning. Area-level products are relabelled FUNCTION → ENTERPRISE. | 2026-12-07 | Unblocks owning entity without waiting for Minerva `abbreviations.yaml`; that file later loads into the same table (functions and subgroup abbreviations). OC-25. |
| DEC-27 | **Persona access under DEC-24/25 (applies D-6).** People get only `_DATACONSUMER` or `_DATAENGINEER` (Data Engineers only; Architects are Technical Analysts, i.e. consumers). Engineers write `CMP_` tables/views in DEV only, never create schemas, never touch `LH_`; read-only in QA, consumer in PRD. Nobody human owns anything: the legacy `_OWNER` tier is retired and `REF_ROLE_ACCESS` holds DATAENGINEER/DATACONSUMER. SND product databases carry no persona grants (OC-08). | 2026-12-07 | Built in `n8n/lib/naming.js` (`buildTeamDdl`, `buildMemberGrants`); used by the Promoter and (since the 031/032 run on 2026-12-07) the Access Provisioner. |
| DEC-26 | **Source systems come from a controlled list** (`SOURCE_CATALOG` in `n8n/lib/naming.js`, seeded to `REF_SOURCE_SYSTEM`): ERPs, SaaS, plant historians, databases, APIs/streams and file sources (CSV, flat file, Excel, SharePoint, SFTP, S3, ADLS …). The code is the abbreviation used in `LH_` schema names (e.g. Salesforce = `sfdc`). The Form shows pull-downs, the Orchestrator offers the list, and unknown names are rejected with suggestions; `other: <name>` is stored as a steward proposal. | 2026-12-07 | Jamaal asked for pull-downs to protect data quality and naming. Codes are proposals until Minerva `abbreviations.yaml` is available. |
| DEC-25 | **One Snowflake database per data product per environment** (`[OWNING_ENTITY]_[PRODUCT_NAME]_[ENV]`), created at registration in **SND** as empty containers and then per environment on promotion. Inside it, `LH_` schemas (raw + raw_serving per source, owned by `_PROCINGESTIONENGINEER`) and `CMP_` schemas (curated / serving / internal, owned by `_PROCDATAENGINEER`) reproduce the Minerva lakehouse/compute accounts. SND and DEV warehouses are always XSMALL. Raw data is loaded only by the ingestion workflow; no shared lakehouse database and no views. Teams have no database. | 2026-12-07 | OC-24; amends OC-08 and DEC-11. Snowflake has no sub-schemas, so prefixes + ownership replace them. |
| DEC-24 | **Minerva Multi-Account Naming Convention adopted, translated to Snowflake** (`naming-conventions.md`). AWS-only objects (accounts, buckets, prefixes, crawlers, federation roles, workgroups) get no naming rule. Schema names follow the Minerva Glue database names (lakehouse placement superseded by DEC-25). One `ENV` token: SBX=`snd`, DEV=`dev`, UAT=`qa`, PROD=`prd`. Registration records source system + instance. Existing objects are renamed, not grandfathered. | 2026-12-07 | OC-23. Resolves AC-10. Jamaal approved A–C. |
| DEC-23 | All open decisions resolved to their defaults: D-1 adopt T0/T1 tiers; D-2 Jamaal signs standing rules (12-month expiry); D-3 elevated write 8h/DPM; D-6 rename roles; D-7..D-14 per the intake docs. | 2026-12-07 | Jamaal: "keep the defaults for all open questions." |

**Open decisions:** none. All resolved to defaults on 2026-12-07 (DEC-23). D-1 adopting the T0/T1 tiers relaxes plan→approve→act for T0/T1 actions only; the hard guardrails are unchanged. These are approved to build, not yet built.

---

## 2. Current build inventory

See [`../n8n/README.md`](../n8n/README.md) for every workflow ID and credential ID.

**Snowflake:**
- Account `TPRFGUJ-JNC76647`, service user `N8N_SVC` (key-pair auth), role `N8N_AGENT_ROLE`, schema `MINERVA_AGENTIC.TEAM_SETUP`.
- Key tables:
  - `TEAM`, `TEAM_MEMBER`, `DATA_PRODUCT`, `AUDIT_EVENT`, `MINERVA_CONFIG`
  - `PROMOTION_GATE`, `PROMOTION_EVENT`, `SIMULATION_RUN`, `PROMOTION_SCHEDULE`, `APPROVER_ASSIGNMENT`
  - `NOTIFICATION_LOG`, `CHANGE_REQUEST` (sequence `CHG_SEQ`), `ACCESS_GRANT_LOG`
- Views: `V_PROMOTION_HISTORY`, `V_ENVIRONMENT_STATUS`, `V_CHANGE_LIST`, `V_ACCESS_GRANTS_ACTIVE`, `V_TRIAL_SHOWCASE`.
- Config keys: `TRIAL_MODE`, `TRIAL_EMAIL`, `OKTA_EMAIL_ALLOWLIST`.

**Okta:** org integrator-9977563, app `0oa1akse94fWzO9GB698`, group "Minerva Snowflake Users" `00g1aktmi36kbtXno698`.

**GitHub:** org `Minerva-Agentic`. Area repos `minerva-food`, `minerva-spec`, `minerva-agt`, `minerva-corp`; control repo `minerva-teams`; this repo `minerva-agentic-platform`.

**Demo flow:**
1. Orchestrator chat (create a team or product) → lands in SBX.
2. Approvals form (confirm, sign off, schedule PROD).
3. Runner (automatic simulation and PROD promotion).
4. Evidence: [TRIAL] emails and `V_TRIAL_SHOWCASE`.

---

## 3. Known gaps and caveats

1. No end-to-end promotion has run yet. The first test is: Approvals form → team CORP_EHS → Confirm registration.
2. SBX objects keep their legacy names (`CORP_EHS_DB`) until the DEC-24 rename to `CORP_EHS_SND` is built (gap 13).
3. The UAT simulation is a stub.
4. The approvals form takes a typed email, not SSO, so it does not verify the approver's identity.
5. `CHANGE_REQUEST.ACTUAL_START` is approximate (10 seconds before close), so implementation time is not truly measured.
6. Grants made at team creation (Save Team → Provision Access) are not yet written to `ACCESS_GRANT_LOG`. Only promotion grants are.
7. The DEV → UAT ingestion gate does not yet require assessment IDs (DEC-18 enforcement).
8. Change records are created only at promotion. There are no pre-approval "Assess / Authorize / Scheduled" states yet. PROD schedules live in `PROMOTION_SCHEDULE`.
9. The v2 tiers (APPROVAL_POLICY, evaluate_policy, split tools) are designed, not built.
10. Grant expiry and revocation are recorded but not enforced (no reconciliation job yet).
11. The base Snowflake DDL (pre-2026-12-07 tables) is not yet captured in `snowflake/migrations/`.
12. ~~n8n workflow JSON is not yet exported.~~ Done 2026-12-07 (`scripts/export_n8n.sh`, 19 workflows). The Orchestrator is an Agent and isn't exported.
13. Naming (DEC-24) is built across registration (Orchestrator tool, Team Setup Form, Git Ingest/Publisher), the Product Provisioner (SND) and the Environment Promoter (DEV/QA/PRD from `RESOLVED_NAMES`). Source systems use the controlled list (DEC-26). Still open: the source PDF clips the convention tails (interim `_[DATA_LAYER]` used); the owning entity comes from the owning-entity list (DEC-28, migration 033, run 2026-12-07); the Minerva `abbreviations.yaml` (internal Git) is still needed to add functions and official subgroup abbreviations to it, and to confirm the source codes.
14. Product databases (DEC-25) are built: SND at registration (Product Provisioner), DEV/QA/PRD on promotion (Environment Promoter rewritten 2026-12-07 on `naming.js`; the old inline names, all-XSMALL warehouses, DEV `CREATE SCHEMA` for engineers, ARCHITECT-as-engineer and suffix-inferred grant level are gone). Migration 031/032 (`Minerva – Naming Migration`, `t9HIyvUyFSEzpedK`) ran on 2026-12-07: CORP_EHS sandbox objects renamed, `CORP_EHS_DB`/`CORP_EHS_OWNER` retired, source list seeded, and the new Access Provisioner reconciled grants (both members are `CORP_EHS_SND_DATACONSUMER`; the Architect's DATAENGINEER grant was revoked per D-6). The Orchestrator agent with the source list is published. A product registration has not yet been run end to end.

---

## 4. Handoff plan for Claude Code

**Goal:** finish the build from this repo, close the gaps above, and keep n8n as the runtime.

1. **Export and version.** Run `scripts/export_n8n.sh` to export all workflows into `n8n/workflows/`. Capture the base Snowflake DDL as `snowflake/migrations/000_base_schema.sql`.
2. **Replace inline SQL string-building** in Code nodes with parameterized, tested modules where feasible. Add unit tests for the planning functions: Plan Promotion, Record Promotion, Notifier recipient resolution.
3. **Close gaps 5–8:**
   - Measure real start and end times.
   - Log team-creation grants.
   - Add the assessment-ID check at the DEV → UAT ingestion gate.
   - Create change records at gate open and scheduling, with full state transitions.
4. **Build the reconciliation job:** Git ↔ Snowflake ↔ grant log ↔ Okta drift, grant expiry and auto-revoke.
5. **SSO for the approvals form**, so the approver is the authenticated user.
6. **Decide D-1 / D-2 / D-3 / D-6 with Jamaal**, then implement v2 tiers if adopted. Log any new departures as OC entries.
7. **Keep trial mode on** until Jamaal says the platform is ready for real testing. Going live = set `MINERVA_CONFIG.TRIAL_MODE = 'false'` and widen `OKTA_EMAIL_ALLOWLIST`.
8. **Add n8n canvas screenshots** to `docs/diagrams/n8n/` for the portfolio walkthrough.

**Guardrails Claude Code must keep:**
- No human PROD write.
- Humans are never added to Proc roles.
- Trial mode fails closed.
- Every agent action is logged.
- Every organizational departure goes in the OC register.
