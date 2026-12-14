"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require('../shared/appInsights');
const { getDatabase } = require('../shared/db');
exports.default = async function (context) {
    let ok = false;
    try {
        await getDatabase().getConfig('planner_settings');
        ok = true;
    } catch  {
        context.log.error('Database health check failed');
    }
    context.res = {
        status: ok ? 200 : 500,
        headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store'
        },
        body: {
            ok
        }
    };
}
