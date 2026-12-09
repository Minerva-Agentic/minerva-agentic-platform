# The lakehouse catalog for one DATA_ENV: lh_<data_env> (the PDF "lh" marker). Owned and written in
# the lakehouse workspace; bound read-only into the compute workspace of the same PLAT_ENV, which is
# how source data reaches data products (the Unity Catalog stand-in for Glue resource links).

terraform {
  required_providers {
    databricks = { source = "databricks/databricks", version = ">= 1.80, < 2.0" }
  }
}

variable "data_env" { type = string }
variable "storage_root" { type = string } # s3://<lh platform bucket>/catalog/lh/<data_env>/
variable "lakehouse_workspace_id" { type = number }
variable "compute_workspace_id" { type = number }
variable "owner" {
  description = "Owner of the catalog: the platform's deployer service principal (application ID)"
  type        = string
}

resource "databricks_catalog" "lh" {
  name           = "lh_${var.data_env}"
  storage_root   = var.storage_root
  isolation_mode = "ISOLATED"
  owner          = var.owner
  comment        = "Minerva lakehouse catalog for DATA_ENV ${var.data_env}: one schema per source system (DEC-36)"
  properties     = { data_env = var.data_env, minerva = "lakehouse" }
}

resource "databricks_workspace_binding" "lakehouse" {
  securable_name = databricks_catalog.lh.name
  securable_type = "catalog"
  workspace_id   = var.lakehouse_workspace_id
  binding_type   = "BINDING_TYPE_READ_WRITE"
}

resource "databricks_workspace_binding" "compute" {
  securable_name = databricks_catalog.lh.name
  securable_type = "catalog"
  workspace_id   = var.compute_workspace_id
  binding_type   = "BINDING_TYPE_READ_ONLY"
}

output "catalog" { value = databricks_catalog.lh.name }
