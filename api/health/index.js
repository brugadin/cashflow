"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const functions_1 = require("@azure/functions");
// Temporary unauthenticated health check for deployment verification. Remove after confirming Functions API is live.
functions_1.app.http('health', {
    methods: ['GET'],
    route: 'health',
    authLevel: 'anonymous',
    handler: async (_req) => {
        return { status: 200, jsonBody: { ok: true, ts: new Date().toISOString() } };
    }
});
