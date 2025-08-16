"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("../../shared/appInsights");
const db_1 = require("../../shared/db");
const handlers_1 = require("../../shared/handlers");
function getUserEmail(req) {
    const clientPrincipalHeader = req.headers['x-ms-client-principal'];
    if (clientPrincipalHeader) {
        try {
            const encoded = Buffer.from(clientPrincipalHeader, 'base64');
            const decoded = encoded.toString('ascii');
            const clientPrincipal = JSON.parse(decoded);
            return clientPrincipal.userDetails;
        }
        catch (error) {
            console.warn('Failed to parse x-ms-client-principal header for email:', error);
        }
    }
    const principalName = req.headers['x-ms-client-principal-name'];
    if (principalName && principalName !== 'anonymous') {
        return principalName;
    }
    return null;
}
const httpTrigger = async (context, req) => {
    context.log('Accept pending invitations endpoint called');
    try {
        if (req.method !== 'POST') {
            context.res = {
                status: 405,
                body: { error: 'Method not allowed' }
            };
            return;
        }
        const db = (0, db_1.getDatabase)();
        const userEmail = getUserEmail(req);
        if (!userEmail) {
            context.res = {
                status: 400,
                body: {
                    error: 'User email not found',
                    message: 'Cannot determine user email from authentication headers'
                }
            };
            return;
        }
        const result = await (0, handlers_1.handleAcceptPendingInvitations)(userEmail, context, db);
        context.res = {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
            body: {
                userEmail,
                acceptedCount: result.acceptedCount,
                message: result.acceptedCount > 0
                    ? `Successfully accepted ${result.acceptedCount} pending invitation(s)`
                    : 'No pending invitations found for this user'
            }
        };
    }
    catch (error) {
        context.log.error("Accept invitations endpoint error:", error);
        context.res = {
            status: 500,
            body: {
                error: "Internal server error",
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
};
exports.default = httpTrigger;
