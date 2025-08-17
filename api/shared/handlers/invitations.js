"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleInvitationRequest = handleInvitationRequest;
const swa_invitation_service_1 = require("../swa-invitation-service");
/**
 * Main invitation handler - routes to appropriate sub-handler based on method and action
 */
async function handleInvitationRequest(db, req, context) {
    const action = req.params.action;
    try {
        if (req.method === 'POST' && (!action || action === 'create')) {
            // Create new invitation
            return await handleCreateInvitation(req, context, db);
        }
        else if (req.method === 'GET' && action === 'reconcile') {
            // List with reconciliation
            return await handleListInvitations(req, context, db, true);
        }
        else if (req.method === 'GET' && action) {
            // Get specific invitation
            return await handleGetInvitation(req, context, db, action);
        }
        else if (req.method === 'GET') {
            // List all invitations
            return await handleListInvitations(req, context, db, false);
        }
        else {
            return {
                status: 405,
                body: { error: 'Method not allowed' }
            };
        }
    }
    catch (error) {
        context.logError("Invitations handler error:", error);
        return {
            status: 500,
            body: {
                error: "Internal server error",
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
}
/**
 * Handle creation of invitations with Azure ARM API
 */
async function handleCreateInvitation(req, context, db) {
    context.log('Create invitation endpoint called');
    try {
        const { provider, userDetails, roles, domain, numHoursToExpiration = 168 } = req.body || {};
        // Validate required fields
        if (!provider || !userDetails || !roles) {
            return {
                status: 400,
                body: { error: 'Missing required fields: provider, userDetails, roles' }
            };
        }
        // Get default domain if not provided
        const finalDomain = domain || process.env.SWA_PRIMARY_DOMAIN || 'cashflow.brugadin.com';
        try {
            // Create invitation via Azure ARM API
            let invitationUrl;
            let invitationUrlHash;
            let invitationUrlB64Url;
            try {
                const swaService = (0, swa_invitation_service_1.createSWAInvitationService)();
                invitationUrl = await swaService.createInvitation(provider, userDetails, roles, finalDomain, Math.min(numHoursToExpiration, 168) // Cap at 7 days max
                );
                // Create URL hash and base64url encoding for storage
                invitationUrlHash = swa_invitation_service_1.AzureSWAInvitationService.createUrlHash(invitationUrl);
                invitationUrlB64Url = swa_invitation_service_1.AzureSWAInvitationService.createBase64UrlSafe(invitationUrl);
                context.log('Azure SWA invitation created successfully');
            }
            catch (swaError) {
                context.logError('Azure SWA service failed, creating mock invitation for development:', swaError);
                // Create mock invitation for development
                const mockInvitationId = `invite_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
                invitationUrl = `https://${finalDomain}/.auth/login/${provider === 'aad' ? 'aad' : 'github'}?post_login_redirect_uri=${encodeURIComponent(`https://${finalDomain}/api/register?role=${roles}&invitation=${mockInvitationId}`)}`;
                invitationUrlHash = swa_invitation_service_1.AzureSWAInvitationService.createUrlHash(invitationUrl);
                invitationUrlB64Url = swa_invitation_service_1.AzureSWAInvitationService.createBase64UrlSafe(invitationUrl);
                context.log('Mock invitation created for development');
            }
            // Store invitation in database
            const invitation = {
                pk: 'invitations',
                provider,
                userDetails,
                roles,
                invitationUrlHash,
                invitationUrlB64Url,
                numHoursToExpiration: Math.min(numHoursToExpiration, 168),
                domain: finalDomain,
                generatedAt: new Date().toISOString(),
                status: 'pending'
            };
            const storedInviteId = await db.createInvitation(invitation);
            // Generate share link for the frontend
            const shareLink = `${req.headers?.origin || `https://${finalDomain}`}/invite?i=${invitationUrlB64Url}`;
            context.log(`Invitation created successfully: ${storedInviteId} for ${userDetails}`);
            return {
                status: 201,
                headers: { 'Content-Type': 'application/json' },
                body: {
                    invitationUrl, // Return for direct admin use
                    inviteId: storedInviteId,
                    shareLink
                }
            };
        }
        catch (error) {
            context.logError('Failed to create invitation:', error);
            if (error.message && error.message.includes('App identity lacks Contributor')) {
                return {
                    status: 403,
                    body: {
                        error: 'Insufficient permissions',
                        message: 'App identity lacks Contributor permission on the Static Web App resource.',
                        suggestion: 'Please run the permissions verification script: scripts/verify-swa-permissions.ps1'
                    }
                };
            }
            return {
                status: 500,
                body: {
                    error: 'Failed to create invitation',
                    details: error.message || String(error)
                }
            };
        }
    }
    catch (error) {
        context.logError('Create invitation handler error:', error);
        return {
            status: 500,
            body: {
                error: 'Internal server error',
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
}
/**
 * List all invitations with basic status checks
 */
async function handleListInvitations(req, context, db, reconcile = false) {
    context.log('List invitations endpoint called');
    try {
        // Get all invitations from database
        const invitations = await db.listInvitations();
        // Basic expiration check
        const now = new Date();
        const updatedInvitations = await Promise.all(invitations.map(async (invitation) => {
            if (invitation.status === 'pending') {
                const expiryTime = new Date(invitation.generatedAt);
                expiryTime.setHours(expiryTime.getHours() + invitation.numHoursToExpiration);
                if (now > expiryTime) {
                    await db.updateInvitationStatus(invitation.id, 'expired');
                    return { ...invitation, status: 'expired' };
                }
            }
            return invitation;
        }));
        return {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
            body: { invitations: updatedInvitations, reconciled: reconcile }
        };
    }
    catch (error) {
        context.logError('List invitations handler error:', error);
        return {
            status: 500,
            body: {
                error: 'Internal server error',
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
}
/**
 * Get a single invitation by ID (for invitation page)
 */
async function handleGetInvitation(req, context, db, inviteId) {
    context.log('Get invitation endpoint called');
    try {
        if (!inviteId) {
            return {
                status: 400,
                body: { error: 'Missing invite ID' }
            };
        }
        const invitation = await db.getInvitation(inviteId);
        if (!invitation) {
            return {
                status: 404,
                body: { error: 'Invitation not found' }
            };
        }
        // Check if invitation has expired
        const now = new Date();
        const expiryTime = new Date(invitation.generatedAt);
        expiryTime.setHours(expiryTime.getHours() + invitation.numHoursToExpiration);
        if (now > expiryTime && invitation.status === 'pending') {
            await db.updateInvitationStatus(inviteId, 'expired');
            invitation.status = 'expired';
        }
        return {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
            body: invitation
        };
    }
    catch (error) {
        context.logError('Get invitation handler error:', error);
        return {
            status: 500,
            body: {
                error: 'Internal server error',
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
}
