"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const functions_1 = require("@azure/functions");
// Stub function (heavy headless simulation removed for Functions deployment stability)
functions_1.app.http('autopilot-run', {
    methods: ['POST'],
    route: 'autopilot/run',
    authLevel: 'anonymous',
    handler: async (_req) => {
        return { status: 501, jsonBody: { error: 'Autopilot simulation disabled in Functions deployment (stub).' } };
    }
});
