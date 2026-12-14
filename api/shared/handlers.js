"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const { createSWAInvitationService, AzureSWAInvitationService } = require('./swa-invitation-service');
const roles = 'member';
const badRequest = {
    status: 400,
    body: {
        error: 'Invalid invitation settings'
    }
};
function invitationOrigin() {
    const domain = process.env.SWA_PRIMARY_DOMAIN || 'cashflow.brugadin.com';
    const origin = new URL('https://' + domain);
    if (origin.hostname !== domain || origin.host !== domain) throw new Error('Invalid configured domain');
    return origin;
}
async function handleCreateInvitation(req, context, db, actorId) {
    const { provider, userDetails, numHoursToExpiration = 168, ...other } = req.body || {};
    if (![
        'aad',
        'github'
    ].includes(provider) || Object.keys(other).length || typeof userDetails !== 'string' || !userDetails.trim() || userDetails.length > 254 || /[\u0000-\u001f\u007f]/.test(userDetails) || !Number.isInteger(numHoursToExpiration) || numHoursToExpiration < 1 || numHoursToExpiration > 168) return badRequest;
    const origin = invitationOrigin();
    const invitationUrl = await createSWAInvitationService().createInvitation(provider, userDetails.trim(), roles, origin.hostname, numHoursToExpiration);
    const target = new URL(invitationUrl);
    if (target.origin !== origin.origin || target.username || target.password || target.hash || !(target.pathname === '/.auth/invitations/accept' && target.search || target.pathname === '/' && target.searchParams.get('invite') && !target.searchParams.toString().includes('&'))) {
        throw new Error('Unexpected invitation destination');
    }
    const inviteId = await db.createInvitation({
        pk: 'invitations',
        provider,
        userDetails: userDetails.trim(),
        roles,
        domain: origin.hostname,
        numHoursToExpiration,
        generatedAt: new Date().toISOString(),
        status: 'valid',
        invitationUrlHash: AzureSWAInvitationService.createUrlHash(invitationUrl)
    });
    const share = new URL('/invite.html', origin);
    share.hash = 'i=' + AzureSWAInvitationService.createBase64UrlSafe(invitationUrl);
    context.log('Invitation created', {
        actorId,
        inviteId,
        provider,
        roles
    });
    return {
        status: 201,
        body: {
            inviteId,
            shareLink: share.href
        }
    };
}
async function metadata(db, row) {
    const { id, provider, userDetails, roles, domain, generatedAt, numHoursToExpiration } = row;
    let status = row.status;
    if (status === 'valid' && Date.now() >= Date.parse(generatedAt) + numHoursToExpiration * 3600000) {
        await db.updateInvitationStatus(id, 'expired');
        status = 'expired';
    }
    return {
        id,
        provider,
        userDetails,
        roles,
        domain,
        generatedAt,
        numHoursToExpiration,
        status
    };
}
async function handleListInvitations(req, context, db, reconcile) {
    const rows = await db.listInvitations();
    const invitations = await Promise.all(rows.map((row)=>metadata(db, row)));
    return {
        status: 200,
        body: {
            invitations,
            reconciled: reconcile
        }
    };
}
async function handleGetInvitation(req, context, db, inviteId) {
    const row = await db.getInvitation(inviteId);
    if (!row) return {
        status: 404,
        body: {
            error: 'Invitation not found'
        }
    };
    return {
        status: 200,
        body: await metadata(db, row)
    };
}
exports.handleCreateInvitation = handleCreateInvitation;
exports.handleListInvitations = handleListInvitations;
exports.handleGetInvitation = handleGetInvitation;
