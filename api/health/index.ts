import '../shared/appInsights' // Initialize Application Insights
import { getDatabase } from '../shared/db'

// Enhanced health check returning DB connectivity status & diagnostics
export default async function (context: any, req: any): Promise<void> {
  const started = Date.now()
  const db = getDatabase()
  let dbStatus: any = { attempted: true }

  try {
    const probeStart = Date.now()
    await db.getConfig('planner_settings')
    dbStatus.healthy = true
    dbStatus.latencyMs = Date.now() - probeStart
  } catch (err: any) {
    dbStatus.healthy = false
    dbStatus.error = err?.message || String(err)
    dbStatus.suggestions = buildDbSuggestions(dbStatus.error)
  }

  const ok = dbStatus.healthy === true
  context.res = {
    status: ok ? 200 : 500,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: {
      ok,
      ts: new Date().toISOString(),
      latencyMs: Date.now() - started,
      environment: process.env.NODE_ENV || 'production',
      version: process.env.GITHUB_SHA?.slice(0,7) || undefined,
      db: dbStatus
    }
  }
}

function buildDbSuggestions(message: string | undefined): string[] {
  if (!message) return genericDbSuggestions()
  const lower = message.toLowerCase()
  const out = new Set<string>()
  if (lower.includes('unauthorized') || lower.includes('forbidden') || lower.includes('401') || lower.includes('403')) {
    out.add('Validate COSMOS_DB_KEY and ensure correct database / container permissions.')
  }
  if (lower.includes('not found')) {
    out.add('Confirm the Cosmos DB database & container exist (provision if missing).')
  }
  if (lower.includes('timeout')) {
    out.add('Check firewall / network rules; consider increasing connection timeout.')
  }
  if (lower.includes('etimedout') || lower.includes('econn') || lower.includes('connection')) {
    out.add('Verify outbound connectivity from Static Web App to Cosmos endpoint.')
  }
  genericDbSuggestions().forEach(s => out.add(s))
  return Array.from(out)
}

function genericDbSuggestions(): string[] {
  return [
    'Ensure COSMOS_DB_ENDPOINT / COSMOS_DB_KEY settings are present in Azure Static Web App configuration.',
    'Verify partition key definition (/pk) matches container schema.',
    'Check recent deployment logs for initialization errors.',
    'If keys were rotated, redeploy or update app settings to match.'
  ]
}
