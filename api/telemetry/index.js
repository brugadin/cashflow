"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const functions_1 = require("@azure/functions");
const db_1 = require("../shared/db");
functions_1.app.http('telemetry', {
    methods: ['GET', 'POST'],
    route: 'telemetry',
    authLevel: 'anonymous', // SWA front-end handles auth/role; can tighten later
    handler: async (req, _ctx) => {
        const db = (0, db_1.getDb)();
        if (req.method === 'POST') {
            const body = await req.json().catch(() => ({}));
            db.insertTelemetry(body?.event || 'unknown', body);
            return { status: 200, jsonBody: { ok: true } };
        }
        const rows = db.listTelemetry(200);
        return { status: 200, jsonBody: rows };
    }
});
