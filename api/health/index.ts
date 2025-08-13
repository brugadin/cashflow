import { app, HttpRequest, HttpResponseInit } from '@azure/functions'

// Temporary unauthenticated health check for deployment verification. Remove after confirming Functions API is live.
app.http('health', {
  methods: ['GET'],
  route: 'health',
  authLevel: 'anonymous',
  handler: async (_req: HttpRequest): Promise<HttpResponseInit> => {
    return { status: 200, jsonBody: { ok: true, ts: new Date().toISOString() } }
  }
})
