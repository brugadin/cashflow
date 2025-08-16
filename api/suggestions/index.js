"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = default_1;
require("../shared/appInsights"); // Initialize Application Insights
const db_1 = require("../shared/db");
async function default_1(context, req) {
    const action = req.params.action;
    const db = (0, db_1.getDatabase)();
    try {
        if (req.method === "POST" && !action) {
            // Record a suggestion
            const { kind, ...payload } = req.body || {};
            if (!kind) {
                context.res = {
                    status: 400,
                    body: { error: "Missing kind field" }
                };
                return;
            }
            const record = await db.insertSuggestion(kind, payload);
            context.res = {
                status: 200,
                body: { ok: true, id: record.id, ts: record.ts }
            };
        }
        else if (req.method === "GET" && !action) {
            // List suggestions
            const limit = parseInt(req.query.limit) || 100;
            const suggestions = await db.listSuggestions(limit);
            context.res = {
                status: 200,
                body: suggestions
            };
        }
        else if (req.method === "PUT" && action === "apply") {
            // Apply suggestion - for now just acknowledge
            context.res = {
                status: 200,
                body: { ok: true, applied: true }
            };
        }
        else {
            context.res = {
                status: 404,
                body: { error: "Not found" }
            };
        }
    }
    catch (error) {
        context.log.error("Suggestions endpoint error:", error);
        context.res = {
            status: 500,
            body: { error: "Internal server error", details: error instanceof Error ? error.message : String(error) }
        };
    }
}
