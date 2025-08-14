function extractUserId(req) {
    const principalHeader = req.headers?.['x-ms-client-principal'];
    if (principalHeader) {
        try {
            const principal = JSON.parse(Buffer.from(principalHeader, 'base64').toString());
            return principal.userId || principal.userDetails || 'anonymous-user';
        }
        catch (error) {
        }
    }
    return 'local-dev-user';
}
export async function handleUserDataRequest(db, req, context) {
    const dataType = req.params.dataType;
    const userId = extractUserId(req);
    context.log(`UserData endpoint called: ${req.method} /api/userdata/${dataType || 'all'} for user: ${userId}`);
    try {
        if (req.method === "GET") {
            if (!dataType) {
                const allData = await db.getAllUserData(userId);
                return {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                    body: allData
                };
            }
            else {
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
            const data = req.body;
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
