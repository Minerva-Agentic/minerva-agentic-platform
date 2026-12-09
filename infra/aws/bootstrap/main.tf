# The S3 bucket that holds every Terraform state, including its own (bootstrap.tfstate).
# First built with local state, then migrated into the bucket (terraform init -migrate-state).
# To rebuild from nothing: comment out the backend block, apply, restore it, migrate.

terraform {
  required_version = ">= 1.10" # S3 native state locking (use_lockfile)
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
  backend "s3" {
    bucket       = "minerva-tfstate-573509103721"
    key          = "bootstrap.tfstate"
    region       = "us-east-2"
    use_lockfile = true
    encrypt      = true
  }
}

variable "region" {
  type    = string
  default = "us-east-2"
}

variable "shared_services_id" {
  description = "minerva-shared-services-001 (from org/ outputs): lets the environment deployer use the state. Apply only after platform/ has created minerva-env-deployer."
  type        = string
  default     = "284615794278"
}

provider "aws" {
  region = var.region
  default_tags {
    tags = {
      project          = "minerva-agentic"
      minerva_platform = "aws"
      managed_by       = "terraform"
      stack            = "bootstrap"
    }
  }
}

data "aws_caller_identity" "current" {}

locals {
  state_bucket = "minerva-tfstate-${data.aws_caller_identity.current.account_id}"
  deployer     = "arn:aws:iam::${var.shared_services_id}:role/minerva-env-deployer"
  # Lets the environment deployer (shared services) use env state and read org/platform outputs.
  deployer_statements = [
    { Sid = "DeployerList", Effect = "Allow", Principal = { AWS = local.deployer }, Action = ["s3:ListBucket"], Resource = ["arn:aws:s3:::${local.state_bucket}"] },
    { Sid = "DeployerEnvState", Effect = "Allow", Principal = { AWS = local.deployer }, Action = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], Resource = ["arn:aws:s3:::${local.state_bucket}/envs/*"] },
    { Sid = "DeployerReadOrgAndPlatform", Effect = "Allow", Principal = { AWS = local.deployer }, Action = ["s3:GetObject"], Resource = ["arn:aws:s3:::${local.state_bucket}/org.tfstate", "arn:aws:s3:::${local.state_bucket}/platform.tfstate"] },
  ]
}

resource "aws_s3_bucket" "state" {
  bucket = local.state_bucket
  lifecycle { prevent_destroy = true }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "state" {
  bucket = aws_s3_bucket.state.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

resource "aws_s3_bucket_policy" "state" {
  bucket = aws_s3_bucket.state.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat([{
      Sid       = "DenyInsecureTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.state.arn, "${aws_s3_bucket.state.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }], [for st in local.deployer_statements : st if var.shared_services_id != ""])
  })
}

output "state_bucket" {
  value = aws_s3_bucket.state.bucket
}
