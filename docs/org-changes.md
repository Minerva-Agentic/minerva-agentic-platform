# Minerva Agentic-First Organizational Change Register

**Purpose:** a running log of every place where the Minerva agentic design deliberately departs from the human-first Minerva operating model, so the organization fits Agentic AI. Each entry records what the human-first model did, what the agentic-first model does, why it is still controlled, and its status.

**How to use:** add a new `OC-nn` entry whenever a design decision changes who does the work, who decides, or which system of record is used. Never delete entries; mark them *Superseded* instead.

**Status values:** Implemented · Designed (not yet built) · Proposed (awaiting decision) · Superseded

**Related docs:** `policy-rules.md` (v1 rules), `policy-optimizations.md` (v2 tiers), `environments.md`, `system-overview.md`, `decisions-and-handoff.md`.

---

## Summary

| ID | Change | Replaces | Status | Date |
|---|---|---|---|---|
| OC-01 | Agents are the programmatic (Proc) identities | Humans as primary actors | Implemented | 2026-12-04 |
| OC-02 | Orchestrated agent team, not a swarm; humans set intent | Manual multi-team coordination | Implemented | 2026-12-02 |
| OC-03 | Autonomous subgroup matching | Manual team assignment | Implemented | 2026-12-03 |
| OC-04 | Git as system of record, agent PRs auto-merge after validation | Manual record keeping, reviewer-merged changes | Implemented | 2026-12-04 |
| OC-05 | Identity on demand via Okta + SSO-only Snowflake | Pre-provisioned platform accounts | Implemented | 2026-12-05 |
| OC-06 | Access grants executed directly in Snowflake by the agent, logged in `ACCESS_GRANT_LOG` | SailPoint request → reviewer → role assignment | Implemented (promotion grants) | 2026-12-07 |
| OC-07 | Policy-as-code approvals and autonomy tiers (T0–T3) | Per-request human approval | Decided (D-1) | 2026-12-07 |
| OC-08 | Sandbox is registration-only | Sandbox as a build area | Implemented | 2026-12-07 |
| OC-09 | Per-item promotion at the moment of human approval | Batched releases / scheduled CAB | Implemented | 2026-12-07 |
| OC-10 | Two named approvers for DEV → UAT (ingestion + design) | Single release sign-off | Implemented | 2026-12-07 |
| OC-11 | UAT simulations auto-nominate for PROD; human sets only date/time | Human-run UAT and promotion request | Implemented (simulation stubbed) | 2026-12-07 |
| OC-12 | Agent-generated change management in Snowflake + Git (`CHANGE_REQUEST`) | ServiceNow change records written by hand | Implemented | 2026-12-07 |
| OC-13 | Ingestion pipeline testing in DEV before GIS/Privacy assessments finish | Block all development until assessments complete | Decided (gate check not built) | 2026-12-07 |
| OC-14 | Notifications are automatic for every agent action | People chasing status | Implemented | 2026-12-07 |
| OC-15 | Trial mode: all platform communications routed to the demo owner | n/a (go-live safety control) | Implemented | 2026-12-07 |
| OC-16 | Role renames: Data Owner → Data Product Manager; Architect → Technical Analyst | Legacy role names | Decided (D-6) | 2026-12-07 |
| OC-17 | External enterprise systems (Atlan, Clarizen) treated as stubs | Manual entry into each system | Decided | 2026-12-07 |
| OC-18 | Data product intake by conversation, not a 20-field form | Minerva Central intake form + Intake & Discovery queue | Decided (D-7, D-14) | 2026-12-07 |
| OC-19 | Verify, don't attest: PII/prohibited detection by profiling the actual source | Self-declared classification on a form | Decided (D-11) | 2026-12-07 |
| OC-20 | Continuous re-screening on schema/data drift, with auto-quarantine | Point-in-time intake review | Decided (D-12) | 2026-12-07 |
| OC-21 | Column-level lineage derived from the pipeline, with reverse-lineage and retention propagation | Declared domains/source fields on a form | Decided (D-13) | 2026-12-07 |
| OC-22 | Compliance as code: enforced promotion gates + live posture view + retention jobs | Filled form plus a reviewer's memory | Decided | 2026-12-07 |

Entries OC-18 to OC-22 come from the data product registration design (`product-intake-design.md`, `intake-optimization-pass2.md`). OC-19 to OC-22 are the agentic-unique core; OC-18 is a convenience layer. All open decisions were resolved to their defaults on 2026-12-07; "Decided" statuses mean approved to build, not yet built.

---

## Entries

### OC-01 Agents are the Proc identities
- **Human-first:** people create schemas, tables and grants; the Proc role is a background utility.
- **Agentic-first:** every write runs under a `TYPE = SERVICE` identity (`N8N_SVC` → `N8N_AGENT_ROLE` → `<TEAM>_<ENV>_PROC`), which owns all objects. Humans never get write access through the agent.
- **Control:** policy §1.6 already restricts the Proc role to programmatic use; key-pair auth; every action logged.

### OC-02 Orchestrated agent team
- **Human-first:** a platform analyst coordinates team setup, registration and provisioning across tools.
- **Agentic-first:** one Orchestrator agent plans and calls specialist tools (lookup, save_team, register_data_product); writes show a plan and need approval in chat.
- **Control:** deterministic tools, approval on write tools, audit trail.

### OC-03 Autonomous subgroup matching
- **Human-first:** an admin decides which subgroup a new team belongs to.
- **Agentic-first:** the matching agent decides with full autonomy and records its reasoning.
- **Control:** the decision is recorded in Snowflake and in the Git PR, and can be reversed by a human PR.

### OC-04 Git as the system of record
- **Human-first:** changes are recorded in tickets and spreadsheets and reviewed before merging.
- **Agentic-first:** every agent change opens a PR in the area repo and auto-merges after validation. Human PRs are ingested by webhook and applied.
- **Control:** validation before merge, HMAC-verified webhook, full lineage in Snowflake.

### OC-05 Identity on demand
- **Human-first:** members need an existing platform account before they can be added.
- **Agentic-first:** registering a member creates an Okta account, adds it to the Snowflake group and enables SSO login immediately. Snowflake access is SSO-only.
- **Control:** authentication policy `MINERVA_SSO_ONLY`; email allowlist during trial.

### OC-06 Access grants without SailPoint
- **Human-first:** access request → SailPoint IdentityIIQ ticket → reviewer → role assignment, which takes days.
- **Agentic-first:** we assume SailPoint does not support agentic approvals. The agent applies role-based grants directly in Snowflake based on the persona matrix (read for analysts and consumers; create for engineers in DEV; admin for the data owner).
- **Control:** role-based grants only, never direct object grants to people. `ACCESS_GRANT_LOG` records member, role, justification, approver, linked change number, status and a 12-month expiry; it stands in for the SailPoint request ID (AC-02). Resolves open question Q-11 as an assumption.
- **Gap:** grants made at team creation (Save Team → Access Provisioner) are not yet logged; only promotion grants are. Expiry is recorded but not enforced.

### OC-07 Policy-as-code approvals and autonomy tiers
- **Human-first:** the accountable persona approves every request.
- **Agentic-first:** T0 autonomous, T1 standing-approved rule, T2 one-click human decision, T3 prohibited. See `policy-optimizations.md` §2.
- **Status note:** designed. The Orchestrator currently still follows plan → approve → act, as instructed on 2026-12-04.

### OC-08 Sandbox is registration-only
- **Human-first:** sandbox is a free build area.
- **Agentic-first:** everything lands in SANDBOX as a registration. No ingestion or design work happens there.
- **Control:** the Product Provisioner registers in sandbox only and creates no schema.

### OC-09 Per-item promotion at approval
- **Human-first:** items wait for a release window or a CAB meeting.
- **Agentic-first:** SBX → DEV and DEV → UAT happen automatically for each item the moment its human approval is recorded (for example, 5 products today, 10 tomorrow).
- **Control:** `PROMOTION_EVENT` records the timestamp, trigger type and approver email for every promotion.

### OC-10 Two named approvers for DEV → UAT
- **Agentic-first:** an ingestion approver and a design approver must both sign. The item promotes when the second signature arrives.
- **Control:** `PROMOTION_GATE` and `APPROVER_ASSIGNMENT`.

### OC-11 Simulations nominate for PROD
- **Human-first:** people run UAT and raise promotion requests.
- **Agentic-first:** the Environment Runner runs simulations and auto-nominates passing products. A human sets only the PROD date and time, and the agent executes on schedule.
- **Status note:** the simulation is a stub today.

### OC-12 Agent-generated change management (ServiceNow stand-in)
- **Human-first:** a person writes a ServiceNow change record, gathers evidence and attends CAB.
- **Agentic-first:** the Environment Promoter creates a `CHANGE_REQUEST` (CHG number) on every promotion:
  - **Change types:** Standard for SBX → DEV; Normal for DEV → UAT and UAT → PROD; Emergency when triggered that way.
  - **Risk:** LOW (DEV), MEDIUM (UAT), HIGH (PROD).
  - **Approvals:** the gate decisions are the change approvals; approver and source are recorded.
  - **Evidence:** Snowflake objects created, gate IDs, n8n execution, errors; Git PRs are joined in `V_CHANGE_LIST`.
  - **Closure:** closed immediately as Successful or Failed with a validation summary.
  - **ServiceNow later:** pushing records to ServiceNow would be an optional one-way sync.
- **Gaps:** records are created only at promotion (no Assess/Authorize/Scheduled states yet); `ACTUAL_START` is approximate.
- Resolves open question Q-12 as an assumption.

### OC-13 Ingestion testing in DEV before assessments complete
- **Human-first (Minerva policy as written, §1.5):** GIS security and privacy assessments must be complete "prior to development start". Read strictly, no DEV work happens until they return.
- **Agentic-first:** engineers may build and test ingestion pipelines in DEV while the assessments run. The assessment IDs become a required input to the **ingestion approver's DEV → UAT sign-off**, so nothing reaches UAT or PROD without them. Agents draft and submit the assessment packs in parallel.
- **Why:** removes weeks of idle waiting. The risk-bearing step, moving toward production use, stays gated.
- **Control:**
  - prohibited-data screening still runs on every ingestion in DEV
  - DEV access is limited to the team
  - the agent blocks DEV → UAT promotion until the assessment IDs are recorded
- **Resolves:** open question Q-10 and decision D-5 (changed from the "Block" default to "Allow in DEV").
- **Status:** decided. Enforcement of the assessment-ID check at the DEV → UAT gate is still to be built.

### OC-14 Automatic notifications
- **Agentic-first:** every promotion, decision, nomination, registration and team change emails the approver and the informed parties through the Notifier (Gmail), and is logged in `NOTIFICATION_LOG`.

### OC-15 Trial mode
- **Agentic-first control:** until the platform owner declares it ready for real testing (`TRIAL_MODE='false'`), every communication goes only to the demo owner. Each email is tagged `[TRIAL]` and lists its intended recipients. The system fails closed: any other value means trial mode. `V_TRIAL_SHOWCASE` gives a timeline for stakeholder demos.

### OC-16 Role renames
- Data Owner → Data Product Manager; Architect → Technical Analyst, matching the policy's personas. Designed (decision D-6); CORP_EHS migration is pending.

### OC-17 Enterprise systems as stubs
- Atlan and Clarizen are represented by stored IDs and agent-drafted packs in Snowflake (decision D-4). SailPoint and ServiceNow were originally stubs too; OC-06 and OC-12 replaced them with working in-platform equivalents.

### OC-18 Intake by conversation, not form
- **Human-first:** ~20 typed fields across a four-step form, then a wait in the Intake & Discovery queue.
- **Agentic-first:** an 8-question conversation where the agent looks up what exists, proposes what it can infer, and asks only for business intent and accountability; the intake record (`PRODUCT_INTAKE`) is still produced and still gates promotion.
- **Control:** every inferred value is shown with its source in the plan; Confidential/Restricted, PI and prohibited-data hits always need explicit human confirmation.
- **Note:** convenience layer, not the agentic core (see OC-19..22). A form could feed the same record.

### OC-19 Verify, don't attest (private data safety)
- **Human-first:** the requestor declares classification and PI on a form, from memory; undeclared or unknown PII slips through. A form cannot read the data.
- **Agentic-first:** a deterministic profiler runs read-only against the actual source columns and compares found PII/prohibited data to what was declared, before registration and before each promotion. Prohibited hit → block and route to the human exception path (GIS + Privacy).
- **Control:** runs under the `_PROC` service identity; logs only metadata (column, detector, match rate, row count) — never raw values, never egress. The exception decision stays human (PD-03).

### OC-20 Continuous re-screening (private data safety)
- **Human-first:** intake is point-in-time; source drift adds a PII column that no one re-reviews until, maybe, an annual review.
- **Agentic-first:** the screen is bound to the product and re-runs on every ingestion/schema change. A new prohibited column auto-quarantines the product (block promotion, revoke consumer read in DEV/UAT) and escalates.
- **Control:** AC-11 continuous monitoring; every re-screen writes a dated result.

### OC-21 Lineage from the pipeline (data lineage)
- **Human-first:** "Data Domains" and "Source System" typed on a form — coarse, self-reported, stale.
- **Agentic-first:** column-level lineage derived from the MEF/dbt models and/or Snowflake `ACCESS_HISTORY`/`OBJECT_DEPENDENCIES` after each run, stored in `LINEAGE_EDGE` and refreshed per run. Enables reverse-lineage impact analysis (a prohibited source column → every downstream product and consumer), retention propagation (L-02), and access provenance.
- **Control:** correct by construction because it is read from the code and run history, not declared.

### OC-22 Compliance as code (legal compliance)
- **Human-first:** compliance = a filled form plus a reviewer's memory; evidence scattered and point-in-time.
- **Agentic-first:** each required artifact (classification, PI tags, prohibited screen clean-or-exception-ID, retention code, GIS/privacy assessment IDs) is checked programmatically at the promotion gate; a live `V_COMPLIANCE_POSTURE` view flags drift; retention jobs purge/anonymize on `RETENTION_CODE`.
- **Control:** the change record carries the evidence; missing evidence blocks promotion with a reason.
