"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = default_1;
const db_1 = require("../shared/db");
// Protected endpoint – requires administrator role via Static Web Apps auth
async function default_1(context, req) {
    const key = req.params.key;
    context.log(`Config endpoint called: ${req.method} /api/config/${key}`);
    if (!key) {
        context.log.error('Missing key parameter');
        context.res = {
            status: 400,
            body: { error: "Missing key parameter" }
        };
        return;
    }
    try {
        const db = (0, db_1.getDatabase)();
        if (req.method === "GET") {
            const value = await db.getConfig(key);
            context.log(`Retrieved config for key '${key}': ${value !== null ? 'found' : 'null'}`);
            context.res = {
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
            context.res = {
                status: 200,
                body: { key, value, ok: true }
            };
        }
        else {
            context.res = {
                status: 405,
                body: { error: "Method not allowed" }
            };
        }
    }
    catch (error) {
        context.log.error("Config endpoint error:", error);
        context.res = {
            status: 500,
            body: { error: "Internal server error", details: error instanceof Error ? error.message : String(error) }
        };
    }
}
