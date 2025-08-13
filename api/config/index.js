"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const functions_1 = require("@azure/functions");
const db_1 = require("../shared/db");
functions_1.app.http('config', {
    methods: ['GET', 'PUT'],
    route: 'config/{key}',
    authLevel: 'anonymous',
    handler: async (req, _ctx) => {
        const db = (0, db_1.getDb)();
        // SWA functions v4: pull last segment after /config/
        const segments = new URL(req.url).pathname.split('/');
        const key = segments[segments.length - 1];
        if (req.method === 'PUT') {
            const body = await req.json().catch(() => ({}));
            db.setConfig(key, body?.value);
            return { status: 200, jsonBody: { ok: true } };
        }
        const v = db.getConfig(key);
        return { status: 200, jsonBody: { key, value: v } };
    }
});
