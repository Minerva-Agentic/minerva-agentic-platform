# Minerva AWS Organization (management account 573509103721).
#
# Mirrors the Minerva multi-account model (New Naming Convention, "Account Abbreviation Legend"):
# a Lakehouse account and a Compute account per platform environment, plus a shared-services account
# for the platform's own tooling. Accounts are created empty here; their contents are built by
# envs/<env> (snd and dev at setup, qa and prd on the first promotion, DEC-33).
#
# Apply in two steps (provider configs depend on the new account IDs):
#   terraform apply -target=aws_organizations_account.this
#   terraform apply

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
  backend "s3" {
    bucket       = "minerva-tfstate-573509103721"
    key          = "org.tfstate"
    region       = "us-east-2"
    use_lockfile = true
    encrypt      = true
  }
}

variable "account_email_pattern" {
  description = "printf pattern for member-account root emails, e.g. name+minerva-%s@example.com (set in terraform.tfvars, which is git-ignored)"
  type        = string
  validation {
    condition     = strcontains(var.account_email_pattern, "%s")
    error_message = "account_email_pattern must contain %s."
  }
}

variable "monthly_budget_usd" {
  type    = number
  default = 50
}

locals {
  region  = "us-east-2"
  mgmt_id = "573509103721"

  # key = AWS_ACCT_ABBR (Minerva legend); "shr" = shared services (platform tooling, not in the legend).
  accounts = {
    "shr"      = { name = "minerva-shared-services-001", ou = "platform", kind = "platform", plat_env = "shr" }
    "snd-lh1"  = { name = "minerva-snd-lakehouse-001", ou = "sandbox", kind = "lakehouse", plat_env = "snd" }
    "snd-cmp1" = { name = "minerva-snd-compute-001", ou = "sandbox", kind = "compute", plat_env = "snd" }
    "dev-lh1"  = { name = "minerva-dev-lakehouse-001", ou = "nonprod_lakehouse", kind = "lakehouse", plat_env = "dev" }
    "dev-cmp1" = { name = "minerva-dev-compute-001", ou = "nonprod_compute", kind = "compute", plat_env = "dev" }
    "prd-lh1"  = { name = "minerva-prod-lakehouse-001", ou = "prod_lakehouse", kind = "lakehouse", plat_env = "prd" }
    "prd-cmp1" = { name = "minerva-prod-compute-001", ou = "prod_compute", kind = "compute", plat_env = "prd" }
  }

  # Principals allowed to change data. Everything else (people through Identity Center or
  # SageMaker Unified Studio project roles) is read-only wherever these SCPs apply.
  data_writers = [
    "arn:aws:iam::*:role/*_proc*",   # Minerva Proc roles: [OWNING_ENTITY]_[PLAT_ENV]_[ROLE_NAME]
    "arn:aws:iam::*:role/minerva-*", # platform exec roles and the Lake Formation location role
    "arn:aws:iam::*:role/OrganizationAccountAccessRole",
    "arn:aws:iam::*:role/aws-service-role/*",
    "arn:aws:iam::*:role/service-role/AmazonSageMakerProvisioning-*",
  ]
  data_write_actions = [
    "s3:PutObject", "s3:DeleteObject", "s3:DeleteObjectVersion", "s3:RestoreObject",
    "glue:CreateDatabase", "glue:UpdateDatabase", "glue:DeleteDatabase",
    "glue:CreateTable", "glue:UpdateTable", "glue:DeleteTable", "glue:BatchDeleteTable",
    "glue:CreatePartition", "glue:BatchCreatePartition", "glue:UpdatePartition", "glue:DeletePartition", "glue:BatchDeletePartition",
    "lakeformation:GrantPermissions", "lakeformation:BatchGrantPermissions",
    "lakeformation:RevokePermissions", "lakeformation:BatchRevokePermissions", "lakeformation:PutDataLakeSettings",
  ]
}

provider "aws" {
  region = local.region
  default_tags {
    tags = { project = "minerva-agentic", minerva_platform = "aws", managed_by = "terraform", stack = "org" }
  }
}

data "aws_caller_identity" "current" {}

resource "terraform_data" "management_guard" {
  input = data.aws_caller_identity.current.account_id
  lifecycle {
    precondition {
      condition     = data.aws_caller_identity.current.account_id == local.mgmt_id
      error_message = "The org stack runs only in the management account ${local.mgmt_id}."
    }
  }
}

# ---------------------------------------------------------------- organization and OUs
resource "aws_organizations_organization" "this" {
  feature_set          = "ALL"
  enabled_policy_types = ["SERVICE_CONTROL_POLICY"]
  aws_service_access_principals = [
    "sso.amazonaws.com",
    "cloudtrail.amazonaws.com",
    "ram.amazonaws.com",
    "account.amazonaws.com",
  ]
  lifecycle { prevent_destroy = true }
}

resource "aws_organizations_organizational_unit" "minerva" {
  name      = "Minerva"
  parent_id = aws_organizations_organization.this.roots[0].id
}

resource "aws_organizations_organizational_unit" "child" {
  for_each = {
    platform          = "Platform"
    sandbox           = "Sandbox"
    nonprod_lakehouse = "NonProd-Lakehouse"
    nonprod_compute   = "NonProd-Compute"
    prod_lakehouse    = "Prod-Lakehouse"
    prod_compute      = "Prod-Compute"
  }
  name      = each.value
  parent_id = aws_organizations_organizational_unit.minerva.id
}

# ---------------------------------------------------------------- accounts (created empty)
resource "aws_organizations_account" "this" {
  for_each          = local.accounts
  name              = each.value.name
  email             = format(var.account_email_pattern, each.key)
  parent_id         = aws_organizations_organizational_unit.child[each.value.ou].id
  role_name         = "OrganizationAccountAccessRole"
  close_on_deletion = false
  tags              = { minerva_acct_abbr = each.key, minerva_kind = each.value.kind, minerva_plat_env = each.value.plat_env }
  lifecycle {
    prevent_destroy = true
    ignore_changes  = [role_name, email]
  }
}

# ---------------------------------------------------------------- service control policies
resource "aws_organizations_policy" "baseline" {
  name        = "minerva-baseline"
  description = "All Minerva accounts: stay in the org, keep the audit trail, us-east-2 only"
  type        = "SERVICE_CONTROL_POLICY"
  content = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "StayInOrg", Effect = "Deny", Action = "organizations:LeaveOrganization", Resource = "*" },
      {
        Sid      = "KeepAuditTrail"
        Effect   = "Deny"
        Action   = ["cloudtrail:StopLogging", "cloudtrail:DeleteTrail", "cloudtrail:UpdateTrail", "cloudtrail:PutEventSelectors"]
        Resource = "*"
      },
      {
        Sid    = "RegionLock"
        Effect = "Deny"
        NotAction = [
          "iam:*", "organizations:*", "sts:*", "sso:*", "sso-directory:*", "identitystore:*", "account:*",
          "budgets:*", "ce:*", "cur:*", "health:*", "support:*", "trustedadvisor:*", "cloudfront:*",
          "route53:*", "waf:*", "wafv2:*", "kms:*", "s3:GetAccountPublicAccessBlock", "s3:ListAllMyBuckets",
        ]
        Resource  = "*"
        Condition = { StringNotEquals = { "aws:RequestedRegion" = [local.region] } }
      },
      {
        Sid       = "NoHumansInProcRoles"
        Effect    = "Deny"
        Action    = "sts:AssumeRole"
        Resource  = "arn:aws:iam::*:role/*_proc*"
        Condition = { ArnNotLike = { "aws:PrincipalArn" = ["arn:aws:iam::*:role/minerva-*"] } }
      },
      {
        Sid      = "ProtectPlatformRoles"
        Effect   = "Deny"
        Action   = ["iam:DeleteRole", "iam:UpdateAssumeRolePolicy", "iam:PutRolePolicy", "iam:AttachRolePolicy", "iam:DetachRolePolicy", "iam:DeleteRolePolicy", "iam:PutRolePermissionsBoundary", "iam:DeleteRolePermissionsBoundary"]
        Resource = ["arn:aws:iam::*:role/minerva-*", "arn:aws:iam::*:role/*_proc*"]
        Condition = { ArnNotLike = { "aws:PrincipalArn" = [
          "arn:aws:iam::*:role/minerva-terraform-exec",
          "arn:aws:iam::*:role/minerva-provisioner-exec",
          "arn:aws:iam::*:role/OrganizationAccountAccessRole",
        ] } }
      },
    ]
  })
}

# Hard guardrail: no human data writes in Sandbox (empty containers only), any Lakehouse account
# (Proc ingestion only), or Prod compute.
resource "aws_organizations_policy" "no_human_data_writes" {
  name        = "minerva-no-human-data-writes"
  description = "Only Proc and platform roles change data, catalogs or grants"
  type        = "SERVICE_CONTROL_POLICY"
  content = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "OnlyProcWrites"
      Effect    = "Deny"
      Action    = local.data_write_actions
      Resource  = "*"
      Condition = { ArnNotLike = { "aws:PrincipalArn" = local.data_writers } }
    }]
  })
}

# dev-cmp1 hosts DATA_ENV dev (engineers build) and qa (read-only for people).
resource "aws_organizations_policy" "nonprod_compute_qa_readonly" {
  name        = "minerva-nonprod-compute-qa-readonly"
  description = "In dev compute accounts people may write DATA_ENV dev only, never qa"
  type        = "SERVICE_CONTROL_POLICY"
  content = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "NoHumanQaObjects"
        Effect    = "Deny"
        Action    = ["s3:PutObject", "s3:DeleteObject", "s3:DeleteObjectVersion"]
        Resource  = ["arn:aws:s3:::*/curated/qa/*", "arn:aws:s3:::*/serving/qa/*", "arn:aws:s3:::*/internal/qa/*"]
        Condition = { ArnNotLike = { "aws:PrincipalArn" = local.data_writers } }
      },
      {
        Sid       = "NoHumanQaCatalog"
        Effect    = "Deny"
        Action    = [for a in local.data_write_actions : a if startswith(a, "glue:")]
        Resource  = ["arn:aws:glue:*:*:database/*_qa_*", "arn:aws:glue:*:*:table/*_qa_*/*"]
        Condition = { ArnNotLike = { "aws:PrincipalArn" = local.data_writers } }
      },
      {
        Sid       = "NoHumanGrants"
        Effect    = "Deny"
        Action    = [for a in local.data_write_actions : a if startswith(a, "lakeformation:")]
        Resource  = "*"
        Condition = { ArnNotLike = { "aws:PrincipalArn" = local.data_writers } }
      },
    ]
  })
}

resource "aws_organizations_policy_attachment" "baseline" {
  policy_id = aws_organizations_policy.baseline.id
  target_id = aws_organizations_organizational_unit.minerva.id
}

resource "aws_organizations_policy_attachment" "no_human_data_writes" {
  for_each  = toset(["sandbox", "nonprod_lakehouse", "prod_lakehouse", "prod_compute"])
  policy_id = aws_organizations_policy.no_human_data_writes.id
  target_id = aws_organizations_organizational_unit.child[each.key].id
}

resource "aws_organizations_policy_attachment" "nonprod_compute_qa_readonly" {
  policy_id = aws_organizations_policy.nonprod_compute_qa_readonly.id
  target_id = aws_organizations_organizational_unit.child["nonprod_compute"].id
}

# ---------------------------------------------------------------- organization CloudTrail
resource "aws_s3_bucket" "trail" {
  bucket = "minerva-org-cloudtrail-${local.mgmt_id}"
  lifecycle { prevent_destroy = true }
}

resource "aws_s3_bucket_public_access_block" "trail" {
  bucket                  = aws_s3_bucket.trail.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "trail" {
  bucket = aws_s3_bucket.trail.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "trail" {
  bucket = aws_s3_bucket.trail.id
  rule {
    id     = "expire-after-400-days"
    status = "Enabled"
    filter {}
    expiration { days = 400 }
  }
}

locals {
  trail_arn = "arn:aws:cloudtrail:${local.region}:${local.mgmt_id}:trail/minerva-org-trail"
}

resource "aws_s3_bucket_policy" "trail" {
  bucket = aws_s3_bucket.trail.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "AclCheck"
        Effect    = "Allow"
        Principal = { Service = "cloudtrail.amazonaws.com" }
        Action    = "s3:GetBucketAcl"
        Resource  = aws_s3_bucket.trail.arn
        Condition = { StringEquals = { "aws:SourceArn" = local.trail_arn } }
      },
      {
        Sid       = "ManagementAccountWrite"
        Effect    = "Allow"
        Principal = { Service = "cloudtrail.amazonaws.com" }
        Action    = "s3:PutObject"
        Resource  = "${aws_s3_bucket.trail.arn}/AWSLogs/${local.mgmt_id}/*"
        Condition = { StringEquals = { "s3:x-amz-acl" = "bucket-owner-full-control", "aws:SourceArn" = local.trail_arn } }
      },
      {
        Sid       = "OrganizationWrite"
        Effect    = "Allow"
        Principal = { Service = "cloudtrail.amazonaws.com" }
        Action    = "s3:PutObject"
        Resource  = "${aws_s3_bucket.trail.arn}/AWSLogs/${aws_organizations_organization.this.id}/*"
        Condition = { StringEquals = { "s3:x-amz-acl" = "bucket-owner-full-control", "aws:SourceArn" = local.trail_arn } }
      },
      {
        Sid       = "DenyInsecureTransport"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource  = [aws_s3_bucket.trail.arn, "${aws_s3_bucket.trail.arn}/*"]
        Condition = { Bool = { "aws:SecureTransport" = "false" } }
      },
    ]
  })
}

resource "aws_cloudtrail" "org" {
  name                          = "minerva-org-trail"
  s3_bucket_name                = aws_s3_bucket.trail.id
  is_organization_trail         = true
  is_multi_region_trail         = true
  include_global_service_events = true
  enable_log_file_validation    = true
  depends_on                    = [aws_s3_bucket_policy.trail]
}

# ---------------------------------------------------------------- budget (alerts to SNS; n8n Notifier subscribes in phase 5)
resource "aws_sns_topic" "budget" {
  name = "minerva-budget-alerts"
}

resource "aws_sns_topic_policy" "budget" {
  arn = aws_sns_topic.budget.arn
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "budgets.amazonaws.com" }
      Action    = "SNS:Publish"
      Resource  = aws_sns_topic.budget.arn
      Condition = { StringEquals = { "aws:SourceAccount" = local.mgmt_id } }
    }]
  })
}

resource "aws_budgets_budget" "minerva" {
  name         = "minerva-agentic-monthly"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  cost_filter {
    name   = "LinkedAccount"
    values = [for a in aws_organizations_account.this : a.id]
  }

  notification {
    comparison_operator       = "GREATER_THAN"
    threshold                 = 80
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_sns_topic_arns = [aws_sns_topic.budget.arn]
  }

  notification {
    comparison_operator       = "GREATER_THAN"
    threshold                 = 100
    threshold_type            = "PERCENTAGE"
    notification_type         = "FORECASTED"
    subscriber_sns_topic_arns = [aws_sns_topic.budget.arn]
  }
}

# ---------------------------------------------------------------- Terraform execution role in every member account
# Created through OrganizationAccountAccessRole. PRD accounts trust only the environment deployer
# (CodeBuild in shared services); SBX/DEV also trust the management account for the first build.
locals {
  shr_id = aws_organizations_account.this["shr"].id
}

provider "aws" {
  alias  = "shr"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${aws_organizations_account.this["shr"].id}:role/OrganizationAccountAccessRole" }
}
provider "aws" {
  alias  = "snd_lh1"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${aws_organizations_account.this["snd-lh1"].id}:role/OrganizationAccountAccessRole" }
}
provider "aws" {
  alias  = "snd_cmp1"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${aws_organizations_account.this["snd-cmp1"].id}:role/OrganizationAccountAccessRole" }
}
provider "aws" {
  alias  = "dev_lh1"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${aws_organizations_account.this["dev-lh1"].id}:role/OrganizationAccountAccessRole" }
}
provider "aws" {
  alias  = "dev_cmp1"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${aws_organizations_account.this["dev-cmp1"].id}:role/OrganizationAccountAccessRole" }
}
provider "aws" {
  alias  = "prd_lh1"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${aws_organizations_account.this["prd-lh1"].id}:role/OrganizationAccountAccessRole" }
}
provider "aws" {
  alias  = "prd_cmp1"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${aws_organizations_account.this["prd-cmp1"].id}:role/OrganizationAccountAccessRole" }
}

module "exec_shr" {
  source                 = "../modules/account-bootstrap"
  providers              = { aws = aws.shr }
  shared_services_id     = local.shr_id
  management_account_id  = local.mgmt_id
  allow_management_apply = true
}
module "exec_snd_lh1" {
  source                 = "../modules/account-bootstrap"
  providers              = { aws = aws.snd_lh1 }
  shared_services_id     = local.shr_id
  management_account_id  = local.mgmt_id
  allow_management_apply = true
}
module "exec_snd_cmp1" {
  source                 = "../modules/account-bootstrap"
  providers              = { aws = aws.snd_cmp1 }
  shared_services_id     = local.shr_id
  management_account_id  = local.mgmt_id
  allow_management_apply = true
}
module "exec_dev_lh1" {
  source                 = "../modules/account-bootstrap"
  providers              = { aws = aws.dev_lh1 }
  shared_services_id     = local.shr_id
  management_account_id  = local.mgmt_id
  allow_management_apply = true
}
module "exec_dev_cmp1" {
  source                 = "../modules/account-bootstrap"
  providers              = { aws = aws.dev_cmp1 }
  shared_services_id     = local.shr_id
  management_account_id  = local.mgmt_id
  allow_management_apply = true
}
module "exec_prd_lh1" {
  source                 = "../modules/account-bootstrap"
  providers              = { aws = aws.prd_lh1 }
  shared_services_id     = local.shr_id
  management_account_id  = local.mgmt_id
  allow_management_apply = false
}
module "exec_prd_cmp1" {
  source                 = "../modules/account-bootstrap"
  providers              = { aws = aws.prd_cmp1 }
  shared_services_id     = local.shr_id
  management_account_id  = local.mgmt_id
  allow_management_apply = false
}

# ---------------------------------------------------------------- outputs (read by platform/ and envs/*)
output "organization_id" {
  value = aws_organizations_organization.this.id
}

output "accounts" {
  description = "AWS_ACCT_ABBR => account ID"
  value       = { for k, a in aws_organizations_account.this : k => a.id }
}

output "budget_topic_arn" {
  value = aws_sns_topic.budget.arn
}
