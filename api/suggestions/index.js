"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const { requireAdministrator } = require('../shared/access');
require('../shared/appInsights');
const { getDatabase } = require("../shared/db");
exports.default = async function (context, req) {
    if (!requireAdministrator(context, req)) return;
    const action = req.params.action;
    const db = getDatabase();
    try {
        if (req.method === "POST" && !action) {
            const { kind, ...payload } = req.body || {};
            if (typeof kind !== 'string' || !kind.trim() || kind.length > 128) {
                context.res = {
                    status: 400,
                    body: {
                        error: "Missing kind field"
                    }
                };
                return;
            }
            const record = await db.insertSuggestion(kind, payload);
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
        } else if (req.method === "GET" && !action) {
            const limit = Math.max(1, Math.min(100, parseInt(req.query?.limit, 10) || 100));
            const suggestions = await db.listSuggestions(limit);
            context.res = {
                status: 200,
                headers: {
                    'Cache-Control': 'no-store'
                },
                body: suggestions
            };
        } else if (req.method === "PUT" && action === "apply") {
            context.res = {
                status: 200,
                headers: {
                    'Cache-Control': 'no-store'
                },
                body: {
                    ok: true,
                    applied: true
                }
            };
        } else {
            context.res = {
                status: 404,
                body: {
                    error: "Not found"
                }
            };
        }
    } catch (error) {
        context.log.error("Suggestions endpoint error:", error);
        context.res = {
            status: 500,
            body: {
                error: "Internal server error"
            }
        };
    }
}
