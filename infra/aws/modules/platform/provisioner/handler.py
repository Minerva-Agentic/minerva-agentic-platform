"""Minerva AWS provisioner (branch platform/aws, DEC-34, DEC-38).

Invoked by the n8n "Minerva – AWS Operation Runner" with one queued PLATFORM_OPERATION:
    {opId, platform, stage, action, target, spec, requestId, submissionId}
Runs in shared services and works in the workload accounts through their minerva-provisioner-exec
role. Every step is idempotent. Returns {ok, changed, unchanged, grants, error}; n8n writes the result
to Snowflake (PLATFORM_OPERATION, AUDIT_EVENT, ACCESS_GRANT_LOG).

Guardrails kept here as well as in the SCPs:
  * Proc roles are created only with MinervaProcBoundary and are never trusted by people.
  * Grants go only to Proc roles or to the peer account; people get access through Okta groups.
  * UAT and PROD objects are created only for the Environment Promoter (event.via).
"""
import json
import os

import boto3
from botocore.exceptions import ClientError

REGION = os.environ.get("AWS_REGION", "us-east-2")
EXEC_ROLE = "minerva-provisioner-exec"
PROMOTER = "environment-promoter"
ALLOWED_ACTIONS = ("create_team_env", "create_product_env", "describe")


class Run:
    def __init__(self, event):
        self.event = event
        self.changed, self.unchanged, self.grants = [], [], []
        self._sessions = {}

    def session(self, account_id):
        if account_id not in self._sessions:
            creds = boto3.client("sts").assume_role(
                RoleArn=f"arn:aws:iam::{account_id}:role/{EXEC_ROLE}",
                RoleSessionName=("op-" + str(self.event.get("opId", "x")))[:60],
            )["Credentials"]
            self._sessions[account_id] = boto3.Session(
                aws_access_key_id=creds["AccessKeyId"], aws_secret_access_key=creds["SecretAccessKey"],
                aws_session_token=creds["SessionToken"], region_name=REGION)
        return self._sessions[account_id]

    def did(self, created, what):
        (self.changed if created else self.unchanged).append(what)


def _code(e):
    return e.response.get("Error", {}).get("Code", "")


# ------------------------------------------------------------------ building blocks
def ensure_bucket(run, acct, name, tags):
    s3 = run.session(acct).client("s3")
    try:
        s3.head_bucket(Bucket=name)
        run.did(False, f"s3://{name}")
        return
    except ClientError as e:
        if _code(e) not in ("404", "NoSuchBucket", "NotFound"):
            raise
    s3.create_bucket(Bucket=name, CreateBucketConfiguration={"LocationConstraint": REGION})
    s3.put_public_access_block(Bucket=name, PublicAccessBlockConfiguration={
        "BlockPublicAcls": True, "IgnorePublicAcls": True, "BlockPublicPolicy": True, "RestrictPublicBuckets": True})
    s3.put_bucket_encryption(Bucket=name, ServerSideEncryptionConfiguration={"Rules": [{
        "ApplyServerSideEncryptionByDefault": {"SSEAlgorithm": "aws:kms", "KMSMasterKeyID": "alias/minerva-data"},
        "BucketKeyEnabled": True}]})
    s3.put_bucket_versioning(Bucket=name, VersioningConfiguration={"Status": "Enabled"})
    s3.put_bucket_tagging(Bucket=name, Tagging={"TagSet": [{"Key": k, "Value": str(v)} for k, v in tags.items()]})
    run.did(True, f"s3://{name}")
    # Lake Formation governs access to the data in it.
    lf = run.session(acct).client("lakeformation")
    try:
        lf.register_resource(ResourceArn=f"arn:aws:s3:::{name}",
                             RoleArn=f"arn:aws:iam::{acct}:role/minerva-lf-registration", HybridAccessEnabled=False)
        run.did(True, f"lakeformation location s3://{name}")
    except ClientError as e:
        if _code(e) != "AlreadyExistsException":
            raise


def ensure_proc_role(run, acct, name, buckets, tags):
    if "_proc" not in name:
        raise ValueError(f"Refusing to create a non-Proc role: {name}")
    iam = run.session(acct).client("iam")
    boundary = f"arn:aws:iam::{acct}:policy/MinervaProcBoundary"
    trust = {"Version": "2012-10-17", "Statement": [{
        # Proc roles run automated jobs only (Glue). People are never trusted (SCP minerva-baseline).
        "Effect": "Allow", "Principal": {"Service": "glue.amazonaws.com"}, "Action": "sts:AssumeRole",
        "Condition": {"StringEquals": {"aws:SourceAccount": acct}}}]}
    try:
        iam.get_role(RoleName=name)
        run.did(False, f"iam role {name}")
    except ClientError as e:
        if _code(e) != "NoSuchEntity":
            raise
        iam.create_role(RoleName=name, AssumeRolePolicyDocument=json.dumps(trust), PermissionsBoundary=boundary,
                        Description="Minerva Proc identity (service only)", Tags=[{"Key": k, "Value": str(v)} for k, v in tags.items()])
        run.did(True, f"iam role {name}")
    arns = [f"arn:aws:s3:::{b}" for b in buckets] + [f"arn:aws:s3:::{b}/*" for b in buckets]
    iam.put_role_policy(RoleName=name, PolicyName="minerva-proc-data", PolicyDocument=json.dumps({
        "Version": "2012-10-17", "Statement": [
            {"Effect": "Allow", "Action": ["glue:*", "athena:*", "lakeformation:GetDataAccess", "logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"], "Resource": "*"},
            {"Effect": "Allow", "Action": ["s3:ListBucket", "s3:GetBucketLocation", "s3:GetObject", "s3:PutObject", "s3:DeleteObject"], "Resource": arns},
            {"Effect": "Allow", "Action": ["kms:Decrypt", "kms:Encrypt", "kms:GenerateDataKey", "kms:DescribeKey"], "Resource": "*",
             "Condition": {"ForAnyValue:StringLike": {"kms:ResourceAliases": "alias/minerva-data"}}}]}))
    return f"arn:aws:iam::{acct}:role/{name}"


def ensure_workgroup(run, acct, name, output_bucket, tags):
    athena = run.session(acct).client("athena")
    try:
        athena.get_work_group(WorkGroup=name)
        run.did(False, f"athena workgroup {name}")
        return
    except ClientError as e:
        if "is not found" not in str(e):
            raise
    athena.create_work_group(Name=name, Description="Minerva team workgroup", Configuration={
        "ResultConfiguration": {"OutputLocation": f"s3://{output_bucket}/athena-results/{name}/",
                                "EncryptionConfiguration": {"EncryptionOption": "SSE_KMS", "KmsKey": "alias/minerva-data"}},
        "EnforceWorkGroupConfiguration": True, "PublishCloudWatchMetricsEnabled": True},
        Tags=[{"Key": k, "Value": str(v)} for k, v in tags.items()])
    run.did(True, f"athena workgroup {name}")


def ensure_database(run, acct, name, location, params, target=None):
    glue = run.session(acct).client("glue")
    try:
        glue.get_database(Name=name)
        run.did(False, f"glue database {acct}/{name}")
        return
    except ClientError as e:
        if _code(e) != "EntityNotFoundException":
            raise
    db = {"Name": name, "Parameters": {k: str(v) for k, v in params.items()}}
    if target:
        db["TargetDatabase"] = target  # resource link to the lakehouse database
    else:
        db["LocationUri"] = location
    glue.create_database(DatabaseInput=db)
    run.did(True, f"glue {'resource link' if target else 'database'} {acct}/{name}")


def grant(run, acct, principal_arn, resource, permissions, label):
    lf = run.session(acct).client("lakeformation")
    try:
        lf.grant_permissions(Principal={"DataLakePrincipalIdentifier": principal_arn}, Resource=resource, Permissions=permissions)
    except ClientError as e:
        if _code(e) != "AlreadyExistsException":
            raise
    principal = principal_arn.rsplit("/", 1)[-1]
    run.grants.append({"principal": principal, "resource": label, "permissions": permissions, "kind": "lakeformation"})


# ------------------------------------------------------------------ actions
def bucket_list(side_spec):
    """Team specs list the buckets; product specs (resolveAwsNames) key them by purpose."""
    b = side_spec["buckets"]
    return list(b.values()) if isinstance(b, dict) else list(b)


def oe_base(run, spec, side, kind):
    """Owning-entity buckets and the Proc role of one account (lakehouse or compute)."""
    s = spec[side]
    tags = {"minerva_owning_entity": spec["owningEntity"], "minerva_plat_env": spec["platEnv"], "minerva_acct_abbr": s["acctAbbr"]}
    buckets = bucket_list(s)
    for b in buckets:
        ensure_bucket(run, s["accountId"], b, tags)
    role = s.get("procRole") or (s["roles"]["procIngestionEngineer"] if kind == "lakehouse" else s["roles"]["procDataEngineer"])
    return ensure_proc_role(run, s["accountId"], role, buckets, tags), buckets


def create_team_env(run, spec):
    lh_role, _ = oe_base(run, spec, "lakehouse", "lakehouse")
    cmp_role, cmp_buckets = oe_base(run, spec, "compute", "compute")
    dp = next(b for b in cmp_buckets if "-dp-" in b)
    ensure_workgroup(run, spec["compute"]["accountId"], spec["compute"]["workgroup"], dp,
                     {"minerva_team": spec["team"], "minerva_data_env": spec["dataEnv"]})
    for side, role in (("lakehouse", lh_role), ("compute", cmp_role)):
        acct = spec[side]["accountId"]
        for b in bucket_list(spec[side]):
            grant(run, acct, role, {"DataLocation": {"ResourceArn": f"arn:aws:s3:::{b}"}}, ["DATA_LOCATION_ACCESS"], f"s3://{b}")


def create_product_env(run, spec):
    lh, cmp = spec["lakehouse"], spec["compute"]
    lh_role, _ = oe_base(run, spec, "lakehouse", "lakehouse")
    cmp_role, _ = oe_base(run, spec, "compute", "compute")
    params = {"minerva_owning_entity": spec["owningEntity"], "minerva_product": spec["product"], "minerva_data_env": spec["dataEnv"],
              "minerva_classification": spec.get("classification", ""), "minerva_product_id": spec.get("productId", "")}
    # Lakehouse: raw and raw_serving databases per source, owned by the ingestion Proc role,
    # shared read-only with the compute account of the same platform environment.
    for d in lh["databases"]:
        ensure_database(run, lh["accountId"], d["name"], f"s3://{lh['buckets']['src']}/{d['s3Prefix']}", dict(params, minerva_layer=d["layer"], minerva_source=d["source"]))
        grant(run, lh["accountId"], lh_role, {"Database": {"Name": d["name"]}}, ["ALL"], d["name"])
        grant(run, lh["accountId"], lh_role, {"Table": {"DatabaseName": d["name"], "TableWildcard": {}}}, ["ALL"], d["name"] + ".*")
        if d["layer"] == "raw_serving":
            lf = run.session(lh["accountId"]).client("lakeformation")
            for res, perms in (({"Database": {"Name": d["name"]}}, ["DESCRIBE"]), ({"Table": {"DatabaseName": d["name"], "TableWildcard": {}}}, ["SELECT", "DESCRIBE"])):
                try:
                    lf.grant_permissions(Principal={"DataLakePrincipalIdentifier": cmp["accountId"]}, Resource=res, Permissions=perms)
                except ClientError as e:
                    if _code(e) != "AlreadyExistsException":
                        raise
            run.changed.append(f"shared {d['name']} with {cmp['acctAbbr']}")
    # Compute: one database per layer, owned by the data engineering Proc role.
    for d in cmp["databases"]:
        ensure_database(run, cmp["accountId"], d["name"], f"s3://{cmp['buckets']['dp']}/{d['s3Prefix']}", dict(params, minerva_layer=d["layer"]))
        grant(run, cmp["accountId"], cmp_role, {"Database": {"Name": d["name"]}}, ["ALL"], d["name"])
        grant(run, cmp["accountId"], cmp_role, {"Table": {"DatabaseName": d["name"], "TableWildcard": {}}}, ["ALL"], d["name"] + ".*")
    # Resource links to the shared lakehouse databases, readable by the data engineering Proc role.
    for link in cmp.get("resourceLinks", []):
        if not link["name"].endswith("raw_serving"):
            continue
        ensure_database(run, cmp["accountId"], link["name"], None, {}, {"CatalogId": link["target"]["accountId"], "DatabaseName": link["target"]["database"]})
        grant(run, cmp["accountId"], cmp_role, {"Database": {"Name": link["name"]}}, ["DESCRIBE"], link["name"])
        grant(run, cmp["accountId"], cmp_role, {"Table": {"CatalogId": link["target"]["accountId"], "DatabaseName": link["target"]["database"], "TableWildcard": {}}}, ["SELECT", "DESCRIBE"], link["target"]["database"] + ".*")


def describe(run, spec):
    found = {}
    for side in ("lakehouse", "compute"):
        s = spec.get(side) or {}
        glue = run.session(s["accountId"]).client("glue")
        names = [d["name"] for d in s.get("databases", [])]
        found[side] = {n: _exists(lambda n=n: glue.get_database(Name=n)) for n in names}
    run.unchanged.append(json.dumps(found))


def _exists(call):
    try:
        call()
        return True
    except ClientError:
        return False


def handler(event, _context):
    run = Run(event)
    try:
        action, stage, spec = event.get("action"), event.get("stage"), event.get("spec") or {}
        if event.get("platform") != "AWS":
            raise ValueError("This provisioner handles AWS operations only")
        if action not in ALLOWED_ACTIONS:
            raise ValueError(f"Unknown action {action}")
        if stage in ("UAT", "PROD") and event.get("via") != PROMOTER:
            raise PermissionError(f"{stage} objects are created only by the Environment Promoter")
        {"create_team_env": create_team_env, "create_product_env": create_product_env, "describe": describe}[action](run, spec)
        return {"ok": True, "changed": run.changed, "unchanged": run.unchanged, "grants": run.grants}
    except Exception as e:  # reported to Snowflake by the runner; nothing retries on its own
        return {"ok": False, "changed": run.changed, "unchanged": run.unchanged, "grants": run.grants, "error": f"{type(e).__name__}: {e}"}
