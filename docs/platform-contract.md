# Platform contract: one intake site, many warehouses (DEC-37)

People request teams and data products in one place, the public intake site (`web/`, DEC-30), whatever their primary warehouse (DEC-32). Main stays platform-agnostic: it holds no AWS or Databricks code. Each warehouse plugs in by registering n8n workflows in Snowflake.

## Registry

`MINERVA_AGENTIC.TEAM_SETUP.REF_TARGET_PLATFORM` (migrations 036, 037):

| Column | Meaning |
|---|---|
| `PLATFORM` | `SNOWFLAKE`, `AWS`, `DATABRICKS` |
| `IS_AVAILABLE` | TRUE: the site accepts requests for it and approvals hand off to it. FALSE: names can still be previewed. |
| `PREVIEW_WORKFLOW_ID` | Renders names for `/api/preview`. Empty for Snowflake (the site renders those with `naming.js`). |
| `TEAM_WORKFLOW_ID` | Sets up or updates a team after approval. Snowflake: `33KHOAd4LabyRGV4` (Save Team). |
| `PRODUCT_WORKFLOW_ID` | Registers a data product after approval. Snowflake: `fOP01ezdzo52p1vv` (Register Data Product). |

| Platform | Preview workflow | Built from | Team / product workflows |
|---|---|---|---|
| Snowflake | (in the browser) | main | Save Team / Register Data Product |
| AWS | `Rs9JHxI1WHzCHOHX` Minerva – AWS Name Preview | `platform/aws` | not built yet (phase 5) |
| Databricks | `3lgxNtJtvVLiPSYH` Minerva – Databricks Name Preview | `platform/databricks` | not built yet (phase 5) |

## Flow

1. `/api/lists` returns the platforms with `available` and `preview` flags, and each team's `targetPlatform`.
2. The site shows a Primary warehouse step for a new team. A platform that is neither available nor previewable is disabled.
3. `/api/preview` (Web API) validates the answers with `naming.js` exactly as a submission is validated, then runs the platform's preview workflow and returns its rows.
4. `/api/submit` accepts a request only for an available platform and stores it in `WEB_SUBMISSION` with `TARGET_PLATFORM`. A product inherits its team's platform.
5. The reviewer approves (DEC-30). Snowflake requests run main's own workflows; any other platform runs its registered team or product workflow. If the platform is not open, the approval is refused and the request stays pending.
6. The submission is closed with the workflow's result and the submitter is emailed through the Notifier (trial mode applies).

## What a platform workflow must do

**Preview workflow.** Input `request` (string): JSON of the validated request, either `{kind:'TEAM', team}` or `{kind:'PRODUCT', team, owningEntity, product, dataLayers, servingPurpose, sources}`. Output one item: `{platform, title, rows: [{k, v: [string], note}], errors: [string]}`. Pure: no writes.

**Team and product workflows.** Inputs, all strings: `submissionId`, `kind`, `teamName`, `targetPlatform`, `payload` (JSON of the stored request, the same fields Save Team and Register Data Product take), `naming` (JSON), `reviewer`. Output one item. On success it includes `teamName` or `productName` and `next`. On failure it returns `{status: 'rejected', errors: [...]}`, or it throws.

Before returning, a team or product workflow must write Snowflake as main's workflows do:
- the team or product records, with `TEAM.TARGET_PLATFORM` set;
- `AUDIT_EVENT`;
- `CHANGE_REQUEST`;
- `ACCESS_GRANT_LOG` for every grant.

It must keep the hard guardrails: no human write access in PROD, no person in a Proc identity, promotion only through the Environment Promoter.

## Turning a platform on

Set `IS_AVAILABLE = TRUE` together with `TEAM_WORKFLOW_ID` and `PRODUCT_WORKFLOW_ID`, through a logged change (a migration or a reviewed change record). Until then the site shows the platform as a preview.
