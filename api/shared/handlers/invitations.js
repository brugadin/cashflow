"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleInvitationRequest = handleInvitationRequest;
// Only the administrator-checked Azure Function may issue or retrieve invitations.
async function handleInvitationRequest(_db, _req, _context) {
    return { status: 403, body: { error: 'Invitations require the deployed administrator interface' } };
}
