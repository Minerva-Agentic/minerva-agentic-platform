# infra/databricks

Terraform for Minerva on Databricks (branch `platform/databricks`; design in `docs/databricks/architecture.md`).

| Root | State key | Applied by |
|---|---|---|
| `account` | `databricks/account.tfstate` | hand, once (metastore, audit log delivery) |
| `platform` | `databricks/platform.tfstate` | hand, once (CodeBuild `minerva-dbx-env-deploy`) |
| `envs/snd`, `envs/dev` | `databricks/envs/<env>.tfstate` | hand or CodeBuild, at setup |
| `envs/qa`, `envs/prd` | `databricks/envs/<env>.tfstate` | CodeBuild only, on the first promotion |

State lives in the shared bucket `minerva-tfstate-573509103721` (created by `platform/aws` bootstrap).

Credentials come from the environment, never from files in git:
`DATABRICKS_ACCOUNT_ID`, `DATABRICKS_CLIENT_ID`, `DATABRICKS_CLIENT_SECRET` (account-admin service principal, OAuth M2M), plus
`TF_VAR_databricks_account_id`, `TF_VAR_deployer_principal_id`, `TF_VAR_deployer_application_id`. AWS access is the management account, which assumes `minerva-terraform-exec` in each member account.

Every stage apply needs `-var change_id=<Snowflake CHANGE_REQUEST.CHANGE_ID>`.
