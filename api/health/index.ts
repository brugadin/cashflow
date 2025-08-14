// Temporary unauthenticated health check for deployment verification. Remove after confirming Functions API is live.
export default async function (context: any, req: any): Promise<void> {
  context.res = {
    status: 200,
    body: { ok: true, ts: new Date().toISOString() }
  }
}
