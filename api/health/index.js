"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require('../shared/appInsights');
const { getDatabase } = require('../shared/db');
exports.default = async function (context, req) {
    const started = Date.now();
    let dbStatus = {
        attempted: true
    };
    try {
        const probeStart = Date.now();
        await getDatabase().getConfig('planner_settings');
        dbStatus.healthy = true;
        dbStatus.latencyMs = Date.now() - probeStart;
    } catch  {
        dbStatus.healthy = false;
        context.log.error('Database health check failed');
    }
    const ok = dbStatus.healthy === true;
    context.res = {
        status: ok ? 200 : 500,
        headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store'
        },
        body: {
            ok,
            ts: new Date().toISOString(),
            latencyMs: Date.now() - started,
            environment: process.env.NODE_ENV || 'production',
            version: process.env.GITHUB_SHA?.slice(0, 7) || undefined,
            db: dbStatus
        }
    };
}
