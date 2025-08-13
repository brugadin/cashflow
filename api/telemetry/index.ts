import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions'
import { getDb } from '../shared/db'

app.http('telemetry', {
  methods: ['GET','POST'],
  route: 'telemetry',
  authLevel: 'anonymous', // SWA front-end handles auth/role; can tighten later
  handler: async (req: HttpRequest, _ctx: InvocationContext): Promise<HttpResponseInit> => {
    const db = getDb()
    if (req.method === 'POST') {
      const body: any = await req.json().catch(()=> ({}))
      db.insertTelemetry(body?.event || 'unknown', body)
      return { status: 200, jsonBody: { ok: true } }
    }
    const rows = db.listTelemetry(200)
    return { status: 200, jsonBody: rows }
  }
})
