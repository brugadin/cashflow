"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const db_1 = require("../shared/db");
function getUserId(req) {
    // In Azure Static Web Apps with authentication enabled, user info is passed
    // via the x-ms-client-principal header as a Base64-encoded JSON object
    const clientPrincipalHeader = req.headers['x-ms-client-principal'];
    if (clientPrincipalHeader) {
        try {
            // Decode the Base64 encoded JSON
            const encoded = Buffer.from(clientPrincipalHeader, 'base64');
            const decoded = encoded.toString('ascii');
            const clientPrincipal = JSON.parse(decoded);
            // Use the unique userId from Azure Static Web Apps
            return clientPrincipal.userId;
        }
        catch (error) {
            console.warn('Failed to parse x-ms-client-principal header:', error);
        }
    }
    // Fallback to other headers that might be available (for compatibility)
    const principalId = req.headers['x-ms-client-principal-id'];
    if (principalId) {
        return principalId;
    }
    const principalName = req.headers['x-ms-client-principal-name'];
    if (principalName) {
        return principalName;
    }
    // Default fallback for local development and testing
    // This ensures the app works without authentication in development
    return 'default_user';
}
const httpTrigger = async (context, req) => {
    const db = (0, db_1.getDatabase)();
    // Get the real user ID from Azure AD authentication
    const userId = getUserId(req);
    const dataType = req.params.dataType;
    try {
        if (req.method === 'GET') {
            if (dataType) {
                // Get specific data type
                const data = db.getUserData(userId, dataType);
                context.res = {
                    status: 200,
                    body: { dataType, data }
                };
            }
            else {
                // Get all user data
                const allData = db.getAllUserData(userId);
                context.res = {
                    status: 200,
                    body: allData
                };
            }
        }
        else if (req.method === 'POST' || req.method === 'PUT') {
            if (!dataType) {
                context.res = {
                    status: 400,
                    body: { error: 'dataType parameter is required for POST/PUT operations' }
                };
                return;
            }
            const validDataTypes = ['accounts', 'planned', 'oneoffs', 'goals', 'ui_preferences'];
            if (!validDataTypes.includes(dataType)) {
                context.res = {
                    status: 400,
                    body: { error: `Invalid dataType. Must be one of: ${validDataTypes.join(', ')}` }
                };
                return;
            }
            const { data } = req.body || {};
            if (data === undefined) {
                context.res = {
                    status: 400,
                    body: { error: 'data field is required in request body' }
                };
                return;
            }
            db.setUserData(userId, dataType, data);
            context.res = {
                status: 200,
                body: { success: true, dataType, message: 'Data saved successfully' }
            };
        }
        else {
            context.res = {
                status: 405,
                body: { error: 'Method not allowed' }
            };
        }
    }
    catch (error) {
        console.error('UserData API error:', error);
        context.res = {
            status: 500,
            body: { error: 'Internal server error' }
        };
    }
};
exports.default = httpTrigger;
