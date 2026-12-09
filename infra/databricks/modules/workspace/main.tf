# One serverless Databricks workspace paired with a Minerva AWS account (DEC-36): the workspace
# carries the PDF account alias (e.g. minerva-dev-compute-001). Serverless: no customer VPC or NAT.

terraform {
  required_providers {
    databricks = { source = "databricks/databricks", version = ">= 1.80, < 2.0" }
  }
}

variable "name" { type = string } # PDF account alias, e.g. minerva-snd-lakehouse-001
variable "region" { type = string }
variable "databricks_account_id" { type = string }
variable "metastore_id" { type = string }
variable "admin_principal_id" {
  description = "Account-level ID of the deployer service principal, made workspace admin"
  type        = number
}
variable "tags" { type = map(string) }

resource "databricks_mws_workspaces" "this" {
  account_id     = var.databricks_account_id
  workspace_name = var.name
  aws_region     = var.region
  compute_mode   = "SERVERLESS"
  custom_tags    = var.tags
}

resource "databricks_metastore_assignment" "this" {
  workspace_id = databricks_mws_workspaces.this.workspace_id
  metastore_id = var.metastore_id
}

resource "databricks_mws_permission_assignment" "deployer_admin" {
  workspace_id = databricks_mws_workspaces.this.workspace_id
  principal_id = var.admin_principal_id
  permissions  = ["ADMIN"]
}

output "workspace_id" { value = databricks_mws_workspaces.this.workspace_id }
output "workspace_url" { value = databricks_mws_workspaces.this.workspace_url }
output "name" { value = var.name }
