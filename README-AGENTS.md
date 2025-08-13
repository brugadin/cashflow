# Cashflow Planner — Agent Handoff Guide

This doc is the first read for any autonomous/code agent picking up this project. It contains up-to-date technical and functional context, plus the latest autopilot artifacts.

## What this app is
- A trip-aware personal cashflow planner.
- Frontend: React + Vite + TypeScript + Tailwind; charts with Recharts.
- Backend: Express (TypeScript via tsx) with a lightweight JSON data store.
- Purpose: Let users model accounts, recurring items, and scenarios; visualize balances; export data.

## Key capabilities
- Planner UI with simulation overlays and profit scenarios.
- Telemetry pipeline (client → server) for product analytics.
- Admin UI for telemetry, suggestions, and config.
- Optimizer routes: simulate usage; generate suggestions (OpenAI-driven with safe fallback).
- Autopilot: headless walkthrough (Playwright) + vision suggestions → produces an agent prompt and artifacts for context-driven refactors.
 - Safety advisor: detects floor risk and offers quick fixes; AI-driven recurring adjustments with priorities, preview, and apply.

## Project layout (high signal files)
- Frontend
  - src/planner/Planner.tsx — main planner logic + charts + telemetry hooks.
  - src/planner/model.ts — canonical types, defaults, date/formatting helpers, CSV, sanitizers, recurrenceSummary.
  - src/planner/sim.ts — pure simulation pipeline: expandPlanned, simulate, computeProfitSeries.
  - src/planner/telemetry.ts — sendTelemetry helper and TelemetryEvent union (centralized event names).
  - src/pages/Admin.tsx — admin panels for telemetry, simulator, suggestions, autopilot.
  - src/components/ui/* — small UI primitives (Button, Input, Select, etc.).
- Server
  - server/index.ts — Express entrypoint; routes + static serving.
  - server/lib/db.ts — JSON data store for telemetry/suggestions/config.
  - server/lib/llm.ts — LLM suggestions (text-based) + recurring adjustments API; uses env OPENAI_API_KEY.
  - server/routes/optimizer.ts — /simulate, /suggest, and /recurring-adjustments endpoints.
  - server/routes/autopilot.ts — orchestrates headless sim + vision, emits an agent prompt, zips artifacts.
  - server/sim/simulate-ui.ts — Playwright walkthrough; produces screenshots/HTML to artifacts/sim/<timestamp>/.
  - server/sim/vision.ts — Vision call to OpenAI to propose UX/config changes.
- Infra/dev
  - package.json — scripts (dev, build, start, postinstall downloads Chromium), deps.
  - .env.example — OPENAI_API_KEY and OPENAI_MODEL.

## Data & persistence
- data.sqlite — JSON file that stores telemetry, suggestions, and config.
- Suggestions are appended with kind and payload; autopilot also stores an 'autopilot_prompt' entry with the consolidated prompt.

## Autopilot workflow
1) Headless sim visits / and /admin, clicks common controls, and captures screenshots + HTML.
2) Vision consumes screenshots + current planner_settings and proposes suggestions.
3) The server composes a consolidated prompt referencing artifacts and key files.
4) Admin shows the prompt and artifacts path; you can zip artifacts via /api/autopilot/zip-latest.

Artifacts path: artifacts/sim/<timestamp> — includes PNGs, HTML snapshots, video (.webm), and trace.zip.

## How to run
- Dev: npm run dev
- Prod-like: npm run build && npm start
- Autopilot (from Admin): open /admin and click “Autopilot (vision-driven)”.
- Vision requires OPENAI_API_KEY set in .env; otherwise, fallback info suggestion is used.

Production URL: https://cashflow.brugadin.com (enforced authenticated access).

## Authentication (Azure Static Web Apps + Entra ID)
Microsoft Entra ID (Azure AD) authentication enforced via `public/staticwebapp.config.json`.

Protected routes:
- `/admin` (authenticated)
- `/api/*` (authenticated)

App settings required in the Static Web App (already referenced by config):
- `AAD_CLIENT_ID`
- `AAD_CLIENT_SECRET`

Automated provisioning (script outline):
```
az ad app create \
  --display-name cashflow-swa-auth \
  --web-redirect-uris https://ambitious-beach-0a7bda503.2.azurestaticapps.net/.auth/login/aad/callback \
  --enable-id-token-issuance true \
  --sign-in-audience AzureADMyOrg

APP_ID=$(az ad app list --filter "displayName eq 'cashflow-swa-auth'" --query "[0].appId" -o tsv)
CLIENT_SECRET=$(az ad app credential reset --id $APP_ID --append --display-name "swa-ci" --years 1 --query password -o tsv)

az staticwebapp appsettings set --name cashflow-swa --resource-group mealplan \
  --setting-names AAD_CLIENT_ID=$APP_ID AAD_CLIENT_SECRET=$CLIENT_SECRET
```

Issuer locked to tenant: `https://login.microsoftonline.com/<tenant-id>/v2.0` (single-tenant). For multi-tenant, switch to `/common/` issuer and update app registration audience accordingly.

Login flow: accessing `/admin` redirects to `/.auth/login/aad` and returns with SWA auth cookies.

## Next agent: how to proceed
- Read the consolidated prompt shown in Admin, which includes:
  - Artifacts directory path with screenshots/HTML.
  - Summarized suggestions from vision.
  - Key files to inspect/change.
- Review Planner.tsx UI flows: toggles, overlays, export, settings interactions.
- Implement minimal, clear UX improvements; keep changes small and reversible.
- Maintain telemetry event names/shape for continuity.
- Avoid adding heavy dependencies unless justified.
- Provide a short summary of changes in this README-AGENTS.md (“Change log” section).

## Planner architecture v2 (contracts)
- model.ts
  - Types: AccountId, AccountsMap, Planned, OneOff, SettingsState, Recurrence.
  - Defaults: defaultAccounts, defaultSettings, defaultPlanned.
  - Helpers: iso(date) -> yyyy-mm-dd; fmtEUR(n) -> €#,###; addMonths(d, n); buildCsv(rows);
    sanitizePlanned([...]) (normalizes entries); ensureSettings(obj) (fills defaults);
    recurrenceSummary(planned) (human-readable cadence).
- sim.ts
  - simulate(accounts, planned, oneOffs, start:Date, end:Date, settings) -> { days[], etfInflowsByDate{} }.
  - computeProfitSeries(days[], etfInflowsByDate, alloc, returns) -> keyed profits per day.
- telemetry.ts
  - sendTelemetry({ event: ..., ... }) centralizes POST to /api/telemetry.
  - Event taxonomy (add here if you add new ones):
    settings_changed, planned_changed, date_range_changed, ui_toggle, risk_status,
    oneoff_added, planned_added, preset_applied, main_tab_changed, editor_panel_changed,
  planned_duplicated, planned_edited, safety_fix_applied,
    recurring_llm_proposed, recurring_llm_applied, safety_plan_generated,
    plan_backup_downloaded, plan_backup_restored.

When adding logic, prefer model/sim/telemetry modules so Planner.tsx stays UI-first and testable.

## Change log (append here for each agent iteration)
- [YYYY-MM-DD] Autopilot+vision enabled; Admin exposes agent prompt and artifacts ZIP. — v0.1
- [2025-08-12] Added: quick date presets (3/6/12m), invest overlay toggles in chart header, starting balances editor, Add one‑off & Add planned forms, planned items overview. Preserved telemetry events. Enhanced headless sim to add realistic items and cover 6‑month horizon. — v0.2
 - [2025-08-12] Introduced Safety Advisor with auto‑protect overdraft. Added LLM‑driven recurring adjustments with user priorities (Reduce Wants, Smooth EOM, Keep ETF), preview and apply UI. Headless sim now records video and Playwright trace. — v0.3
 - [2025-08-13] Planned item editing: added Edit button in Planned tab with full-screen modal to edit all properties (type, amount, label, account/from/to, start, recurrence, active), plus duplicate and delete. UI matches existing inputs and selects. — v0.4
 - [2025-08-13] Refactor: extracted src/planner/model.ts, src/planner/sim.ts, src/planner/telemetry.ts. Planner.tsx imports shared logic, and telemetry calls are centralized via sendTelemetry. README updated with module contracts and event taxonomy. — v0.5
 - [2025-08-13] Persistence: overdraft settings (limit, guardrail, auto‑protect) now saved to server config (key: planner_settings) and restored on load; they persist across sessions/devices. — v0.6
 - [2025-08-13] Decoupled balances start from view filter; simulation and KPIs (Next dip, Min personal) now derive from balances start. Updated Safety Plan LLM payload to use full projection days (balancesStart→end). Minor UI hint added near date controls. — v0.7
 - [2025-08-13] Entra ID auth added for Static Web App: protected /admin + /api/*, AAD app registration + secret automation, single-tenant issuer configured. — v0.8
 - [2025-08-13] Enforced global auth (/*) and added custom domain cashflow.brugadin.com. — v0.9
