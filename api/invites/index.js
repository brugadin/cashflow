"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const { requireAdministrator } = require('../shared/access');
require('../shared/appInsights');
const { getDatabase } = require("../shared/db");
const { handleCreateInvitation, handleListInvitations, handleGetInvitation } = require("../shared/handlers");
const httpTrigger = async (context, req)=>{
    const actorId = requireAdministrator(context, req);
    if (!actorId) return;
    const db = getDatabase();
    const action = req.params.action;
    try {
        let response;
        if (req.method === 'POST' && (!action || action === 'create')) {
            response = await handleCreateInvitation(req, context, db, actorId);
        } else if (req.method === 'GET' && action === 'reconcile') {
            response = await handleListInvitations(req, context, db, true);
        } else if (req.method === 'GET' && action) {
            response = await handleGetInvitation(req, context, db, action);
        } else if (req.method === 'GET') {
            response = await handleListInvitations(req, context, db, false);
        } else {
            response = {
                status: 405,
                body: {
                    error: 'Method not allowed'
                }
            };
        }
        context.res = {
            status: response.status,
            headers: {
                'Cache-Control': 'no-store'
            },
            body: response.body
        };
    } catch (error) {
        context.log.error("Invitation request failed");
        context.res = {
            status: 500,
            body: {
                error: "Internal server error"
            }
        };
    }
};
exports.default = httpTrigger;
