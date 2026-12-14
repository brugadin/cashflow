import '../shared/appInsights'
import { getDatabase } from '../shared/db'

// Keep the deployment health check meaningful without publishing runtime diagnostics.
export default async function (context: any): Promise<void> {
  let ok = false
  try {
    await getDatabase().getConfig('planner_settings')
    ok = true
  } catch {
    context.log.error('Database health check failed')
  }
  context.res = {
    status: ok ? 200 : 500,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: { ok }
  }
}
