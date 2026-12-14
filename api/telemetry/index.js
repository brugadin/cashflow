"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const { requireAdministrator } = require('../shared/access');
require('../shared/appInsights');
const { getDatabase } = require("../shared/db");
exports.default = async function (context, req) {
    if (!requireAdministrator(context, req)) return;
    const db = getDatabase();
    try {
        if (req.method === "POST") {
            const { event, ...payload } = req.body || {};
            if (typeof event !== 'string' || !event.trim() || event.length > 128) {
                context.res = {
                    status: 400,
                    body: {
                        error: "Missing event field"
                    }
                };
                return;
            }
            const record = await db.insertTelemetry(event, payload);
            context.res = {
                status: 200,
                headers: {
                    'Cache-Control': 'no-store'
                },
                body: {
                    ok: true,
                    id: record.id,
                    ts: record.ts
                }
            };
        } else if (req.method === "GET") {
            const limit = Math.max(1, Math.min(200, parseInt(req.query?.limit, 10) || 200));
            const telemetry = await db.listTelemetry(limit);
            context.res = {
                status: 200,
                headers: {
                    'Cache-Control': 'no-store'
                },
                body: telemetry
            };
        } else {
            context.res = {
                status: 405,
                body: {
                    error: "Method not allowed"
                }
            };
        }
    } catch (error) {
        context.log.error("Telemetry endpoint error:", error);
        context.res = {
            status: 500,
            body: {
                error: "Internal server error"
            }
        };
    }
}
