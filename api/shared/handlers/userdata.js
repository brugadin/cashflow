"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleUserDataRequest = handleUserDataRequest;
function extractUserId(req) {
    // For Azure Functions, extract from x-ms-client-principal header
    const principalHeader = req.headers?.['x-ms-client-principal'];
    if (principalHeader) {
        try {
            const principal = JSON.parse(Buffer.from(principalHeader, 'base64').toString());
            return principal.userId || principal.userDetails || 'anonymous-user';
        }
        catch (error) {
            // Fallback if parsing fails
        }
    }
    // For local development, use a test user ID
    return 'local-dev-user';
}
async function handleUserDataRequest(db, req, context) {
    const dataType = req.params.dataType;
    const userId = extractUserId(req);
    context.log(`UserData endpoint called: ${req.method} /api/userdata/${dataType || 'all'} for user: ${userId}`);
    try {
        if (req.method === "GET") {
            if (!dataType) {
                // Get all user data
                const allData = await db.getAllUserData(userId);
                return {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                    body: allData
                };
            }
            else {
                // Get specific data type
                const data = await db.getUserData(userId, dataType);
                return {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                    body: data
                };
            }
        }
        else if (req.method === "PUT") {
            if (!dataType) {
                return {
                    status: 400,
                    body: { error: "Data type required for PUT requests" }
                };
            }
            // Accept either raw value or { data: value } shape for parity with Functions implementation
            const data = req.body && Object.prototype.hasOwnProperty.call(req.body, 'data') ? req.body.data : req.body;
            await db.setUserData(userId, dataType, data);
            context.log(`Updated user data for type '${dataType}' and user '${userId}'`);
            return {
                status: 200,
                body: { ok: true, dataType, userId }
            };
        }
        else {
            return {
                status: 405,
                body: { error: "Method not allowed" }
            };
        }
    }
    catch (error) {
        context.logError("UserData endpoint error:", error);
        return {
            status: 500,
            body: {
                error: "Internal server error",
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
}
