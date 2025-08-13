# Cashflow Planner

[![Deploy Static Web App](https://github.com/brugadin/cashflow/actions/workflows/deploy-static-web-app.yml/badge.svg)](https://github.com/brugadin/cashflow/actions/workflows/deploy-static-web-app.yml)

Production (Azure Static Web Apps): https://cashflow.brugadin.com (alias of ambitious-beach-0a7bda503.2.azurestaticapps.net)

- React + Vite frontend with your Planner
- Express backend for telemetry, config, and AI suggestions (LLM-enabled)

## Configure environment

1) Copy `.env.example` to `.env` and set your keys:

```
OPENAI_API_KEY=sk-...   # Needed for LLM + vision features; without it, safe heuristics are used
OPENAI_MODEL=gpt-4o-mini
PORT=8787
```

2) Install dependencies:

```
npm install
```

## Develop

```
npm run dev
```

Frontend: http://localhost:5173

API server: http://localhost:8787 (set PORT to change)

## Build and start (single URL)

```
npm run build
npm run start
```

Then open http://localhost:8787.

## Admin and AI suggestions

- Visit http://localhost:5173/admin during dev, or http://localhost:8787/admin in prod, to:
	- Inspect recent telemetry
	- Run a simple usage simulation
	- Generate feature suggestions via the optimizer (LLM when OPENAI_API_KEY is set; otherwise heuristic fallback)
	- Apply server-side config patches directly from suggestion cards

## Troubleshooting

- Port already in use: stop prior server or set `PORT` in `.env`.
- No OpenAI key: suggestions fall back to safe heuristics.
- Data is stored locally (JSON file). Deleting it resets telemetry/suggestions/config.

## Deployment

The static frontend is deployed via GitHub Actions to Azure Static Web Apps on every push to `main`.

### Custom Domain

Active domain: `cashflow.brugadin.com`

To add/replace:
1. Create/Update DNS CNAME `cashflow` -> `ambitious-beach-0a7bda503.2.azurestaticapps.net`.
2. Add in Azure:
```
az staticwebapp hostname set --name cashflow-swa --resource-group mealplan --hostname cashflow.brugadin.com
```
3. (Optional) Verify:
```
az staticwebapp hostname list --name cashflow-swa --resource-group mealplan -o table
```
4. SSL cert auto-provisions (few minutes). Use `az staticwebapp hostname get` to inspect status.

### Regenerate Deployment Token (if compromised)
```
az staticwebapp secrets reset-api-key --name cashflow-swa --resource-group mealplan --query properties.apiKey -o tsv
```
Update the GitHub secret `AZURE_STATIC_WEB_APPS_API_TOKEN` with the new value:
```
gh secret set AZURE_STATIC_WEB_APPS_API_TOKEN --body <NEW_TOKEN>
```

### Speeding up CI
- Browser downloads (Playwright) are skipped in the deploy workflow.
- If you later add tests needing browsers, remove the skip env var and add a dedicated test workflow.


