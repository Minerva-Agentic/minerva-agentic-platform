# Unity Catalog storage in one Minerva AWS account (DEC-36): the platform bucket, the per owning
# entity buckets ([AWS_ACCT_ABBR]-[OWNING_ENTITY]-dbx-[purpose]-[ACCOUNT_ID], OC-28), one IAM role
# Unity Catalog assumes (minerva-dbx-uc-<abbr>, protected by the minerva-* SCP rule), the storage
# credential and an external location per bucket. Data never leaves the account it belongs to.

terraform {
  required_providers {
    aws        = { source = "hashicorp/aws", version = "~> 6.0" }
    databricks = { source = "databricks/databricks", version = ">= 1.80, < 2.0" }
  }
}

variable "abbr" { type = string } # snd-lh1, dev-cmp1, ...
variable "account_id" { type = string }
variable "purposes" { type = list(string) } # lakehouse: src, engasset; compute: dp, engasset
variable "owning_entities" {
  description = "Owning-entity tokens with buckets in this account (added by PR from the provisioner)"
  type        = list(string)
  default     = []
}

locals {
  role_name = "minerva-dbx-uc-${var.abbr}"
  role_arn  = "arn:aws:iam::${var.account_id}:role/${local.role_name}"
  abbr_us   = replace(var.abbr, "-", "_")
  buckets = merge(
    { platform = "${var.abbr}-minerva-dbx-uc-${var.account_id}" },
    { for p in setproduct(var.owning_entities, var.purposes) : "${p[0]}_${p[1]}" => "${var.abbr}-${replace(p[0], "_", "-")}-dbx-${p[1]}-${var.account_id}" }
  )
}

resource "aws_s3_bucket" "this" {
  for_each = local.buckets
  bucket   = each.value
  lifecycle {
    precondition {
      condition     = length(each.value) <= 63
      error_message = "Bucket name ${each.value} is longer than 63 characters; shorten the owning entity."
    }
  }
}

resource "aws_s3_bucket_public_access_block" "this" {
  for_each                = aws_s3_bucket.this
  bucket                  = each.value.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "this" {
  for_each = aws_s3_bucket.this
  bucket   = each.value.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "this" {
  for_each = aws_s3_bucket.this
  bucket   = each.value.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_versioning" "this" {
  for_each = aws_s3_bucket.this
  bucket   = each.value.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_policy" "tls_only" {
  for_each = aws_s3_bucket.this
  bucket   = each.value.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyInsecureTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [each.value.arn, "${each.value.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
}

# The credential is created first: Databricks issues the external ID the role must trust.
resource "databricks_storage_credential" "this" {
  name    = "minerva_${local.abbr_us}_uc"
  comment = "Minerva ${var.abbr}: Unity Catalog access to this account's buckets (DEC-36)"
  aws_iam_role { role_arn = local.role_arn }
}

data "databricks_aws_unity_catalog_assume_role_policy" "this" {
  aws_account_id = var.account_id
  role_name      = local.role_name
  external_id    = databricks_storage_credential.this.aws_iam_role[0].external_id
}

resource "aws_iam_role" "uc" {
  name               = local.role_name
  assume_role_policy = data.databricks_aws_unity_catalog_assume_role_policy.this.json
  description        = "Unity Catalog storage access for ${var.abbr} (Minerva, DEC-36)"
}

resource "aws_iam_role_policy" "uc" {
  name = "uc-buckets"
  role = aws_iam_role.uc.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:ListBucket", "s3:GetBucketLocation", "s3:ListBucketMultipartUploads", "s3:ListMultipartUploadParts", "s3:AbortMultipartUpload"]
        Resource = flatten([for b in aws_s3_bucket.this : [b.arn, "${b.arn}/*"]])
      },
      { Effect = "Allow", Action = ["sts:AssumeRole"], Resource = local.role_arn },
    ]
  })
}

resource "databricks_external_location" "this" {
  for_each        = aws_s3_bucket.this
  name            = "${local.abbr_us}_${each.key}"
  url             = "s3://${each.value.bucket}/"
  credential_name = databricks_storage_credential.this.name
  comment         = "Minerva ${var.abbr} ${each.key}"
  depends_on      = [aws_iam_role_policy.uc]
}

output "storage_credential" { value = databricks_storage_credential.this.name }
output "platform_bucket" { value = aws_s3_bucket.this["platform"].bucket }
output "buckets" { value = { for k, b in aws_s3_bucket.this : k => b.bucket } }
output "external_locations" { value = { for k, l in databricks_external_location.this : k => l.name } }
output "role_arn" { value = aws_iam_role.uc.arn }
