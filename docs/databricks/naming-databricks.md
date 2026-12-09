# Minerva naming on Databricks (DEC-36)

Rendered by `n8n/lib/naming_dbx.js` from the same registration record as Snowflake (`naming.js`) and AWS. Never build names by hand.

| Object | Pattern | Example (CORP_EHS, product incidents, serving purpose reporting) |
|---|---|---|
| Lakehouse workspace | `minerva-<plat>-lakehouse-001` | `minerva-dev-lakehouse-001` |
| Compute workspace | `minerva-<plat>-compute-001` | `minerva-dev-compute-001` |
| Lakehouse catalog | `lh_<data_env>` | `lh_qa` |
| Raw source schema | `[cdp_]<sys>_<inst>` | `cdp_sap_tcf` |
| Raw serving schema | `<sys>_<inst>_raw_serving` | `sap_tcf_raw_serving` |
| Product catalog | `<oe>_<product>_<data_env>` (≤ 63, DEC-35) | `corp_ehs_incidents_qa` |
| Layer schemas | `curated`, `serving_<purpose>`, `internal` | `serving_reporting` |
| Lakehouse bucket | `<abbr>-<oe>-dbx-src-<acct>` (and `engasset`) | `dev-lh1-corp-ehs-dbx-src-406647706920` |
| Compute bucket | `<abbr>-<oe>-dbx-dp-<acct>` (and `engasset`) | `dev-cmp1-corp-ehs-dbx-dp-767950760209` |
| Platform bucket | `<abbr>-minerva-dbx-uc-<acct>` | `dev-lh1-minerva-dbx-uc-406647706920` |
| Raw location | `raw/<cdp\|current>/<data_env>/<sys>_<inst>/` | `raw/cdp/qa/sap_tcf/` |
| Raw serving location | `raw_serving/<data_env>/src/<sys>_<inst>/` | |
| Layer location | `<layer>/<data_env>/<oe>/<product>/<purpose>/` | `serving/qa/corp_ehs/incidents/reporting/` |
| Storage credential | `minerva_<abbr>_uc` | `minerva_dev_cmp1_uc` |
| External location | `<abbr>_<oe>_<purpose>` | `dev_cmp1_corp_ehs_dp` |
| UC IAM role | `minerva-dbx-uc-<abbr>` | `minerva-dbx-uc-dev-cmp1` |
| Proc service principals | `<oe>_<plat>_procingestionengineer`, `<oe>_<plat>_procdataengineer` | `corp_ehs_dev_procdataengineer` |
| Persona groups | `<TEAM>_<DATA_ENV>_DATAENGINEER`, `_DATACONSUMER` | `CORP_EHS_QA_DATACONSUMER` |
| SQL warehouse | `<team>_<data_env>_wh` | `corp_ehs_qa_wh` |
| Tags | `owning_entity`, `product_name`, `data_env`, `plat_env`, `classification`, `data_layer`, `src_sys_name`, `src_sys_instance`, `cdp` | |

## Deviations from the PDF

- **`dbx` in bucket names (OC-28):** keeps Databricks buckets apart from AWS-warehouse buckets of the same owning entity in the same accounts. The account-ID suffix follows the AWS branch (S3 global uniqueness).
- **Catalog carries DATA_ENV, schemas don't:** Unity Catalog has three levels, so `lh_<data_env>.<source>` replaces `lh_<source>_<data_env>`, and `<oe>_<product>_<data_env>.<layer>` replaces `<oe>_<product>_<data_env>_<layer>`.
- **Service principals stand in for Proc IAM roles**, with the PDF role names.
- **No `scripts` bucket:** code is in Databricks Git folders, sourced from the branch the PDF's ENV variable names.
