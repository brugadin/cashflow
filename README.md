# Trip‑Aware Cashflow Planner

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

