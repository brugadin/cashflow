import '../shared/appInsights' // Initialize Application Insights
import { getDatabase } from '../shared/db'

// Enhanced health check returning DB connectivity status & diagnostics
export default async function (context: any, req: any): Promise<void> {
  const started = Date.now()
  let dbStatus: any = { attempted: true }

  try {
    const probeStart = Date.now()
    await getDatabase().getConfig('planner_settings')
    dbStatus.healthy = true
    dbStatus.latencyMs = Date.now() - probeStart
  } catch {
    dbStatus.healthy = false
    context.log.error('Database health check failed')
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
