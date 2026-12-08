# Minerva intake site (public, step-by-step)

Live: https://dephox829dd3d.cloudfront.net · decision DEC-30 · org change OC-26

A static site (plain HTML/JS, no build step) that walks a person through a **team** or
**data product** request one question at a time, previews every Snowflake name as they type,
and sends the request to n8n. **Nothing is created on submit.** A reviewer listed in
`MINERVA_CONFIG.WEB_REVIEWERS` gets an email with a one-time link; approving runs the same
`Save Team` / `Register Data Product` workflows the Orchestrator uses, and the submitter is emailed
the result. Okta is not involved in the site at all; it stays the way people sign in to Snowflake.

```
browser ──HTTPS──> CloudFront (WAF rate limits) ──/api/*──> n8n webhook /webhook/minerva-web/api/*  (header X-Minerva-Web-Key)
                      └── everything else ──> private S3 bucket (Origin Access Control)
```

## Files

| File | Purpose |
|---|---|
| `index.html`, `app.js`, `styles.css` | the wizard (product: 9 steps, team: 6 steps), drafts kept in the browser's localStorage |
| `review.html`, `review.js` | the reviewer page behind the one-time link (`/review.html?token=…`) |
| `404.html` | shown for unknown paths |
| `naming.js` (not in this folder) | copied from `n8n/lib/naming.js` at deploy time, so the browser preview and n8n run the same naming code |

## API (n8n workflow "Minerva – Web API (public intake)", `DN4PvReY30LuqEjm`)

Built by `scripts/build_web_api.py` from `n8n/lib/nodes/web.*`; every webhook requires the origin header, which only CloudFront sends.

| Method | Path | Does |
|---|---|---|
| GET | `/api/lists` | areas, team names with their owning-entity choices and product names, the 43-source list, layers, classifications. Names only: no emails, purposes or descriptions. |
| POST | `/api/submit` | validates with `naming.js` (same rules as the Orchestrator tools), runs one AI check (duplicates, classification, canonical name) with the result stored for the reviewer, inserts `WEB_SUBMISSION` as `PENDING_REVIEW`, emails the reviewers through the Notifier. A filled hidden `website` field (bot trap) is rejected. |
| GET | `/api/review?token=` | the request behind a review token |
| POST | `/api/decide` | `{token, decision: approve\|reject, reviewerEmail, note}`. Approve runs Save Team or Register Data Product and records `APPROVED` (or `FAILED` with the worker's errors); reject records `REJECTED`. Either way the submitter is emailed and the token is spent. |

## Controls

- **Human gate:** every web request waits for a reviewer; the Orchestrator chat and the Team Setup Form keep their existing behaviour.
- **Public page, private data:** the site never receives emails, purposes or descriptions of existing teams and products; the AI prompt (which does include product descriptions) runs server-side only.
- **Abuse limits:** AWS WAF blocks an IP after 100 `/api/*` requests or 1,000 page requests per 5 minutes; the AI check runs once per valid submission; input lengths are capped server-side.
- **Trial mode:** all emails (reviewer and submitter) go to the trial address while `TRIAL_MODE` is on, with the intended recipients in the banner.
- **Audit:** `WEB_SUBMISSION` keeps payload, naming preview, AI findings, reviewer, note, worker result, client IP and user agent; migration 034 wrote `CHANGE_REQUEST`/`AUDIT_EVENT`.

## Deploy

```
python3 scripts/build_n8n_code.py          # paste naming.js into the node sources
python3 scripts/build_web_api.py --push    # update the n8n workflow
scripts/deploy_web.sh                      # upload web/ + naming.js to S3 and invalidate CloudFront (needs AWS CLI)
```

AWS (account 573509103721): bucket `minerva-intake-573509103721` (us-east-2, private), CloudFront `E2DQTEFWBYPZW0`,
OAC `E27PHJM5YVNI7F`, WAF web ACL `minerva-intake-waf` (us-east-1, CloudFront scope). The origin key lives in
`.env` (`WEB_ORIGIN_KEY`), in the CloudFront origin header and in the n8n credential "Minerva Web origin key"; rotate all three together.
Reviewers and the site URL are `MINERVA_CONFIG` rows `WEB_REVIEWERS` and `WEB_BASE_URL`.

## Design notes (for future refinement)

The look is deliberately plain and enterprise-neutral; everything is driven by the tokens at the top of `styles.css`.

- **Tokens.** Neutral scale `--n-*`, one brand green (`--brand-600/700/100`), four semantic pairs (info / ok / warn / err), a 4px spacing scale `--s-*`, a six-step type scale `--fs-*`, radius and two shadows. Change colours or density there, not in component rules.
- **Shell.** Sticky 56px top bar with the brand mark, page container 1120px, footer pinned to the bottom of short pages.
- **Wizard.** Horizontal numbered stepper with named steps (done / current / upcoming; collapses to the current step under 640px), a form panel (head, body, footer with Back / Continue) and a sticky summary rail that shows the Snowflake names as key/value rows while you type. The review step reuses the same rail.
- **Controls.** 40px inputs, custom select arrow, radio and checkbox groups rendered as selectable rows inside `fieldset`/`legend` (Yes/No questions side by side), repeating source rows with a brand accent border. Required is the default; optional fields say so.
- **Feedback.** Error, warning, success and info banners share one shape with a leading icon; the error box is `role="alert"` and clears itself once the step validates again. Status badges (`PENDING REVIEW`, `APPROVED`, `REJECTED`, `FAILED`) on the reviewer page.
- **Accessibility.** Skip link, single focus-ring style, `prefers-reduced-motion` respected, colour contrast at or above 4.5:1 for text, no information carried by colour alone.
- **Reviewer page.** Two columns: the request (automatic check first, then the key/value summary) and a sticky decision panel with Approve as the primary action and Reject as a destructive secondary.
