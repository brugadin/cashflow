"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleConfigRequest = handleConfigRequest;
async function handleConfigRequest(db, req, context) {
    const key = req.params.key;
    context.log(`Config endpoint called: ${req.method} /api/config/${key}`);
    if (!key) {
        context.logError('Missing key parameter');
        return {
            status: 400,
            body: { error: "Missing key parameter" }
        };
    }
    try {
        if (req.method === "GET") {
            const value = await db.getConfig(key);
            context.log(`Retrieved config for key '${key}': ${value !== null ? 'found' : 'null'}`);
            return {
                status: 200,
                headers: {
                    'Content-Type': 'application/json',
                    'Cache-Control': 'no-cache'
                },
                body: { key, value }
            };
        }
        else if (req.method === "PUT") {
            const { value } = req.body || {};
            await db.setConfig(key, value);
            context.log(`Updated config for key '${key}'`);
            return {
                status: 200,
                body: { key, value, ok: true }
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
        context.logError("Config endpoint error:", error);
        return {
            status: 500,
            body: {
                error: "Internal server error",
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
}
