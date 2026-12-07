# Data Product Registration — Second Optimization Pass

**Date:** 2026-12-07 · **Status:** Proposed (decisions in §6)
**Builds on:** `product-intake-design.md` (pass 1).
**Reframe:** Pass 1 turned a 20-field form into an 8-question conversation. That is a convenience — a good form could do most of it, and it is **not** where agentic design earns its keep. This pass refocuses on the three things named — **keep private data safe, comply with laws, improve lineage** — and keeps only the agentic work that a human-first design genuinely *cannot* do.

---

## 1. The test for this pass

For each capability: *could a human reasonably do this with a form, a checklist and a quarterly review?* If yes, leave it human-first. If no — because it requires looking at every column of real data, re-checking on every change, or tracing relationships across many products — it is an agentic-unique win and belongs here.

| Capability | Human-first can do it? | Verdict |
|---|---|---|
| Collect sponsor, purpose, business value | Yes (a form) | **Keep human.** Short conversation or the existing form. |
| Propose a name, domains, classification | Partly (human types them) | **Convenience only.** Agent may propose; not the win. |
| Decide a prohibited-data exception | Yes (GIS + Privacy) | **Keep human.** Policy hard stop (PD-03). |
| **Detect** undeclared PII / prohibited data in the actual source | No — needs to read every column | **Agentic (A).** |
| **Re-screen** on every schema/data change | No — a form is point-in-time | **Agentic (B).** |
| **Capture column-level lineage** from the running pipeline | No — humans declare coarse, stale domains | **Agentic (C).** |
| **Enforce** retention, missing-evidence gates, source-destruction propagation | No — needs continuous, graph-wide action | **Agentic (D).** |

Everything agentic below exists to serve privacy safety, legal compliance, or lineage — nothing else.

---

## 2. (A) Verify, don't attest — PII & prohibited-data detection

**Human-first weakness:** the requestor *declares* classification and PI on the form, from memory or the description. Undeclared or unknown PII slips through; identified injury data (prohibited, §1.4) can sit in a column nobody flagged. A form cannot look at the data.

**Agentic-unique:** before registration completes and again before each promotion, a deterministic **profiler** runs read-only against the actual source columns and compares what it finds to what the human declared.

- **Inputs:** column names + a bounded sample, via the source connection, under the `_PROC` service identity only.
- **Detectors:** name heuristics + value patterns for the §1.4 list — SSN, passport/licence, full PAN, biometric markers, GPS coordinates, health/injury terms, ethnicity/religion/political fields — plus Business Contact Info (auto-tag, allowed, PV-01).
- **Output:** per column — detected category, match rate, and declared-vs-found diff. "You marked this No PI; `EMP_INJURY_TYPE` matches identified-injury patterns at 94%."
- **Action:** prohibited hit → **block** and route to the human exception path (GIS + Privacy, T2). Undeclared non-prohibited PII → propose the tag and the masking policy; human confirms.

**Privacy of the scan itself (important):** the profiler logs only **metadata** — column name, matched detector, match rate, row count. Never raw values, never a copy of the sample, never egress from the source account. This is a design constraint, not an option (see D-11).

**Why a human can't:** verification against ground truth, on every column, every time. A reviewer reads a form; the agent reads the data.

---

## 3. (B) Re-screen on change, not once

**Human-first weakness:** intake is a point-in-time snapshot. Source schema drifts — a new PII column appears upstream next quarter — and nothing re-reviews it until, maybe, an annual access review.

**Agentic-unique:** the screen from §2 is **bound to the product** and re-runs on every ingestion and every schema change (hash the source column set; re-screen on change).

- New prohibited column → **auto-quarantine**: block promotion, and in DEV/UAT revoke consumer read until cleared; escalate to the DPM and GIS.
- New non-prohibited PII column → tag, propose masking, notify; promotion blocked until the tag is confirmed.
- Every re-screen writes a dated result, so the compliance posture (§5) is always current.

**Why a human can't:** continuous, event-driven control (AC-11) across every product between review cycles.

---

## 4. (C) Lineage from the pipeline, not the form

**Human-first weakness:** "Data Domains" and "Source System" typed on a form are coarse, self-reported and stale the moment the pipeline changes. That is the lineage practice to improve.

**Agentic-unique:** derive **column-level lineage** from the artifacts that actually run, not from a declaration.

- **Source of truth:** parse the MEF/dbt models in the area repo **and/or** read Snowflake `ACCESS_HISTORY` + `OBJECT_DEPENDENCIES` after each run (see D-13). Bind `product.column ← … ← source.column ← source_system`.
- **Store:** `LINEAGE_EDGE` (from_object, from_column, to_object, to_column, transform, run_id, captured_at) and a `V_LINEAGE_GRAPH` view; refreshed every pipeline run, so it is correct by construction and current.

This unlocks three things a human-maintained lineage table cannot:

1. **Reverse / impact lineage.** A prohibited column is found in a source → trace *every* downstream product and consumer that touches it, and restrict or notify them. One query, not a manual hunt across products.
2. **Retention propagation (L-02).** A source application destroys records → find every product derived from it → trigger purge/anonymize. The policy requires this; no human finds out in time.
3. **Access provenance.** For any consumer grant, show exactly which source columns they can reach and at what classification — evidence for an auditor, generated, not assembled.

**Why a human can't:** lineage that is complete, column-level, and live across a graph of products is beyond hand-maintenance; and reverse-tracing on demand is the whole point.

---

## 5. (D) Compliance as enforced, queryable evidence

**Human-first weakness:** compliance = a filled form plus a reviewer's memory; evidence is scattered and point-in-time.

**Agentic-unique:**
- **Policy-as-code gates.** Each required artifact is a field the promotion gate checks programmatically: classification confirmed, PI tags present, prohibited screen clean-or-exception-ID, retention code, and (at DEV→UAT) GIS + privacy assessment IDs (OC-13). Missing → blocked, with the reason. The change record already carries this as evidence.
- **Continuous posture.** `V_COMPLIANCE_POSTURE`: every product's current state — last screen result and date, open PII without masking, missing assessment IDs, retention status, lineage completeness. Drift is flagged, not discovered.
- **Retention enforcement.** Scheduled job keyed on `RETENTION_CODE` purges/anonymizes on schedule (L-01..L-04); personal data past its window is acted on, not just documented.

**Why a human can't:** a gate that never forgets and a posture view that is always current, versus a review that happens when someone remembers.

---

## 6. What this changes vs pass 1

- **Demote** the 8-question conversation (pass 1 §4) to a thin convenience layer. Keep it, but it is not the headline and needs little build effort — the existing form could feed the same record.
- **Promote** the profiler (A), re-screen (B), lineage capture (C) and enforced gates (D) to the core build. These are the deliverables that make the platform safer and more compliant than the form it replaces.
- Registration still lands in SBX; the heavy agentic work (profile, lineage) runs where the real data is, in DEV, and gates UAT/PROD.

### New org changes to register
- **OC-19 Verify, don't attest.** PII/prohibited detection by profiling the actual source (metadata-only logging), replacing self-declared classification as the control. Human still owns the exception decision.
- **OC-20 Continuous re-screening.** The screen is bound to the product and re-runs on drift, with auto-quarantine on a new prohibited column. Replaces point-in-time review.
- **OC-21 Lineage from the pipeline.** Column-level lineage derived from MEF models / `ACCESS_HISTORY`, with reverse-lineage impact and retention propagation. Replaces declared domains/source fields.
- **OC-22 Compliance as code.** Promotion gates check evidence programmatically; a live posture view and retention jobs replace the filled-form-plus-memory model.

### Decisions
| # | Decision | Default |
|---|---|---|
| D-11 | May the agent profile **actual source data** (read-only, metadata-only logging, no value egress) to verify PII/prohibited, and in which environment? | Yes; in DEV against the real source, under `_PROC`, metadata-only |
| D-12 | On a new prohibited-data hit at re-screen: **auto-quarantine** (block + revoke consumer read) or alert-only? | Auto-quarantine in DEV/UAT; alert-only is not enough for prohibited data |
| D-13 | Lineage source: parse **MEF/dbt models**, read Snowflake **`ACCESS_HISTORY`/`OBJECT_DEPENDENCIES`**, or both? | Both — models for intent, `ACCESS_HISTORY` for ground truth |
| D-14 | Keep the pass-1 conversation, or let the existing Minerva form feed the same `PRODUCT_INTAKE` record and spend the build effort on A–D? | Keep a thin conversation; invest in A–D |
