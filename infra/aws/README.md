# infra/aws: Minerva on AWS (branch `platform/aws`, never merged into main)

Design: `docs/aws/architecture.md`. Naming: `docs/aws/naming-aws.md`. Decisions: DEC-32, DEC-33 and DEC-34.

| Folder | What it builds | Applied |
|---|---|---|
| `bootstrap/` | Terraform state bucket (management account) | by hand, once; again with `shared_services_id` |
| `org/` | Organization, OUs, SCPs, the 7 accounts, org CloudTrail, budget, `minerva-terraform-exec` in each account | by hand (two-step, see header) |
| `platform/` | Shared services: env deployer (CodeBuild), event bus, alerts, GitHub connection | by hand |
| `envs/snd`, `envs/dev` | Account baselines and stage receipts for SBX and DEV | by hand at setup, with a Snowflake change ID |
| `envs/qa`, `envs/prd` | UAT (on dev accounts) and PROD | **only** by CodeBuild `minerva-env-deploy` on the first promotion |
| `modules/` | `account-bootstrap`, `platform`, `workload-baseline`, `data-env` | — |
| `buildspec/env-deploy.yml` | What CodeBuild runs | — |

```bash
cd infra/aws/envs/dev
terraform init
terraform plan -var change_id=<CHANGE_ID from Snowflake> -var commit_sha=$(git rev-parse HEAD)
```

Never commit `*.tfvars` (account emails) or state. Both are git-ignored.

Terraform version: 1.17.3 (pass the same value as `terraform_version` to `platform/`, so CodeBuild matches).
