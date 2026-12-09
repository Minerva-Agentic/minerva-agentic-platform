"""Minerva Databricks provisioner (branch platform/databricks, DEC-36, DEC-38).

Invoked by the n8n "Minerva – Databricks Operation Runner" with one queued PLATFORM_OPERATION:
    {opId, platform, stage, action, target, spec, requestId, submissionId}
The spec carries the calls n8n rendered with naming_dbx.js (buildDbxTeamOps / buildDbxEnvDdl), so the
names have one source. This function only resolves what exists at run time (workspace IDs, service
principal application IDs, the SQL warehouse ID) and applies the calls with the account service
principal's OAuth credentials, which stay in Secrets Manager (minerva/databricks/terraform).
Returns {ok, changed, unchanged, grants, error}; n8n writes the result to Snowflake.

Guardrails kept here:
  * Only service principals named *_proc* are created, and people are never added to them.
  * People get access only through account groups synced from Okta; grants name groups or Proc SPs.
  * UAT and PROD objects are created only for the Environment Promoter (event.via).
"""
import base64
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

import boto3

ACCOUNTS_HOST = os.environ.get("DATABRICKS_ACCOUNTS_HOST", "https://accounts.cloud.databricks.com")
SECRET_ID = os.environ.get("DATABRICKS_SECRET_ID", "minerva/databricks/terraform")
PROMOTER = "environment-promoter"
ALLOWED_ACTIONS = ("create_team_env", "create_product_env")
_secret = None


def secret():
    global _secret
    if _secret is None:
        _secret = json.loads(boto3.client("secretsmanager").get_secret_value(SecretId=SECRET_ID)["SecretString"])
    return _secret


class Api:
    """Databricks REST with OAuth machine-to-machine tokens (account or one workspace)."""

    def __init__(self, host, token_url):
        self.host, self.token_url, self._token, self._exp = host.rstrip("/"), token_url, None, 0

    def token(self):
        if not self._token or time.time() > self._exp - 60:
            s = secret()
            auth = base64.b64encode(f"{s['client_id']}:{s['client_secret']}".encode()).decode()
            req = urllib.request.Request(self.token_url, data=urllib.parse.urlencode({"grant_type": "client_credentials", "scope": "all-apis"}).encode(),
                                         headers={"Authorization": "Basic " + auth, "Content-Type": "application/x-www-form-urlencoded"})
            body = json.loads(urllib.request.urlopen(req, timeout=30).read())
            self._token, self._exp = body["access_token"], time.time() + int(body.get("expires_in", 3600))
        return self._token

    def call(self, method, path, body=None, ok404=False):
        req = urllib.request.Request(self.host + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Authorization": "Bearer " + self.token(), "Content-Type": "application/json"})
        try:
            raw = urllib.request.urlopen(req, timeout=60).read()
            return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            if ok404 and e.code == 404:
                return None
            raise RuntimeError(f"{method} {path} -> {e.code}: {e.read()[:500].decode(errors='replace')}") from None


class Run:
    def __init__(self, event):
        self.event = event
        self.changed, self.unchanged, self.grants = [], [], []
        acct = secret()["account_id"]
        self.acct_id = acct
        self.account = Api(ACCOUNTS_HOST, f"{ACCOUNTS_HOST}/oidc/accounts/{acct}/v1/token")
        self._ws = None
        self._apis = {}

    def did(self, created, what):
        (self.changed if created else self.unchanged).append(what)

    def workspace(self, name):
        if self._ws is None:
            self._ws = {w["workspace_name"]: w for w in self.account.call("GET", f"/api/2.0/accounts/{self.acct_id}/workspaces")}
        w = self._ws.get(name)
        if not w or w.get("workspace_status") != "RUNNING":
            raise RuntimeError(f"Workspace {name} is not running")
        return w

    def ws_api(self, name):
        if name not in self._apis:
            host = "https://" + self.workspace(name)["deployment_name"] + ".cloud.databricks.com"
            self._apis[name] = Api(host, host + "/oidc/v1/token")
        return self._apis[name]

    # ---- account identities
    def service_principal(self, name, create):
        if not re.fullmatch(r"[a-z0-9_]*_proc[a-z0-9_]*", name):
            raise ValueError(f"Refusing a non-Proc service principal: {name}")
        base = f"/api/2.0/accounts/{self.acct_id}/scim/v2/ServicePrincipals"
        found = self.account.call("GET", base + "?filter=" + urllib.parse.quote(f'displayName eq "{name}"')).get("Resources") or []
        if found:
            self.did(False, f"service principal {name}")
            return found[0]
        if not create:
            raise RuntimeError(f"Service principal {name} does not exist yet; set up the team first")
        sp = self.account.call("POST", base, {"displayName": name, "active": True})
        self.did(True, f"service principal {name}")
        return sp

    def assign(self, ws_name, principal_id, label):
        wid = self.workspace(ws_name)["workspace_id"]
        self.account.call("PUT", f"/api/2.0/accounts/{self.acct_id}/workspaces/{wid}/permissionassignments/principals/{principal_id}", {"permissions": ["USER"]})
        self.did(True, f"{label} assigned to {ws_name}")


def create_team_env(run, spec):
    # Proc service principals, in the workspace where each one works.
    for key, ws in (("procIngestionEngineer", spec["workspaces"]["lakehouse"]), ("procDataEngineer", spec["workspaces"]["compute"])):
        sp = run.service_principal(spec["servicePrincipals"][key], create=True)
        run.assign(ws, sp["id"], sp["displayName"])
    # Serverless SQL warehouse in the compute workspace, then who may use it.
    api = run.ws_api(spec["workspaces"]["compute"])
    create, perms = spec["calls"][0]["api"], spec["calls"][1]["api"]
    name = create["body"]["name"]
    existing = [w for w in api.call("GET", "/api/2.0/sql/warehouses").get("warehouses", []) if w["name"] == name]
    if existing:
        wid = existing[0]["id"]
        run.did(False, f"sql warehouse {name}")
    else:
        wid = api.call("POST", create["path"], create["body"])["id"]
        run.did(True, f"sql warehouse {name}")
    api.call("PUT", perms["path"].replace("{id}", wid), perms["body"])
    for a in perms["body"]["access_control_list"]:
        run.grants.append({"principal": a.get("service_principal_name") or a.get("group_name"), "resource": f"warehouse {name}", "permissions": [a["permission_level"]], "kind": "warehouse"})


def create_product_env(run, spec):
    compute = spec["workspaces"]["compute"]
    api = run.ws_api(compute)
    # SQL names a service principal by application ID: swap each `name` for `application-id`.
    sql_names = {}
    # The product's owning entity may differ from the team's, so its Proc principals are ensured here too.
    for name in spec["servicePrincipals"]:
        sp = run.service_principal(name, create=True)
        run.assign(spec["workspaces"]["lakehouse" if "procingestion" in name else "compute"], sp["id"], sp["displayName"])
        sql_names["`" + name + "`"] = "`" + sp["applicationId"] + "`"
    warehouse = f"{spec['team']}_{spec['dataEnv']}_wh"
    found = [w for w in api.call("GET", "/api/2.0/sql/warehouses").get("warehouses", []) if w["name"] == warehouse]
    if not found:
        raise RuntimeError(f"SQL warehouse {warehouse} does not exist yet; set up the team first")
    wid = found[0]["id"]
    for c in spec["calls"]:
        if "sql" in c:
            stmt = c["sql"]
            for k, v in sql_names.items():
                stmt = stmt.replace(k, v)
            try:
                r = api.call("POST", "/api/2.0/sql/statements", {"warehouse_id": wid, "statement": stmt, "wait_timeout": "50s", "on_wait_timeout": "CANCEL"})
                state = (r.get("status") or {}).get("state")
                if state != "SUCCEEDED":
                    raise RuntimeError(f"{state}: {(r.get('status') or {}).get('error', {}).get('message', '')}")
            except RuntimeError:
                if c["kind"] == "tag":  # tags are best effort
                    run.unchanged.append("tag skipped: " + c["sql"][:80])
                    continue
                raise
            run.did(True, c["sql"][:160])
            m = re.match(r"GRANT (.+) ON (\w+) (\S+) TO `([^`]+)`", c["sql"])
            if m:
                run.grants.append({"principal": m.group(4), "resource": f"{m.group(2).lower()} {m.group(3)}", "permissions": [p.strip() for p in m.group(1).split(",")], "kind": "unity-catalog"})
        else:
            api.call(c["api"]["method"], c["api"]["path"], c["api"].get("body"))
            run.did(True, f"{c['api']['method']} {c['api']['path']}")
    # Bind the product catalog to this stage's compute workspace only (isolation mode is set above).
    wsid = run.workspace(compute)["workspace_id"]
    api.call("PATCH", f"/api/2.1/unity-catalog/bindings/catalog/{spec['catalog']}", {"add": [{"workspace_id": int(wsid), "binding_type": "BINDING_TYPE_READ_WRITE"}]})
    run.did(True, f"catalog {spec['catalog']} bound to {compute}")


def handler(event, _context):
    run = None
    try:
        action, stage, spec = event.get("action"), event.get("stage"), event.get("spec") or {}
        if event.get("platform") != "DATABRICKS":
            raise ValueError("This provisioner handles Databricks operations only")
        if action not in ALLOWED_ACTIONS:
            raise ValueError(f"Unknown action {action}")
        if stage in ("UAT", "PROD") and event.get("via") != PROMOTER:
            raise PermissionError(f"{stage} objects are created only by the Environment Promoter")
        run = Run(event)
        {"create_team_env": create_team_env, "create_product_env": create_product_env}[action](run, spec)
        return {"ok": True, "changed": run.changed, "unchanged": run.unchanged, "grants": run.grants}
    except Exception as e:  # reported to Snowflake by the runner; nothing retries on its own
        r = run or type("R", (), {"changed": [], "unchanged": [], "grants": []})
        return {"ok": False, "changed": r.changed, "unchanged": r.unchanged, "grants": r.grants, "error": f"{type(e).__name__}: {e}"}
