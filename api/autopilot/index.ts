import { app, HttpRequest, HttpResponseInit } from '@azure/functions'

// Stub function (heavy headless simulation removed for Functions deployment stability)
app.http('autopilot-run', {
  methods: ['POST'],
  route: 'autopilot/run',
  authLevel: 'anonymous',
  handler: async (_req: HttpRequest): Promise<HttpResponseInit> => {
    return { status: 501, jsonBody: { error: 'Autopilot simulation disabled in Functions deployment (stub).' } }
  }
})
