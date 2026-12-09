# Baseline for one Minerva workload account (a Lakehouse or Compute account of one platform environment).
# Built by envs/snd, envs/dev and envs/prd. Everything per owning entity, team or product (data buckets
# [AWS_ACCT_ABBR]-[OWNING_ENTITY]-…, Glue databases, Proc roles, workgroups, grants, resource links) is
# created later by the provisioner Lambda through minerva-provisioner-exec.

variable "kind" {
  type = string
  validation {
    condition     = contains(["lakehouse", "compute"], var.kind)
    error_message = "kind must be lakehouse or compute."
  }
}

variable "plat_env" {
  type = string
  validation {
    condition     = contains(["snd", "dev", "prd"], var.plat_env)
    error_message = "plat_env must be snd, dev or prd (Minerva PLAT_ENV; qa is hosted on dev)."
  }
}

variable "shared_services_id" {
  type = string
}

variable "peer_account_id" {
  description = "The other account of this platform environment (lakehouse <-> compute), for Lake Formation sharing"
  type        = string
}

variable "event_bus_arn" {
  type = string
}

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  acct      = data.aws_caller_identity.current.account_id
  region    = data.aws_region.current.region
  acct_abbr = "${var.plat_env}-${var.kind == "lakehouse" ? "lh1" : "cmp1"}"
  # Every Minerva bucket in this account starts with its AWS_ACCT_ABBR.
  bucket_arns     = ["arn:aws:s3:::${local.acct_abbr}-*", "arn:aws:s3:::${local.acct_abbr}-*/*"]
  exec_role_arn   = "arn:aws:iam::${local.acct}:role/minerva-terraform-exec"
  provisioner_arn = "arn:aws:iam::${var.shared_services_id}:role/minerva-provisioner"
}

# ---------------------------------------------------------------- encryption
resource "aws_kms_key" "data" {
  description             = "Minerva data in ${local.acct_abbr}"
  enable_key_rotation     = true
  deletion_window_in_days = 30
}

resource "aws_kms_alias" "data" {
  name          = "alias/minerva-data"
  target_key_id = aws_kms_key.data.key_id
}

# ---------------------------------------------------------------- permission boundaries
resource "aws_iam_policy" "proc_boundary" {
  name        = "MinervaProcBoundary"
  description = "Ceiling for Minerva Proc roles ([OWNING_ENTITY]_[PLAT_ENV]_[ROLE_NAME]) in ${local.acct_abbr}"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "DataServices"
        Effect = "Allow"
        Action = [
          "glue:*", "athena:*", "lakeformation:GetDataAccess", "lakeformation:GetResourceLFTags",
          "lakeformation:ListLFTags", "lakeformation:GetLFTag", "lakeformation:SearchTablesByLFTags",
          "lakeformation:SearchDatabasesByLFTags", "logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents",
        ]
        Resource = "*"
      },
      {
        Sid      = "AccountBuckets"
        Effect   = "Allow"
        Action   = ["s3:ListBucket", "s3:GetBucketLocation", "s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = local.bucket_arns
      },
      {
        Sid      = "DataKey"
        Effect   = "Allow"
        Action   = ["kms:Decrypt", "kms:Encrypt", "kms:GenerateDataKey", "kms:DescribeKey"]
        Resource = aws_kms_key.data.arn
      },
      {
        Sid      = "NeverIdentityAdmin"
        Effect   = "Deny"
        Action   = ["iam:*", "sso:*", "identitystore:*", "organizations:*", "sts:AssumeRole"]
        Resource = "*"
      },
    ]
  })
}

# For human-facing roles (SageMaker Unified Studio project roles, Identity Center permission sets) in
# phase 3. The SCPs already block human data writes outside DEV compute; this narrows the rest.
resource "aws_iam_policy" "human_boundary" {
  name        = "MinervaHumanBoundary"
  description = "Ceiling for Minerva human roles in ${local.acct_abbr}"
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "WorkWithinGrants"
        Effect   = "Allow"
        Action   = ["glue:Get*", "glue:Search*", "glue:BatchGet*", "athena:*", "lakeformation:GetDataAccess", "s3:ListBucket", "s3:GetObject", "s3:GetBucketLocation", "kms:Decrypt", "kms:DescribeKey", "sagemaker:*", "datazone:*", "sqlworkbench:*"]
        Resource = "*"
      },
      {
        Sid      = "NeverIdentityOrGrantAdmin"
        Effect   = "Deny"
        Action   = ["iam:*", "sso:*", "identitystore:*", "organizations:*", "lakeformation:Grant*", "lakeformation:Revoke*", "lakeformation:BatchGrant*", "lakeformation:BatchRevoke*", "lakeformation:PutDataLakeSettings"]
        Resource = "*"
      },
    ]
  })
}

# ---------------------------------------------------------------- provisioner execution role
# Assumed by the provisioner Lambda (shared services, phase 5) to create per-owning-entity buckets,
# Glue databases, Proc roles, Athena workgroups, Lake Formation grants and resource links.
resource "aws_iam_role" "provisioner_exec" {
  name = "minerva-provisioner-exec"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { AWS = "arn:aws:iam::${var.shared_services_id}:root" }
      Action    = "sts:AssumeRole"
      Condition = { ArnEquals = { "aws:PrincipalArn" = local.provisioner_arn } }
    }]
  })
}

resource "aws_iam_role_policy" "provisioner_exec" {
  name = "provision-minerva-objects"
  role = aws_iam_role.provisioner_exec.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "DataServices"
        Effect   = "Allow"
        Action   = ["glue:*", "lakeformation:*", "athena:*", "ram:*"]
        Resource = "*"
      },
      {
        Sid      = "AccountBuckets"
        Effect   = "Allow"
        Action   = "s3:*"
        Resource = local.bucket_arns
      },
      {
        Sid      = "ListBuckets"
        Effect   = "Allow"
        Action   = ["s3:ListAllMyBuckets", "s3:GetBucketLocation"]
        Resource = "*"
      },
      {
        Sid      = "DataKey"
        Effect   = "Allow"
        Action   = ["kms:Decrypt", "kms:Encrypt", "kms:GenerateDataKey", "kms:DescribeKey", "kms:CreateGrant"]
        Resource = aws_kms_key.data.arn
      },
      {
        Sid       = "CreateProcRolesOnlyWithBoundary"
        Effect    = "Allow"
        Action    = ["iam:CreateRole", "iam:PutRolePolicy", "iam:AttachRolePolicy", "iam:PutRolePermissionsBoundary"]
        Resource  = "arn:aws:iam::${local.acct}:role/*_proc*"
        Condition = { StringEquals = { "iam:PermissionsBoundary" = aws_iam_policy.proc_boundary.arn } }
      },
      {
        Sid      = "ManageProcRoles"
        Effect   = "Allow"
        Action   = ["iam:GetRole", "iam:GetRolePolicy", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:TagRole", "iam:UntagRole", "iam:DeleteRole", "iam:DeleteRolePolicy", "iam:DetachRolePolicy", "iam:UpdateAssumeRolePolicy"]
        Resource = "arn:aws:iam::${local.acct}:role/*_proc*"
      },
      {
        Sid      = "PassRoles"
        Effect   = "Allow"
        Action   = "iam:PassRole"
        Resource = ["arn:aws:iam::${local.acct}:role/*_proc*", aws_iam_role.lf_registration.arn]
      },
      {
        Sid      = "ReadConfig"
        Effect   = "Allow"
        Action   = ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath"]
        Resource = "arn:aws:ssm:${local.region}:${local.acct}:parameter/minerva/*"
      },
    ]
  })
}

# ---------------------------------------------------------------- Lake Formation
resource "aws_iam_role" "lf_registration" {
  name = "minerva-lf-registration"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lakeformation.amazonaws.com" }
      Action    = ["sts:AssumeRole", "sts:SetContext", "sts:SetSourceIdentity"]
      Condition = { StringEquals = { "aws:SourceAccount" = local.acct } }
    }]
  })
}

resource "aws_iam_role_policy" "lf_registration" {
  name = "account-bucket-access"
  role = aws_iam_role.lf_registration.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["s3:ListBucket", "s3:GetBucketLocation"], Resource = local.bucket_arns[0] },
      { Effect = "Allow", Action = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], Resource = local.bucket_arns[1] },
      { Effect = "Allow", Action = ["kms:Decrypt", "kms:Encrypt", "kms:GenerateDataKey", "kms:DescribeKey"], Resource = aws_kms_key.data.arn },
    ]
  })
}

# A fresh account, so Terraform may own the settings: Lake Formation only (no IAM_ALLOWED_PRINCIPALS
# defaults), platform roles as admins, cross-account sharing v4 for lakehouse -> compute federation.
resource "aws_lakeformation_data_lake_settings" "this" {
  admins = [local.exec_role_arn, aws_iam_role.provisioner_exec.arn]

  create_database_default_permissions {
    permissions = []
    principal   = "IAM_ALLOWED_PRINCIPALS"
  }
  create_table_default_permissions {
    permissions = []
    principal   = "IAM_ALLOWED_PRINCIPALS"
  }

  parameters = { CROSS_ACCOUNT_VERSION = "4" }
}

# ---------------------------------------------------------------- forward changes to the central bus
resource "aws_iam_role" "events_forwarder" {
  name = "minerva-events-forwarder"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "events.amazonaws.com" }
      Action    = "sts:AssumeRole"
      Condition = { StringEquals = { "aws:SourceAccount" = local.acct } }
    }]
  })
}

resource "aws_iam_role_policy" "events_forwarder" {
  name = "put-central-bus"
  role = aws_iam_role.events_forwarder.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "events:PutEvents", Resource = var.event_bus_arn }]
  })
}

resource "aws_cloudwatch_event_rule" "changes" {
  name        = "minerva-forward-changes"
  description = "Write API calls on data, catalog, grants and identity -> minerva-platform bus -> n8n -> Snowflake AUDIT_EVENT"
  event_pattern = jsonencode({
    "detail-type" = ["AWS API Call via CloudTrail"]
    source        = ["aws.s3", "aws.glue", "aws.lakeformation", "aws.iam", "aws.athena", "aws.datazone", "aws.ram", "aws.kms"]
    detail = {
      readOnly = [false]
    }
  })
}

resource "aws_cloudwatch_event_target" "changes" {
  rule     = aws_cloudwatch_event_rule.changes.name
  arn      = var.event_bus_arn
  role_arn = aws_iam_role.events_forwarder.arn
}

# ---------------------------------------------------------------- operations bucket
# "Lakehouse/Compute specific operations Buckets" (convention TBD in the standard). Owning entity is
# the platform itself; the account-ID suffix avoids S3 global-name collisions (docs/aws/naming-aws.md).
resource "aws_s3_bucket" "ops" {
  bucket = "${local.acct_abbr}-minerva-ops-${local.acct}"
  lifecycle { prevent_destroy = true }
}

resource "aws_s3_bucket_public_access_block" "ops" {
  bucket                  = aws_s3_bucket.ops.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "ops" {
  bucket = aws_s3_bucket.ops.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

resource "aws_s3_bucket_versioning" "ops" {
  bucket = aws_s3_bucket.ops.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "ops" {
  bucket = aws_s3_bucket.ops.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.data.arn
    }
    bucket_key_enabled = true
  }
}

resource "aws_s3_bucket_policy" "ops" {
  bucket = aws_s3_bucket.ops.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyInsecureTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.ops.arn, "${aws_s3_bucket.ops.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
}

# ---------------------------------------------------------------- account receipt
resource "aws_ssm_parameter" "account" {
  name = "/minerva/aws/account/config"
  type = "String"
  value = jsonencode({
    acct_abbr        = local.acct_abbr
    kind             = var.kind
    plat_env         = var.plat_env
    peer_account_id  = var.peer_account_id
    ops_bucket       = aws_s3_bucket.ops.bucket
    kms_key_arn      = aws_kms_key.data.arn
    proc_boundary    = aws_iam_policy.proc_boundary.arn
    human_boundary   = aws_iam_policy.human_boundary.arn
    lf_location_role = aws_iam_role.lf_registration.arn
    bucket_pattern   = "${local.acct_abbr}-[OWNING_ENTITY]-[dp|src|scripts|engasset]-${local.acct}"
  })
}

output "acct_abbr" {
  value = local.acct_abbr
}

output "kms_key_arn" {
  value = aws_kms_key.data.arn
}

output "ops_bucket" {
  value = aws_s3_bucket.ops.bucket
}
