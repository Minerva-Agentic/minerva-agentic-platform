# Snowflake

Account `TPRFGUJ-JNC76647`. Service user `N8N_SVC` (key-pair auth) with role `N8N_AGENT_ROLE`. Schema `MINERVA_AGENTIC.TEAM_SETUP`.

The migrations here are the DDL the setup workflows ran, kept as scripts so they can be reviewed and replayed. **The base schema created before 2026-12-07 is not yet captured.** That covers the tables `REF_AREA`, `TEAM`, `TEAM_MEMBER`, `TEAM_REQUEST`, `AUDIT_EVENT`, `REF_ROLE_ACCESS`, `ACCESS_GRANT`, `OKTA_ACCOUNT`, `MINERVA_CONFIG` and `DATA_PRODUCT`, plus the environment-model tables. Next step: generate them with `SELECT GET_DDL('SCHEMA', 'MINERVA_AGENTIC.TEAM_SETUP')` and save the result as `000_base_schema.sql`.

| File | Source workflow | Creates |
|---|---|---|
| `010_trial_mode.sql` | Trial Mode Setup (mPFpUXUwXGcVzmhH) | `NOTIFICATION_LOG`, trial config keys |
| `020_change_management.sql` | Change Management Setup (Sm6DRqVauSLYBiLl) | `CHG_SEQ`, `CHANGE_REQUEST`, `ACCESS_GRANT_LOG`, `V_CHANGE_LIST`, `V_ACCESS_GRANTS_ACTIVE`, `V_TRIAL_SHOWCASE` |
| `030_product_naming.sql` | Product Naming Setup (xV2asiUCEI1mjBos) | `DATA_PRODUCT` naming columns (`OWNING_ENTITY`, `DATA_LAYERS`, `SERVING_PURPOSE`, `SOURCE_IDS`, `RESOLVED_NAMES`, …), `SOURCE_REGISTRY`, `V_PRODUCT_NAMES`, 8 object tags (DEC-24) |
| `031_source_catalog_and_rename.sql` | Naming Migration (t9HIyvUyFSEzpedK) — **generated**; applied 2026-12-07 (n8n executions 128 and 130; the source-list seed failed in 128 and was fixed and re-run in 130) | `REF_SOURCE_SYSTEM` (controlled source list, DEC-26), `REF_ROLE_ACCESS` to DATAENGINEER/DATACONSUMER (DEC-27), and the DEC-24 rename of CORP_EHS: `CORP_EHS_WH`→`CORP_EHS_SND_WH`, `_READER`→`CORP_EHS_SND_DATACONSUMER`, `_ENGINEER`→`CORP_EHS_SND_DATAENGINEER`, `_OWNER` retired, `CORP_EHS_DB` dropped only if empty. Writes CHANGE_REQUEST, AUDIT_EVENT, ACCESS_GRANT_LOG. |
| `033_owning_entity.sql` | Naming Migration (t9HIyvUyFSEzpedK) — **generated**; applied 2026-12-07 (execution 135) | `REF_OWNING_ENTITY` (four enterprises seeded; functions added by a steward) and `V_OWNING_ENTITY` (adds every active team as a SUBGROUP), DEC-28; area-level products relabelled ENTERPRISE |
| `034_web_intake.sql` | Naming Migration (t9HIyvUyFSEzpedK) — **generated**; applied 2026-12-07 (execution 241) | `WEB_SUBMISSION` (public intake requests awaiting a reviewer, DEC-30) and config rows `WEB_REVIEWERS`, `WEB_BASE_URL` |
| `035_change_log_coverage.sql` | Naming Migration (t9HIyvUyFSEzpedK) — **generated**; applied 2026-12-07 (execution 324) | `CHANGE_REQUEST` gains `ACTIVITY`, `SOURCE_TABLE`, `SOURCE_ID`, `ACTOR`; `REF_CHANGE_ACTIVITY`; `CHANGE_LOG_SYNC_RUN`; procedure `SP_SYNC_CHANGE_LOG`; `V_CHANGE_LIST` adds the new columns (DEC-31) |
| `036_target_platform.sql` | Naming Migration (t9HIyvUyFSEzpedK) — **generated**; applied 2026-12-09 (execution 1090) | `TEAM.TARGET_PLATFORM` (default `SNOWFLAKE`); `REF_TARGET_PLATFORM` (what the intake site offers); `PLATFORM_ENVIRONMENT` (one row per platform and stage); change-log activities for platform events (DEC-32). Main workflows act only on `SNOWFLAKE` teams. |

**Going live** means leaving trial mode: `UPDATE MINERVA_AGENTIC.TEAM_SETUP.MINERVA_CONFIG SET CONFIG_VALUE='false' WHERE CONFIG_KEY='TRIAL_MODE';`. Only do this on Jamaal's instruction.
