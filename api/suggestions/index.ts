import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions'
import { getDb } from '../shared/db'

app.http('suggestions', {
  methods: ['GET','POST','PUT'],
  route: 'suggestions{*rest}',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest, _ctx: InvocationContext): Promise<HttpResponseInit> => {
    const db = getDb()
    const url = new URL(req.url)
    const path = url.pathname
    if (req.method === 'POST' && /\/suggestions$/.test(path)) {
      const body: any = await req.json().catch(()=> ({}))
      db.insertSuggestion(body?.kind || 'tweak', body)
      return { status: 200, jsonBody: { ok: true } }
    }
    if (req.method === 'PUT' && /\/suggestions\/apply$/.test(path)) {
      const body: any = await req.json().catch(()=> ({}))
      const { key, value } = body || { key: undefined, value: undefined }
      if (!key) return { status: 400, jsonBody: { error: 'key required' } }
      db.setConfig(key, value)
      return { status: 200, jsonBody: { ok: true } }
    }
    // default: list
    const rows = db.listSuggestions(100)
    return { status: 200, jsonBody: rows }
  }
})
