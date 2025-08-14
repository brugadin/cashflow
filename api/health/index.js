"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = default_1;
// Temporary unauthenticated health check for deployment verification. Remove after confirming Functions API is live.
async function default_1(context, req) {
    context.res = {
        status: 200,
        body: { ok: true, ts: new Date().toISOString() }
    };
}
