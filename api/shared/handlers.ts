import { createSWAInvitationService, AzureSWAInvitationService } from "./swa-invitation-service"

export interface CreateInvitationRequest {
  provider: 'aad' | 'github'
  userDetails: string
  roles: string
  domain?: string
  numHoursToExpiration?: number
}

/**
 * Handle creation of invitations with Azure ARM API
 */
export async function handleCreateInvitation(
  req: any,
  context: any,
  db: any
): Promise<any> {
  context.log('Create invitation endpoint called')

  try {
    const {
      provider,
      userDetails,
      roles,
      domain,
      numHoursToExpiration = 168
    }: CreateInvitationRequest = req.body || {}

    // Validate required fields
    if (!provider || !userDetails || !roles) {
      return {
        status: 400,
        body: { error: 'Missing required fields: provider, userDetails, roles' }
      }
    }

    // Get default domain if not provided
    const finalDomain = domain || process.env.SWA_PRIMARY_DOMAIN || 'cashflow.brugadin.com'

    try {
      // Create invitation via Azure ARM API
      const swaService = createSWAInvitationService()
      const invitationUrl = await swaService.createInvitation(
        provider,
        userDetails,
        roles,
        finalDomain,
        Math.min(numHoursToExpiration, 168) // Cap at 7 days max
      )

      // Create URL hash and base64url encoding for storage
      const invitationUrlHash = AzureSWAInvitationService.createUrlHash(invitationUrl)
      const invitationUrlB64Url = AzureSWAInvitationService.createBase64UrlSafe(invitationUrl)

      // Store invitation in database
      const invitation = {
        pk: 'invitations' as const,
        provider,
        userDetails,
        roles,
        invitationUrlHash,
        invitationUrlB64Url,
        numHoursToExpiration: Math.min(numHoursToExpiration, 168),
        domain: finalDomain,
        generatedAt: new Date().toISOString(),
        status: 'pending' as const
      }

      const storedInviteId = await db.createInvitation(invitation)

      // Generate share link for the frontend
      const shareLink = `${req.headers?.origin || `https://${finalDomain}`}/invite?i=${invitationUrlB64Url}`

      context.log(`Invitation created successfully: ${storedInviteId} for ${userDetails}`)

      return {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
        body: {
          invitationUrl, // Return for direct admin use
          inviteId: storedInviteId,
          shareLink
        }
      }

    } catch (error: any) {
      context.log.error('Failed to create invitation:', error)
      
      if (error.message && error.message.includes('App identity lacks Contributor')) {
        return {
          status: 403,
          body: { 
            error: 'Insufficient permissions',
            message: 'App identity lacks Contributor permission on the Static Web App resource.',
            suggestion: 'Please run the permissions verification script: scripts/verify-swa-permissions.ps1'
          }
        }
      }

      return {
        status: 500,
        body: { 
          error: 'Failed to create invitation',
          details: error.message || String(error)
        }
      }
    }

  } catch (error) {
    context.log.error('Create invitation handler error:', error)
    return {
      status: 500,
      body: { 
        error: 'Internal server error', 
        details: error instanceof Error ? error.message : String(error) 
      }
    }
  }
}

/**
 * Handle listing of invitations
 */
export async function handleListInvitations(
  req: any,
  context: any,
  db: any,
  reconcile: boolean
): Promise<any> {
  context.log('List invitations endpoint called')

  try {
    // Get all invitations from database
    const invitations = await db.listInvitations()
    
    // Basic expiration check
    const now = new Date()
    const updatedInvitations = await Promise.all(
      invitations.map(async (invitation: any) => {
        if (invitation.status === 'pending') {
          const expiryTime = new Date(invitation.generatedAt)
          expiryTime.setHours(expiryTime.getHours() + invitation.numHoursToExpiration)
          
          if (now > expiryTime) {
            await db.updateInvitationStatus(invitation.id, 'expired')
            return { ...invitation, status: 'expired' }
          }
        }
        return invitation
      })
    )

    return {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: { invitations: updatedInvitations, reconciled: reconcile }
    }

  } catch (error) {
    context.log.error('List invitations handler error:', error)
    return {
      status: 500,
      body: { 
        error: 'Internal server error', 
        details: error instanceof Error ? error.message : String(error) 
      }
    }
  }
}

/**
 * Handle getting a single invitation
 */
export async function handleGetInvitation(
  req: any,
  context: any,
  db: any,
  inviteId: string
): Promise<any> {
  context.log('Get invitation endpoint called')

  try {
    if (!inviteId) {
      return {
        status: 400,
        body: { error: 'Missing invite ID' }
      }
    }

    const invitation = await db.getInvitation(inviteId)
    if (!invitation) {
      return {
        status: 404,
        body: { error: 'Invitation not found' }
      }
    }

    // Check if invitation has expired
    const now = new Date()
    const expiryTime = new Date(invitation.generatedAt)
    expiryTime.setHours(expiryTime.getHours() + invitation.numHoursToExpiration)
    
    if (now > expiryTime && invitation.status === 'pending') {
      await db.updateInvitationStatus(inviteId, 'expired')
      invitation.status = 'expired'
    }

    return {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: invitation
    }

  } catch (error) {
    context.log.error('Get invitation handler error:', error)
    return {
      status: 500,
      body: { 
        error: 'Internal server error', 
        details: error instanceof Error ? error.message : String(error) 
      }
    }
  }
}

/**
 * Handle marking invitations as accepted when user first logs in
 * This should be called from user endpoints to track invitation acceptance
 */
export async function handleAcceptPendingInvitations(
  userEmail: string,
  context: any,
  db: any
): Promise<{ acceptedCount: number }> {
  context.log(`Checking for pending invitations for user: ${userEmail}`)
  
  try {
    // Get all pending invitations for this user
    const allInvitations = await db.listInvitations()
    const pendingForUser = allInvitations.filter((invitation: any) => 
      invitation.status === 'pending' && 
      invitation.userDetails.toLowerCase() === userEmail.toLowerCase()
    )
    
    let acceptedCount = 0
    const now = new Date()
    const acceptedAt = now.toISOString()
    
    // Update each pending invitation to accepted
    for (const invitation of pendingForUser) {
      // Double-check it hasn't expired
      const expiryTime = new Date(invitation.generatedAt)
      expiryTime.setHours(expiryTime.getHours() + invitation.numHoursToExpiration)
      
      if (now <= expiryTime) {
        await db.updateInvitationStatus(invitation.id, 'accepted', acceptedAt)
        acceptedCount++
        context.log(`Marked invitation ${invitation.id} as accepted for ${userEmail}`)
      } else {
        // Mark as expired instead
        await db.updateInvitationStatus(invitation.id, 'expired')
        context.log(`Invitation ${invitation.id} for ${userEmail} has expired`)
      }
    }
    
    return { acceptedCount }
    
  } catch (error) {
    context.log.error('Handle accept pending invitations error:', error)
    throw error
  }
}
