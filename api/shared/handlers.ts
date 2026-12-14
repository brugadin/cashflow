import { createSWAInvitationService, AzureSWAInvitationService } from './swa-invitation-service'

// Privileged roles are managed out of band in Azure.
const roles = 'member'
const badRequest = { status: 400, body: { error: 'Invalid invitation settings' } }

function invitationOrigin() {
  const domain = process.env.SWA_PRIMARY_DOMAIN || 'cashflow.brugadin.com'
  const origin = new URL('https://' + domain)
  if (origin.hostname !== domain || origin.host !== domain) throw new Error('Invalid configured domain')
  return origin
}

// Apply the same restrictions on creation and on the public landing page.
function isAllowedInvitation(raw: string, origin: URL) {
  if (!raw.startsWith('https://') || /[\x00-\x20\\\x7f]/.test(raw)) return false
  const url = new URL(raw)
  if (url.origin !== origin.origin || url.username || url.password || url.hash) return false
  const params = url.searchParams
  if (url.pathname === '/') return Array.from(params).length === 1 && !!params.get('invite')
  if (url.pathname !== '/.auth/invitations/accept' || !url.search) return false
  const seen = new Set<string>()
  for (const [key] of params) {
    const name = key.toLowerCase()
    if (seen.has(name) || /redirect|returnurl|callback|continue|next/.test(name)) return false
    seen.add(name)
  }
  const expiration = params.get('se')
  return expiration === null || Date.parse(expiration) > Date.now()
}

export async function handleCreateInvitation(req: any, context: any, db: any, actorId: string) {
  const { provider, userDetails, numHoursToExpiration = 168, ...other } = req.body || {}
  if (!['aad', 'github'].includes(provider) || Object.keys(other).length ||
      typeof userDetails !== 'string' || !userDetails.trim() || userDetails.length > 254 ||
      /[\u0000-\u001f\u007f]/.test(userDetails) || !Number.isInteger(numHoursToExpiration) ||
      numHoursToExpiration < 1 || numHoursToExpiration > 168) return badRequest

  const origin = invitationOrigin()
  const invitationUrl = await createSWAInvitationService().createInvitation(
    provider, userDetails.trim(), roles, origin.hostname, numHoursToExpiration
  )
  if (!isAllowedInvitation(invitationUrl, origin)) throw new Error('Unexpected invitation destination')

  const inviteId = await db.createInvitation({
    pk: 'invitations', provider, userDetails: userDetails.trim(), roles,
    domain: origin.hostname, numHoursToExpiration, generatedAt: new Date().toISOString(),
    status: 'valid', invitationUrlHash: AzureSWAInvitationService.createUrlHash(invitationUrl)
  })
  // Return the credential once. Fragments are not sent in HTTP requests or referrers.
  const share = new URL('/invite.html', origin)
  share.hash = 'i=' + AzureSWAInvitationService.createBase64UrlSafe(invitationUrl)
  context.log('Invitation created', { actorId, inviteId, provider, roles })
  return { status: 201, body: { inviteId, shareLink: share.href } }
}

// Select fields explicitly so legacy bearer URLs and hashes never leave storage.
async function metadata(db: any, row: any) {
  const { id, provider, userDetails, roles, domain, generatedAt, numHoursToExpiration } = row
  let status = row.status
  if (status === 'valid' && Date.now() >= Date.parse(generatedAt) + numHoursToExpiration * 3600000) {
    await db.updateInvitationStatus(id, 'expired')
    status = 'expired'
  }
  return { id, provider, userDetails, roles, domain, generatedAt, numHoursToExpiration, status }
}

export async function handleListInvitations(req: any, context: any, db: any, reconcile: boolean) {
  const rows = await db.listInvitations()
  const invitations = await Promise.all(rows.map((row: any) => metadata(db, row)))
  return { status: 200, body: { invitations, reconciled: reconcile } }
}

export async function handleGetInvitation(req: any, context: any, db: any, inviteId: string) {
  const row = await db.getInvitation(inviteId)
  if (!row) return { status: 404, body: { error: 'Invitation not found' } }
  return { status: 200, body: await metadata(db, row) }
}
