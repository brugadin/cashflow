"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const db_1 = require("../shared/db");
const httpTrigger = async (context, req) => {
    const db = (0, db_1.getDatabase)();
    try {
        if (req.method === "POST") {
            const { event, ...payload } = req.body || {};
            if (!event) {
                context.res = {
                    status: 400,
                    body: { error: "Missing event field" }
                };
                return;
            }
            const record = db.insertTelemetry(event, payload);
            context.res = {
                status: 200,
                body: { ok: true, id: record.id, ts: record.ts }
            };
        }
        else if (req.method === "GET") {
            const limit = parseInt(req.query.limit) || 200;
            const telemetry = db.listTelemetry(limit);
            context.res = {
                status: 200,
                body: telemetry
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
        context.log.error("Telemetry endpoint error:", error);
        context.res = {
            status: 500,
            body: { error: "Internal server error", details: error instanceof Error ? error.message : String(error) }
        };
    }
};
exports.default = httpTrigger;
