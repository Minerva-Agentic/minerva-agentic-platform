# n8n workflows, node by node

Each diagram mirrors the node layout of the workflow in n8n (as of 2026-12-07). Snowflake nodes are shown as cylinders, decisions as diamonds, sub-workflow calls as double boxes. Canvas screenshots, when added, live in [`diagrams/n8n/`](diagrams/n8n/).

## Minerva Orchestrator (Agent `RVqlQfj4LvQ8SDLP`)

```mermaid
flowchart LR
    C([n8n chat]) --> A{{Orchestrator<br/>Claude Sonnet 5}}
    A --> L[[lookup_teams_and_products]]
    A -. requires approval .-> S[[save_team]]
    A -. requires approval .-> R[[register_data_product]]
    L --> SF[(Snowflake)]
    S --> SF
    R --> SF
```

Instructions enforce: lookup first → plan summary ending "Reply yes to proceed" → write tool only on a later turn.

## Save Team (`33KHOAd4LabyRGV4`)

```mermaid
flowchart LR
    T([Tool input]) --> N[Normalize Input] --> L[(Load Team Context)] --> P[Plan Team Change] --> V{Valid?}
    V -- no --> E[Errors]
    V -- yes --> O[One Statement Per Item] --> A[(Apply Team Change)]
    A --> G[[Publish to GitHub<br/>Git Publisher]]
    A --> X[[Provision Access<br/>Access Provisioner + Okta]]
    G & X --> R[Result] --> NT[[Notify Team Change<br/>APPROVER:REGISTRATION]]
```

## Register Data Product (`fOP01ezdzo52p1vv`)

```mermaid
flowchart LR
    T([Tool input]) --> L[(Load Product Context)] --> P[Plan Product] --> V{Valid?}
    V -- no --> E[Errors]
    V -- yes --> O[One Statement Per Item] --> A[(Apply Product)] --> R[Result]
    R --> AA{Auto-approved?<br/>Public / Internal}
    AA -- yes --> PV[[Provision Schema<br/>Product Provisioner · SBX only]] --> PG[[Publish Product<br/>Git Publisher]]
    AA -- "no (Confidential / Restricted)" --> PA[PENDING_APPROVAL]
    R --> NT[[Notify Registration<br/>APPROVER:REGISTRATION]]
```

## Environment Approvals form (`pW4xw6Qcz7lzCjOf`, `/form/minerva-approvals`)

```mermaid
flowchart TD
    F([Form: approver email]) --> LP[(Load Pending Items)] --> B[Build Decision Page] --> D([Decision page])
    D --> PS[Parse Selection] --> LG[(Load Gate Context)] --> EV{Evaluate Decision<br/>approver allowed?}
    EV --> GS[Gate Statements] --> RG[(Record Gate<br/>PROMOTION_GATE)]
    RG --> PN{Promote Now?<br/>all gates satisfied}
    PN -- yes --> PR[[Promote<br/>Environment Promoter]] --> PP([Promoted page])
    PN -- no --> ND[[Notify Decision]] --> DP([Decision recorded page])
```

## Environment Promoter (`Fg7CyhoABAuDTlgG`, sub-workflow)

```mermaid
flowchart LR
    I([objectType · objectId · toEnv<br/>approverEmail · triggerType · gateIds]) --> L[(Load Promotion Context)]
    L --> P[Plan Promotion<br/>validate transition · build DDL + grants]
    P --> R[(Run Promotion SQL<br/>DB · WH · roles · schema · member grants)]
    R --> REC[Record Promotion<br/>stage update · PROMOTION_EVENT · AUDIT_EVENT<br/>CHANGE_REQUEST · ACCESS_GRANT_LOG]
    REC --> S[(Save Promotion Record)] --> RES[Promotion Result] --> N[[Notify Promotion<br/>approver + TEAM_LEADS]]
```

## Environment Runner (`aSMk7vWBGe8yNZCN`, every 5 minutes)

```mermaid
flowchart LR
    S((Schedule)) --> A[(Products Awaiting Simulation<br/>ENV_STAGE = UAT)]
    A --> SIM[Simulate - stub] --> RS[(Record Simulation<br/>SIMULATION_RUN · NOMINATED)]
    RS --> NOM[Nominations] --> NN[[Notify Nomination<br/>APPROVER:PROD_SCHEDULE]]
    S --> D[(Due PROD Promotions<br/>PROMOTION_SCHEDULE)] --> M[(Mark Running)] --> PP[[Promote to PROD<br/>Environment Promoter]] --> C[(Close Schedule)]
```

## Notifier (`7OmumMNCTE8yiiB4`, sub-workflow)

```mermaid
flowchart LR
    I([eventType · teamId · to · audience · subject · body]) --> R[(Resolve Recipients<br/>members · approver assignments · config)]
    R --> T[Apply Trial Mode<br/>TRIAL_MODE != 'false' → TRIAL_EMAIL only<br/>subject [TRIAL] + banner]
    T --> G[Send Email<br/>Gmail] --> L[(Log Notification<br/>NOTIFICATION_LOG)]
```

## Git Ingest (`eHLR7UuDqlnOq5EW`, org webhook)

```mermaid
flowchart LR
    W([GitHub pull_request webhook]) --> H{HMAC valid<br/>and merged?}
    H -- no --> X[Ignore]
    H -- yes --> F[Fetch changed team / product files]
    F --> K{Agent PR?}
    K -- yes --> S1[(Stamp PR + commit lineage)]
    K -- no --> S2[(Sync into Snowflake<br/>SOURCE = GITHUB · retire deleted)]
    S1 & S2 --> A[(AUDIT_EVENT)]
```
