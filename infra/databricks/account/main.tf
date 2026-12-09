# Databricks account level (DEC-36): the Unity Catalog metastore for us-east-2 and delivery of the
# account audit log to the shared-services account, where Snowflake loads it (every Databricks
# action ends up in Snowflake, DEC-32). Applied once from the management account by hand.
#
# Auth: an account-admin service principal (OAuth M2M), from the environment:
#   DATABRICKS_ACCOUNT_ID, DATABRICKS_CLIENT_ID, DATABRICKS_CLIENT_SECRET   (never in git)

terraform {
  required_version = ">= 1.10"
  required_providers {
    aws        = { source = "hashicorp/aws", version = "~> 6.0" }
    databricks = { source = "databricks/databricks", version = ">= 1.80, < 2.0" }
  }
  backend "s3" {
    bucket       = "minerva-tfstate-573509103721"
    key          = "databricks/account.tfstate"
    region       = "us-east-2"
    use_lockfile = true
    encrypt      = true
  }
}

variable "databricks_account_id" { type = string }
variable "shared_services_id" {
  type    = string
  default = "284615794278"
}

locals {
  region = "us-east-2"
  tags   = { project = "minerva-agentic", minerva_platform = "databricks", managed_by = "terraform", stack = "databricks-account" }
}

provider "databricks" {
  alias      = "account"
  host       = "https://accounts.cloud.databricks.com"
  account_id = var.databricks_account_id
}

provider "aws" {
  alias  = "shr"
  region = local.region
  assume_role { role_arn = "arn:aws:iam::${var.shared_services_id}:role/minerva-terraform-exec" }
  default_tags { tags = local.tags }
}

# One metastore per region (a Unity Catalog rule). No metastore root storage: every catalog has its
# own managed location in the AWS account it belongs to.
resource "databricks_metastore" "this" {
  provider      = databricks.account
  name          = "minerva-${local.region}"
  region        = local.region
  force_destroy = false
}

# ---- audit log delivery -> shr S3 -> Snowflake ----
resource "aws_s3_bucket" "audit" {
  provider = aws.shr
  bucket   = "shr-minerva-dbx-audit-${var.shared_services_id}"
}

resource "aws_s3_bucket_public_access_block" "audit" {
  provider                = aws.shr
  bucket                  = aws_s3_bucket.audit.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "audit" {
  provider = aws.shr
  bucket   = aws_s3_bucket.audit.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "audit" {
  provider = aws.shr
  bucket   = aws_s3_bucket.audit.id
  rule {
    id     = "expire-after-load"
    status = "Enabled"
    filter {}
    expiration { days = 400 }
  }
}

data "databricks_aws_assume_role_policy" "log_delivery" {
  external_id      = var.databricks_account_id
  for_log_delivery = true
}

resource "aws_iam_role" "log_delivery" {
  provider           = aws.shr
  name               = "minerva-dbx-log-delivery"
  assume_role_policy = data.databricks_aws_assume_role_policy.log_delivery.json
  description        = "Databricks writes the account audit log to shr (DEC-36)"
}

data "databricks_aws_bucket_policy" "audit" {
  bucket           = aws_s3_bucket.audit.bucket
  full_access_role = aws_iam_role.log_delivery.arn
}

resource "aws_s3_bucket_policy" "audit" {
  provider = aws.shr
  bucket   = aws_s3_bucket.audit.id
  policy   = data.databricks_aws_bucket_policy.audit.json
}

resource "databricks_mws_credentials" "log_delivery" {
  provider         = databricks.account
  credentials_name = "minerva-log-delivery"
  role_arn         = aws_iam_role.log_delivery.arn
}

resource "databricks_mws_storage_configurations" "log_delivery" {
  provider                   = databricks.account
  account_id                 = var.databricks_account_id
  storage_configuration_name = "minerva-audit"
  bucket_name                = aws_s3_bucket.audit.bucket
}

resource "databricks_mws_log_delivery" "audit" {
  provider                 = databricks.account
  account_id               = var.databricks_account_id
  config_name              = "minerva-audit-to-snowflake"
  credentials_id           = databricks_mws_credentials.log_delivery.credentials_id
  storage_configuration_id = databricks_mws_storage_configurations.log_delivery.storage_configuration_id
  delivery_path_prefix     = "audit"
  log_type                 = "AUDIT_LOGS"
  output_format            = "JSON"
  depends_on               = [aws_s3_bucket_policy.audit]
}

output "metastore_id" { value = databricks_metastore.this.id }
output "audit_bucket" { value = aws_s3_bucket.audit.bucket }
