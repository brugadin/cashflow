"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = default_1;
require("../shared/appInsights"); // Initialize Application Insights
const db_1 = require("../shared/db");
async function handleConfigRequestLocal(db, req, context) {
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
// Protected endpoint – requires administrator role via Static Web Apps auth
async function default_1(context, req) {
    const db = (0, db_1.getDatabase)();
    // Create API context adapter
    const apiContext = {
        log: (message) => context.log(message),
        logError: (message, error) => {
            context.log.error(message);
            if (error)
                context.log.error(error);
        }
    };
    // Create API request adapter
    const apiRequest = {
        method: req.method,
        params: req.params,
        body: req.body,
        headers: req.headers
    };
    try {
        const response = await handleConfigRequestLocal(db, apiRequest, apiContext);
        context.res = {
            status: response.status,
            headers: response.headers,
            body: response.body
        };
    }
    catch (error) {
        context.log.error("Config endpoint adapter error:", error);
        context.res = {
            status: 500,
            body: { error: "Internal server error", details: error instanceof Error ? error.message : String(error) }
        };
    }
}
