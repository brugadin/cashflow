import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions'
import { getDb } from '../shared/db'

app.http('config', {
  methods: ['GET','PUT'],
  route: 'config/{key}',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> => {
    const db = getDb()
    const key = ctx.bindingData['key'] as string
    if (req.method === 'PUT') {
      const body = await req.json().catch(()=> ({} as any))
      db.setConfig(key, body?.value)
      return { status: 200, jsonBody: { ok: true } }
    }
    const v = db.getConfig(key)
    return { status: 200, jsonBody: { key, value: v } }
  }
})
