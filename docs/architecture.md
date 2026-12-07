# Architecture (visual guide)

All diagrams render natively on GitHub (Mermaid). Read them top to bottom: the big picture, then each flow, then the data model.

## 1. System context

```mermaid
flowchart LR
    subgraph People
        U[Requester<br/>Data Leader / DPM / Engineer]
        A[Approver<br/>named per gate]
    end

    subgraph n8n["n8n Cloud (runtime)"]
        O{{Minerva Orchestrator<br/>n8n Agent · Claude Sonnet}}
        T1[lookup_teams_and_products]
        T2[save_team]
        T3[register_data_product]
        F[/Approvals form/]
        R((Runner<br/>every 5 min))
        P[Environment Promoter]
        N[Notifier<br/>trial-mode aware]
        GP[Git Publisher]
        GI[Git Ingest]
        AP[Access Provisioner]
        OP[Okta Provisioner]
    end

    SF[(Snowflake<br/>records · grants · environments)]
    GH[(GitHub org<br/>Minerva-Agentic)]
    OK[Okta<br/>accounts · SAML SSO]
    GM[Gmail]

    U -- chat --> O
    O --> T1 & T2 & T3
    T1 --> SF
    T2 --> SF & GP & AP & OP
    T3 --> SF & GP
    GP --> GH
    GH -- merged PR webhook --> GI --> SF
    AP --> SF
    OP --> OK
    OK -- SSO --> SF
    A --> F --> P
    R --> P
    P --> SF
    T2 & T3 & P & R & F --> N --> GM
```

## 2. Orchestrator: plan → approve → act

```mermaid
sequenceDiagram
    actor U as Requester
    participant O as Orchestrator Agent
    participant L as lookup tool
    participant W as write tool<br/>(save_team / register_data_product)
    participant SF as Snowflake
    participant GH as GitHub
    participant N as Notifier

    U->>O: "Add sam_lee as a Data Consumer to EHS"
    O->>L: look up team, members, products
    L->>SF: SELECT
    SF-->>L: current state
    L-->>O: facts
    O-->>U: Plan: what will change, who approves, policy checks passed.<br/>"Reply yes to proceed"
    U->>O: yes
    Note over O,W: write tools have requireApproval = true (hard gate)
    O->>W: execute
    W->>SF: MERGE team / member / product (SBX)
    W->>GH: open agent/<request_id> PR → validate → auto-merge
    W->>N: PRODUCT_REGISTERED_SANDBOX / TEAM_* event
    N-->>U: [TRIAL] email to the approver
    W-->>O: result + request ID
    O-->>U: Done, with evidence
```

## 3. Environment lifecycle (SBX → DEV → UAT → PROD)

```mermaid
stateDiagram-v2
    [*] --> SBX: registered (Orchestrator / form)
    SBX --> DEV: Registration approver confirms<br/>(immediate, per item)
    DEV --> UAT: Ingestion approver AND Design approver sign<br/>(promotes on the second signature)
    UAT --> NOMINATED: Runner simulation passes (automatic)
    UAT --> SIMULATION_FAILED: simulation fails
    SIMULATION_FAILED --> UAT: next run
    NOMINATED --> SCHEDULED: human sets PROD date and time
    SCHEDULED --> PROD: Runner executes at that time
    PROD --> [*]: LIVE

    note right of SBX
        Registration only.
        No ingestion, no design.
    end note
    note right of DEV
        Ingestion pipelines may be built here
        before GIS/Privacy assessments finish (OC-13).
        Assessment IDs gate DEV → UAT.
    end note
```

## 4. What one approval click does

```mermaid
flowchart TD
    A[Approver submits decision<br/>/form/minerva-approvals] --> B{Approver matches<br/>APPROVER_ASSIGNMENT<br/>or default persona?}
    B -- no --> X[Reject, record nothing]
    B -- yes --> C[(PROMOTION_GATE<br/>decision · approver · timestamp)]
    C --> D{All gates for this<br/>transition satisfied?}
    D -- no --> E[Notify: decision recorded,<br/>waiting for the other approver]
    D -- yes --> P[Environment Promoter]
    P --> P1[Create DB · warehouse · roles<br/>TEAM_ENV, _WH, _READER/_ENGINEER/_PROC]
    P --> P2[Grant roles to members<br/>by persona matrix]
    P --> P3[(PROMOTION_EVENT<br/>EVENT_AT · APPROVER_EMAIL)]
    P --> P4[(CHANGE_REQUEST<br/>CHG number · type · risk ·<br/>validation · evidence · close code)]
    P2 --> P5[(ACCESS_GRANT_LOG<br/>one row per grant · 12-month expiry)]
    P --> P6[Update ENV_STAGE / STAGE_STATUS]
    P3 & P4 & P5 & P6 --> N[Notifier → approver + team leads]
```

## 5. Trial mode (how every email is routed)

```mermaid
flowchart LR
    E[Any platform event] --> N[Notifier]
    N --> R[Resolve intended recipients<br/>members · approver assignments · policy defaults]
    R --> C{MINERVA_CONFIG.TRIAL_MODE<br/>== 'false'?}
    C -- "no (fail closed)" --> T["Send only to TRIAL_EMAIL<br/>subject: [TRIAL] …<br/>banner lists intended recipients"]
    C -- yes --> L[Send to the real recipients]
    T & L --> G[Gmail]
    T & L --> LOG[(NOTIFICATION_LOG)]
```

## 6. Git paper trail

```mermaid
flowchart LR
    subgraph Agent path
        A1[Tool writes Snowflake] --> A2[Git Publisher opens<br/>agent/&lt;request_id&gt; PR in area repo]
        A2 --> A3[validate Action runs]
        A3 -- passes --> A4[auto-merge]
    end
    subgraph Human path
        H1[Person edits teams/&lt;TEAM&gt;.json] --> H2[Opens PR] --> H3[validate Action] --> H4[Human merges]
    end
    A4 & H4 --> W[Org webhook · HMAC verified] --> GI[Git Ingest]
    GI -- agent PR --> S1[(Stamp PR/commit lineage)]
    GI -- human PR --> S2[(Sync into Snowflake · SOURCE=GITHUB)]
```

## 7. Data model (core tables)

```mermaid
erDiagram
    TEAM ||--o{ TEAM_MEMBER : has
    TEAM ||--o{ DATA_PRODUCT : owns
    TEAM ||--o{ APPROVER_ASSIGNMENT : "approvers per gate"
    TEAM ||--o{ PROMOTION_GATE : decisions
    TEAM ||--o{ PROMOTION_EVENT : promotions
    TEAM ||--o{ CHANGE_REQUEST : changes
    CHANGE_REQUEST ||--o{ ACCESS_GRANT_LOG : "grants in change"
    DATA_PRODUCT ||--o{ SIMULATION_RUN : "UAT runs"
    DATA_PRODUCT ||--o{ PROMOTION_SCHEDULE : "PROD date"
    TEAM ||--o{ AUDIT_EVENT : log
    TEAM ||--o{ NOTIFICATION_LOG : emails

    TEAM { string TEAM_ID string TEAM_NAME string ENV_STAGE string STAGE_STATUS }
    DATA_PRODUCT { string PRODUCT_ID string PRODUCT_NAME string CLASSIFICATION string ENV_STAGE string STAGE_STATUS }
    PROMOTION_GATE { string GATE_TYPE string DECISION string APPROVER_EMAIL timestamp DECIDED_AT }
    PROMOTION_EVENT { string FROM_ENV string TO_ENV string TRIGGER_TYPE string APPROVER_EMAIL timestamp EVENT_AT }
    CHANGE_REQUEST { number CHANGE_SEQ string CHANGE_TYPE string RISK string CLOSE_CODE variant EVIDENCE }
    ACCESS_GRANT_LOG { string MEMBER_EMAIL string SNOWFLAKE_ROLE string ACCESS_LEVEL timestamp EXPIRES_AT }
```

## 8. Human-first vs agentic-first (where the time goes)

```mermaid
gantt
    title Add an analyst with read access (illustrative)
    dateFormat X
    axisFormat %s

    section Human-first
    Access form            :h1, 0, 1
    SailPoint ticket queue :h2, 1, 4
    Reviewer approval      :h3, 4, 6
    Admin grants role      :h4, 6, 8

    section Agentic-first
    Chat request + plan    :a1, 0, 1
    Approver says yes      :a2, 1, 2
    Agent grants + logs    :a3, 2, 3
```

*Units are illustrative days (human-first) versus minutes (agentic-first). `V_TRIAL_SHOWCASE` holds the measured timings from the trial.*

## n8n canvas screenshots

Screenshots of each n8n workflow canvas live in [`diagrams/n8n/`](diagrams/n8n/) once captured. Workflow IDs are listed in [`../n8n/README.md`](../n8n/README.md).
