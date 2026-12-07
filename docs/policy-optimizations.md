# Minerva Agentic-First Policy Optimizations (v2)

**Companion to:** `policy-rules.md` (v1). Rule IDs below (P-, AC-, E-, C-, PD-, PV-, I-, MD-, Q-, L-, A-) refer to v1.

**Goal:** keep every v1 rule grounded in the *Minerva Platform Policy*, but change the *process*:
- **From human-first:** people queue, review and click.
- **To agent-first:** agents verify, act, record evidence, and escalate only where the policy names a human.

**Platform note:** Snowflake stands in for AWS SageMaker Unified Studio. This remains the only deviation from the platform itself.

**Organizational deviations:** deliberate departures from the human-first operating model (SailPoint, ServiceNow, the timing of assessments) are logged in `org-changes.md`.

---

## 1. The core reframing

The policy already prefers machines over humans for the highest-risk work:

- "No Human users get write access unless they go through elevated permissions approval" (§1.6).
- "Data Products can only be created or modified via data pipelines" (§1.6 (3c), Note).
- The **Proc Data Engineer** is a "programmatic role for data engineering workflows only" and "human users must not be added" (Acronyms).

The two readings differ:
- **Human-first reading:** the Proc role is a background utility, and humans are the actors who queue for approvals.
- **Agentic-first reading:** this is inverted, and **the agents *are* the Proc identities.** Humans set intent and remain accountable. Agents do the verification, provisioning, documentation and continuous control work. Humans decide only where the policy explicitly names a human decision.

**Design principle:** *Policy as code, evidence by default, humans decide only at named decision points.*

---

## 2. Autonomy tiers

Every agent action is assigned one tier. Tiers replace the v1 model of "plan → approve → act for every write".

| Tier | Name | Agent behavior | Policy basis |
|---|---|---|---|
| **T0** | Autonomous | Act immediately, log evidence, inform the Informed parties. No approval. | Actions the policy assigns to programmatic roles, or that are read-only or metadata-only |
| **T1** | Standing-approved | Act immediately **under a pre-approved policy rule** that the Accountable persona signed once (policy-as-code). Every action is logged, and the approver is notified with a revoke option. | Approval exists (§1.1 RACI, §1.6) but is granted as a rule, not per request |
| **T2** | Human decision | Agent prepares a complete evidence pack and a one-click decision. A named human (Accountable persona or external authority) decides. | Policy names a human or external decision |
| **T3** | Prohibited | Agent refuses and records the refusal. | Hard prohibitions in the policy |

**What moves where** compared with v1, where every write was effectively T2:

| Action | v1 | v2 | Why it is still policy-grounded |
|---|---|---|---|
| Look-ups, lineage, reconciliation, drift reports | T2-ish (ask first) | **T0** | Read-only; §1.6 Compliance & Monitoring calls for continuous monitoring |
| Create and maintain team containers in **DEV** (zones, roles, warehouses) | T2 | **T0** | §1.6 (4): Proc role creates and manages schema-level objects; DEV is the development environment |
| Create and update **metadata, tags, data contracts, catalog entries** | manual | **T0** | §1.13 makes them mandatory but does not require a human to type them. The agent does it and the DPM is notified. |
| Grant and revoke roles for **service (Proc) identities** | T2 | **T0** | §1.6 (4): programmatic access is the intended path |
| Human **read** access matching the persona matrix on **Internal-classified** products of their own team | T2 | **T1** | §1.6: read is the default for analytics roles. The DPM is Accountable (§1.1), expressed once as a standing rule. |
| Add or remove team members (membership record) | T2 | **T1** | Data Leader/DPM accountable; pre-approved for their own team |
| Register a data product (**Public/Internal**) | T2 | **T1** | RACI: Data Leader is accountable for the value case; standing rule "DPM may register Internal products for the team" |
| Build and test **ingestion pipelines in DEV** while GIS/Privacy assessments are pending | blocked | **T0** (DEV only) | OC-13. Assessment IDs are required at the DEV → UAT ingestion sign-off. |
| Promote to **PROD** | T2 | **T2** (one-click) | §1.6/§1.16: structured promotion plus change management (in-platform change records, OC-12) |
| Access to **Confidential/Restricted** data or **PI beyond Business Contact Info** | T2 | **T2** (one-click) | §1.3: classification drives authorization; §1.15: need-to-know |
| **Elevated human write** | T2 | **T2**, time-boxed, auto-revoked | §1.6 RBAC |
| Promote new **ingestion** beyond DEV | T2 | **T2**, with agent-drafted intake/Clarizen/assessment pack | §1.5, §1.7, §1.14 |
| Prohibited-data **exception** | T2 | **T2** external (GIS + Privacy & Responsible AI) | §1.4 |
| Selling data | refuse | **T3** | §1.8 |
| Prohibited data, humans in Proc roles, direct PROD writes, SBX delivery, non-MIF/MEF tooling | refuse | **T3** | §1.4, §1.6, §1.2 |

> Decision needed (D-1): v2 removes the per-request chat approval for T0/T1 actions. This changes the 2026-12-04 instruction that the Orchestrator always asks before acting. See Section 8.

---

## 3. Human-first → agent-first conversions

### 3.1 Approvals: from per-request to policy-as-code
- **Was:** the Accountable persona approves each request in chat or email (A-01).
- **Now:** each Accountable persona signs **standing approval rules**, stored in `MINERVA_GOVERNANCE.APPROVAL_POLICY` (who, which action, which scope, which classification ceiling, expiry, `revoked_at`). The agent evaluates the rule, acts, and sends a notice with a revoke link.
- **Control:** the rule must be signed by the exact Accountable persona from the RACI; every rule has an expiry and a scope; every action records the rule ID it used (A-02); anything outside a rule falls to T2.
- **Rules:** A-01, A-02, AC-01, AC-02.

### 3.2 Access requests: from queue to verified self-service (SailPoint replaced, OC-06)
- **Was:** justification → SailPoint ticket → reviewer → role assignment, which takes days.
- **Now:** the agent collects the business justification (AC-01), checks persona vs. environment matrix (AC-07), classification and need-to-know (AC-08), prohibited data, and the standing rule. It then **executes the role grant directly in Snowflake** and records it in `ACCESS_GRANT_LOG` (requester, justification, approver or rule ID, change number, expiry, revocation). We assume SailPoint cannot support agentic approvals, so the grant log replaces the SailPoint request ID.
- **Control:** role-based grants only (AC-03); no grant without a log entry; every grant has an expiry and auto-recertification (AC-11).

### 3.3 Elevated human write: just-in-time, time-boxed grants
- **Now:** the agent grants `<TEAM>_DEV_ENGINEER_ELEVATED` for a bounded window (default 8h, max 24h) on one-click DPM approval, logs every session, and auto-revokes. Never in PROD.
- **Control:** AC-04, E-03; expiry enforced by nightly reconciliation.

### 3.4 Data products: agents build via pipelines, humans never touch tables
- **Now:** humans commit **declarative product definitions** to the area repo; the agent, as `<TEAM>_<ENV>_PROC_ENGINEER`, materializes tables, views and masking policies, tags them, registers them in the catalog and publishes the product card, all T0 in DEV.
- **Control:** P-04, I-07, MD-01..07.

### 3.5 Promotion to PROD: continuous, evidence-backed promotion (ServiceNow stand-in, OC-12)
- **Now:** the pipeline runs validation, quality checks (Q-01), a contract diff, a prohibited-data scan and an access-impact analysis. The agent **auto-creates the change record** (`CHANGE_REQUEST`, CHG number) with merged PRs and promotion evidence, and asks the Accountable persona for one click. On approval it promotes under the Proc identity, verifies post-deploy, and closes the change. Pushing to ServiceNow would be an optional sync later.
- **Control:** E-01, E-02, E-06 are kept.

### 3.6 Intake, GIS and Clarizen: agent-drafted packs; development no longer waits (OC-13)
- **Now:** the agent assembles the intake pack from the product contract, runs the prohibited-data and duplicate-ingestion screens, and **submits the drafts**. GIS and Privacy review only what the agent could not self-certify.
- **Decision (2026-12-07, resolves Q-10 / D-5):** engineers may build and test ingestion pipelines in **DEV** while assessments are pending. The assessment IDs are required at the **ingestion approver's DEV → UAT sign-off**. This deliberately departs from a strict reading of "prior to development start" (§1.5).
- **Rules:** I-01..I-06; I-02 amended.

### 3.7 Metadata, contracts, tags, catalog: generated and drift-checked
- **Now:** the agent generates contract skeletons from the schema, proposes classification and PI attributes (human confirms only Confidential/Restricted and PI), applies Snowflake tags, registers Atlan, and a drift job blocks promotion on missing metadata.
- **Rules:** MD-01..07, C-01..03.

### 3.8 Prohibited data: automated screening
- **Now:** on every ingestion or product change, including in DEV, the agent scans column names, sample profiles and contract descriptions against the prohibited and sensitive-PI lists (PD-01, PD-02), blocks on a hit, and routes exceptions to GIS + Privacy with evidence (PD-03). Business Contact Information is auto-tagged (PV-01).

### 3.9 Lifecycle and retention: enforced schedules
- **Now:** every dataset carries a `RETENTION_CODE` tag (I-08); the agent schedules purge and anonymization jobs, watches for source-side destruction events, and executes or escalates (L-01..L-04). Owners are informed, not tasked.

### 3.10 Monitoring: continuous reconciliation
- **Now:** nightly reconciliation of Git ↔ Snowflake ↔ grant log ↔ Okta ↔ catalog. Drift is auto-remediated when the fix is T0 and escalated when it is T2. AC-11, E-06.

---

## 4. What cannot be optimized away (policy hard stops)

| Decision | Who | Source |
|---|---|---|
| Prohibited/sensitive PI exception | GIS **and** Global Privacy & Responsible AI Office | §1.4 |
| Promoting new ingestion beyond DEV (Clarizen record, GIS assessment) | GIS; business and technical owners; budget | §1.5, §1.7, §1.14 |
| Elevated human write | DPM one-click | §1.6 |
| Promotion to PROD | Structured promotion + change record | §1.6, §1.16 |
| Manual sources (SharePoint/Excel) | Data Leader alignment | §1.14 |
| Buying external data | Market Data Services / InfoCenter with Procurement and Legal | §1.8 |
| Selling data | CDAS with Law | §1.8 |
| Business data-access decisions | Never the Platform Admin | §1.6 (1b) |

Platform access approval through SailPoint is no longer a hard stop in this design (OC-06). For each hard stop, the agent's job is to make the decision **one click with complete evidence**.

---

## 5. Revised rule set (deltas to v1 only)

| ID | v2 change |
|---|---|
| P-08 | The Accountable persona approves **either** a standing rule (T1) **or** an individual T2 decision; the agent never acts outside one of the two. |
| A-01 | Approval may be a **standing rule**; per-request approval applies only to T2. |
| A-03 | Notification is mandatory for every T0/T1 action, with a revoke option for T1. |
| AC-02 | The agent executes role grants directly in Snowflake and records each in `ACCESS_GRANT_LOG`; this replaces the SailPoint request ID (OC-06). |
| AC-04 | Elevated write is just-in-time, time-boxed (≤24h), DEV only, auto-revoked. |
| AC-11 | Continuous reconciliation with auto-remediation for T0 drift and escalation for T2 drift. |
| E-01 | All DEV creation is T0 under the Proc identity. |
| E-02 | The change record (`CHANGE_REQUEST`) is created by the agent from CI and Git evidence; one-click approval (OC-12). |
| I-01..I-03 | Intake, GIS assessment and Clarizen packs are agent-drafted and agent-submitted. |
| I-02 | Assessment IDs are required before DEV → UAT promotion; DEV ingestion work may proceed while pending (OC-13). |
| MD-01..05 | Metadata, contracts, tags and catalog entries are generated and drift-checked; missing metadata blocks promotion. |
| L-01..L-04 | Retention is enforced by scheduled agent jobs keyed on `RETENTION_CODE`. |
| New **T-01** | Every action records its tier in `AUDIT_EVENT`, plus the `APPROVAL_POLICY` rule ID for T1. |
| New **T-02** | Any action without a matching standing rule is treated as T2 (fail closed). |
| New **T-03** | Standing rules expire (default 12 months), are scoped to one team and one classification ceiling, and can be revoked instantly; re-checked at execution time. |
| New **T-04** | Agents operate only through `TYPE = SERVICE` identities with key-pair auth. |
| New **T-05** | Agent inferences of classification or PI are proposals unless Public/Internal with no PI; otherwise T2. |

---

## 6. Changes to the n8n design

| Component | Change |
|---|---|
| **Orchestrator instructions** | Replace "always show plan and wait for yes" with a tier router: classify → evaluate standing rules → T0/T1 act and report; T2 present the decision; T3 refuse with a § reference. |
| **Tool `requireApproval`** | Off for T0/T1 paths; on for T2. Implement by splitting tools: `*_dev` vs `*_prod` / `grant_elevated` / `approve_restricted`. |
| **`MINERVA_GOVERNANCE.APPROVAL_POLICY`** | rule_id, persona, approver_email, action, team, env, classification_ceiling, expires_at, revoked_at, signed_at, evidence. Seeded by a one-time "policy signing" form. |
| **`ACCESS_GRANT_LOG`** | Built (OC-06). |
| **`CHANGE_REQUEST`** | Built (OC-12). |
| **New tools** | `evaluate_policy(action, context)`; `screen_prohibited_data(contract)`; `reconcile(scope)`. |
| **Roles** | Implement the v1 Section 5 role set; move all writes to `<TEAM>_<ENV>_PROC_ENGINEER`. |
| **Environments** | Done: SBX → DEV → UAT → PROD with per-item promotion. Planned: assessment-ID check at DEV → UAT (OC-13). |
| **Notifications** | Done: trial-mode-aware Notifier. Planned: revoke links. |
| **Reconciliation** | Nightly workflow with auto-fix and escalation lists. |

---

## 7. Expected efficiency gains

| Process | Human-first (typical) | Agentic-first |
|---|---|---|
| Add an analyst with read access | Form → SailPoint ticket → reviewer → admin; days | Agent verifies and grants in Snowflake; minutes |
| Register an Internal data product | Intake form, catalog entry, tags, contract, schema; days–weeks | One declarative definition; minutes |
| Start building an ingestion pipeline | Wait for GIS/Privacy assessments; weeks | Start in DEV immediately; assessments run in parallel |
| Promote to PROD | Hand-written change ticket, CAB review | Auto-created change record with evidence; one click |
| Metadata and catalog upkeep | Periodic, often stale | Generated and drift-checked |
| Access reviews | Quarterly spreadsheets | Nightly reconciliation |
| Prohibited-data compliance | Training and memory | Automated screening on every change |

---

## 8. Decisions for Jamaal

All decisions resolved 2026-12-07 (defaults accepted). "Decided" means approved to build, not yet built.

| # | Decision | Resolution |
|---|---|---|
| D-1 | Adopt tiers T0/T1 so the Orchestrator acts without chat approval for DEV creation, metadata, Proc grants and standing-rule actions. | **Adopt.** The Orchestrator moves to the tier router; T0/T1 act-then-report, T2 one-click, T3 refuse. Relaxes the 2026-12-04 plan→approve→act rule for T0/T1 only; the hard guardrails (no PROD write, no humans in Proc roles, promote only via the Promoter) stay. |
| D-2 | Who signs standing rules in the sandbox, and their default expiry. | **Jamaal signs; 12-month expiry.** |
| D-3 | Elevated write window and approver. | **8h (max 24h), approved by the DPM, DEV only, auto-revoked.** |
| D-4 | Treat Atlan and Clarizen as stubs. SailPoint and ServiceNow replaced in-platform (OC-06, OC-12). | **Decided 2026-12-07.** |
| D-5 | Allow DEV ingestion development before GIS/Privacy assessments complete. | **Decided 2026-12-07: Allow in DEV; assessment IDs gate DEV → UAT (OC-13).** |
| D-6 | Rename roles (Data Owner → Data Product Manager; Architect → Technical Analyst) and migrate CORP_EHS. | **Rename.** Migrate CORP_EHS. |

---

## 9. Open questions (added to v1 §13)

- **Q-10** Resolved 2026-12-07. "Prior to development start" (§1.5) does not block DEV ingestion work; assessments gate DEV → UAT (OC-13).
- **Q-11** Resolved by assumption 2026-12-07. SailPoint does not support agentic approvals; grants run directly in Snowflake with a grant log (OC-06).
- **Q-12** Resolved by assumption 2026-12-07. Change records are kept in-platform as a ServiceNow stand-in (OC-12).
