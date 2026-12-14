// Azure Static Web Apps supplies this header to its managed Functions.
// Do not expose the Functions origin directly or trust client-supplied identity headers.
type RequestWithHeaders = { headers?: Record<string, unknown> }

export function requirePrincipal(context: any, req: RequestWithHeaders, admin = false): string | null {
  const header = req?.headers?.['x-ms-client-principal']
  if (typeof header === 'string' && header.length <= 65536 && /^[A-Za-z0-9+/]+={0,2}$/.test(header)) {
    try {
      const bytes = Buffer.from(header, 'base64')
      const canonical = bytes.toString('base64')
      if (header === canonical || header === canonical.replace(/=+$/, '')) {
        const { userId, userRoles } = JSON.parse(bytes.toString('utf8'))
        if (typeof userId === 'string' && userId.trim() && userId !== 'anonymous'
          && Array.isArray(userRoles) && userRoles.every(role => typeof role === 'string')
          && userRoles.includes('authenticated') && (!admin || userRoles.includes('administrator'))) {
          return userId
        }
      }
    } catch {
      // The response must never include claims or parser errors.
    }
  }
  context.res = {
    status: 403,
    headers: { 'Cache-Control': 'no-store' },
    body: { error: 'Forbidden' }
  }
  return null
}

export function requireAdministrator(context: any, req: RequestWithHeaders) {
  return requirePrincipal(context, req, true)
}
