import { ApiContext, ApiRequest, ApiResponse, IDatabase } from '../types'

/**
 * Comprehensive health check used by local dev server (and optionally other runtimes).
 * Performs a lightweight DB liveness probe when a database instance is supplied.
 * Returns 500 if the DB probe fails so external monitors can alert quickly.
 */
export async function handleHealthRequest(
  req: ApiRequest,
  context: ApiContext,
  db?: IDatabase
): Promise<ApiResponse> {
  const started = Date.now()
  context.log('Health check endpoint called')

  const environment = process.env.NODE_ENV || 'development'
  const dbInfo: any = { attempted: false }

  if (db) {
    dbInfo.attempted = true
    const dbStart = Date.now()
    try {
      // Use a very cheap call – fetch planner_settings config (always initialized) or fallback to listTelemetry(1)
      await db.getConfig('planner_settings')
      dbInfo.healthy = true
      dbInfo.latencyMs = Date.now() - dbStart
    } catch (err: any) {
      dbInfo.healthy = false
      dbInfo.latencyMs = Date.now() - dbStart
      dbInfo.error = err instanceof Error ? err.message : String(err)
      dbInfo.suggestions = buildDbSuggestions(dbInfo.error)
      context.logError('Health DB probe failed', err)
    }
  }

  const ok = !dbInfo.attempted || dbInfo.healthy === true

  return {
    status: ok ? 200 : 500,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: {
      ok,
      ts: new Date().toISOString(),
      environment,
      uptimeSeconds: process.uptime?.() ?? undefined,
      latencyMs: Date.now() - started,
      db: dbInfo,
    }
  }
}

function buildDbSuggestions(message: string | undefined): string[] {
  if (!message) return genericDbSuggestions()
  const lower = message.toLowerCase()
  const out = new Set<string>()

  if (lower.includes('enoent') || lower.includes('not found')) {
    out.add('Verify the target database/container exists (Cosmos: database & container names).')
  }
  if (lower.includes('eai_again') || lower.includes('enotfound') || lower.includes('getaddrinfo')) {
    out.add('Check DNS / endpoint URL (COSMOS_DB_ENDPOINT).')
  }
  if (lower.includes('unauthorized') || lower.includes('forbidden') || lower.includes('401') || lower.includes('403')) {
    out.add('Validate COSMOS_DB_KEY (regenerate key in Azure Portal if rotated).')
    out.add('Confirm the key has not expired / been regenerated without updating the app settings.')
  }
  if (lower.includes('etimedout') || lower.includes('timeout')) {
    out.add('Check network/firewall rules (Cosmos account firewall / VNet).')
  }
  if (lower.includes('ecconnrefused') || lower.includes('connection')) {
    out.add('Confirm outbound network access is allowed from the hosting environment.')
  }

  genericDbSuggestions().forEach(s => out.add(s))
  return Array.from(out)
}

function genericDbSuggestions(): string[] {
  return [
    'Ensure required environment variables are set: COSMOS_DB_ENDPOINT, COSMOS_DB_KEY, COSMOS_DB_DATABASE, COSMOS_DB_CONTAINER.',
    'If running locally without Cosmos, supply a LocalDatabase instance or disable DB-dependent features.',
    'Check recent deployment logs for initialization errors.',
    'Verify container partition key matches /pk as expected.'
  ]
}
