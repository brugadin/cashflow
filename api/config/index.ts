import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions'
import { getDb } from '../shared/db'

app.http('config', {
  methods: ['GET','PUT'],
  route: 'config/{key}',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest, _ctx: InvocationContext): Promise<HttpResponseInit> => {
    const db = getDb()
    // SWA functions v4: pull last segment after /config/
    const segments = new URL(req.url).pathname.split('/')
    const key = segments[segments.length - 1]
    if (req.method === 'PUT') {
      const body: any = await req.json().catch(()=> ({}))
      db.setConfig(key, body?.value)
      return { status: 200, jsonBody: { ok: true } }
    }
    const v = db.getConfig(key)
    return { status: 200, jsonBody: { key, value: v } }
  }
})
