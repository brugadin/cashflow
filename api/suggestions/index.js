"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const functions_1 = require("@azure/functions");
const db_1 = require("../shared/db");
functions_1.app.http('suggestions', {
    methods: ['GET', 'POST', 'PUT'],
    route: 'suggestions{*rest}',
    authLevel: 'anonymous',
    handler: async (req, _ctx) => {
        const db = (0, db_1.getDb)();
        const url = new URL(req.url);
        const path = url.pathname;
        if (req.method === 'POST' && /\/suggestions$/.test(path)) {
            const body = await req.json().catch(() => ({}));
            db.insertSuggestion(body?.kind || 'tweak', body);
            return { status: 200, jsonBody: { ok: true } };
        }
        if (req.method === 'PUT' && /\/suggestions\/apply$/.test(path)) {
            const body = await req.json().catch(() => ({}));
            const { key, value } = body || { key: undefined, value: undefined };
            if (!key)
                return { status: 400, jsonBody: { error: 'key required' } };
            db.setConfig(key, value);
            return { status: 200, jsonBody: { ok: true } };
        }
        // default: list
        const rows = db.listSuggestions(100);
        return { status: 200, jsonBody: rows };
    }
});
