import { ApiContext, ApiRequest, ApiResponse, IDatabase } from '../types'

export interface CreateInvitationRequest {
  provider: 'aad' | 'github'
  userDetails: string
  roles: string
  domain?: string
  numHoursToExpiration?: number
}

export interface CreateInvitationResponse {
  invitationUrl: string
  inviteId: string
  shareLink: string
}

/**
 * Note: This handler provides the database operations for invitations.
 * The actual Azure ARM API calls are handled in the API layer.
 */

/**
 * List all invitations with basic status checks
 */
export async function handleListInvitations(
  req: ApiRequest,
  context: ApiContext,
  db: IDatabase
): Promise<ApiResponse> {
  context.log('List invitations endpoint called')

  try {
    if (req.method !== 'GET') {
      return {
        status: 405,
        body: { error: 'Method not allowed' }
      }
    }

    // Get all invitations from database
    const invitations = await db.listInvitations()
    
    // Basic expiration check
    const now = new Date()
    const updatedInvitations = await Promise.all(
      invitations.map(async (invitation) => {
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
      body: { invitations: updatedInvitations }
    }

  } catch (error) {
    context.logError('List invitations handler error:', error)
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
 * Get a single invitation by ID (for invitation page)
 */
export async function handleGetInvitation(
  req: ApiRequest,
  context: ApiContext,
  db: IDatabase
): Promise<ApiResponse> {
  context.log('Get invitation endpoint called')

  try {
    if (req.method !== 'GET') {
      return {
        status: 405,
        body: { error: 'Method not allowed' }
      }
    }

    const inviteId = req.params.inviteId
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
    context.logError('Get invitation handler error:', error)
    return {
      status: 500,
      body: { 
        error: 'Internal server error', 
        details: error instanceof Error ? error.message : String(error) 
      }
    }
  }
}
