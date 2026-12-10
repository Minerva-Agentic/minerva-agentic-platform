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
| AWS | `Rs9JHxI1WHzCHOHX` Minerva – AWS Name Preview | `platform/aws` | `I9cr3HVeG1UFHFdB` Minerva – AWS Provisioner (both) |
| Databricks | `3lgxNtJtvVLiPSYH` Minerva – Databricks Name Preview | `platform/databricks` | `0rcPGM1iGZxrWWxV` Minerva – Databricks Provisioner (both) |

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

Main provides `n8n/lib/platform_records.js` for this (DEC-38). A provisioner embeds it with `/*@platform_records*/`, after `/*@naming*/`:
- `planTeam` and `planProduct` validate the request and return the same Snowflake statements Save Team and Register Data Product run. They also refuse a team on another warehouse.
- `queueOperations` queues the platform work and writes one `PLATFORM_OPS_QUEUED` audit event.
- `logGroupGrants` records each person's Okta persona group as a PENDING grant.
- `contractResult` returns the output the Web API expects.

Pass `dryRun = 'true'` to get the plan and statements without writing anything.

## Platform operations (DEC-38, migration 038)

`PLATFORM_OPERATION` holds what a platform still has to build, one row per operation: action, stage, target and a JSON spec rendered from the naming rules.

Each platform runs an **Operation Runner** every 15 minutes. It takes a `QUEUED` operation only when:
- the stage's `PLATFORM_ENVIRONMENT.STATUS` is `READY`;
- the product, if any, is `AUTO_APPROVED` or `APPROVED`;
- `MINERVA_CONFIG.<PLATFORM>_RUNNER_ENABLED` is `'true'`. Any other value counts as off.

The runner then:
1. marks the operation `RUNNING`;
2. invokes the platform's executor;
3. records `APPLIED` or `FAILED`, a `PLATFORM_OP_APPLIED` or `PLATFORM_OP_FAILED` audit event (the DEC-31 sync turns it into a change record), and an `ACCESS_GRANT_LOG` row for every grant.

It refuses any grant to a person. Nothing retries on its own: put a `FAILED` row back to `QUEUED` through a logged change.

| Platform | Runner | Executor |
|---|---|---|
| AWS | `HpWQVrYT96Sawiyd` Minerva – AWS Operation Runner | Lambda `minerva-provisioner` (shared services), through `minerva-provisioner-exec` in each workload account |
| Databricks | `gA2thQJiLIZdjf75` Minerva – Databricks Operation Runner | Lambda `minerva-dbx-provisioner` (shared services); OAuth secret in Secrets Manager |

## Turning a platform on

There are two separate switches (DEC-40).

**Open for requests:** set `IS_AVAILABLE = TRUE` through a logged change (a migration or a reviewed change record). The team and product workflow IDs must be registered first (migration 038). Until then the site shows the platform as a preview. Once it is open, the site accepts it as a primary warehouse and approvals hand off to its Provisioner, which writes the records and queues the work. Databricks is open (migration 039); AWS is not.

**Build:** queued work runs only when:
1. the sandbox stage is `READY`;
2. the executor is deployed;
3. the runner is published with its credential;
4. `<PLATFORM>_RUNNER_ENABLED` is `'true'`.

`/api/lists` reports `sandboxReady` for each platform. While it is false, the site tells requesters that the sandbox is still being set up and that their objects are built once it is live.
