"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("../shared/appInsights");
const db_1 = require("../shared/db");
const handlers_1 = require("../shared/handlers");
const httpTrigger = async (context, req) => {
    const db = (0, db_1.getDatabase)();
    const action = req.params.action;
    try {
        let response;
        if (req.method === 'POST' && (!action || action === 'create')) {
            // Create new invitation
            response = await (0, handlers_1.handleCreateInvitation)(req, context, db);
        }
        else if (req.method === 'GET' && action === 'reconcile') {
            // List with reconciliation
            response = await (0, handlers_1.handleListInvitations)(req, context, db, true);
        }
        else if (req.method === 'GET' && action) {
            // Get specific invitation
            response = await (0, handlers_1.handleGetInvitation)(req, context, db, action);
        }
        else if (req.method === 'GET') {
            // List all invitations
            response = await (0, handlers_1.handleListInvitations)(req, context, db, false);
        }
        else {
            response = {
                status: 405,
                body: { error: 'Method not allowed' }
            };
        }
        context.res = {
            status: response.status,
            headers: response.headers,
            body: response.body
        };
    }
    catch (error) {
        context.log.error("Invites endpoint error:", error);
        context.res = {
            status: 500,
            body: {
                error: "Internal server error",
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
};
exports.default = httpTrigger;
