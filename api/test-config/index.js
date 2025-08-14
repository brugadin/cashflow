"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const db_1 = require("../shared/db");
const httpTrigger = async (context, req) => {
    try {
        const db = (0, db_1.getDatabase)();
        const plannerSettings = db.getConfig('planner_settings');
        context.res = {
            status: 200,
            body: {
                message: "Config test endpoint",
                plannerSettings,
                timestamp: new Date().toISOString(),
                hasData: !!plannerSettings
            }
        };
    }
    catch (error) {
        context.res = {
            status: 500,
            body: {
                error: "Test failed",
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
};
exports.default = httpTrigger;
