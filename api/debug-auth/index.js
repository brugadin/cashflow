"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
function getUserInfo(req) {
    const result = {
        method: 'debug-auth',
        timestamp: new Date().toISOString(),
        headers: {}
    };
    // Check all authentication-related headers
    const authHeaders = [
        'x-ms-client-principal',
        'x-ms-client-principal-id',
        'x-ms-client-principal-name',
        'x-ms-client-principal-idp'
    ];
    for (const header of authHeaders) {
        if (req.headers[header]) {
            result.headers[header] = req.headers[header];
        }
    }
    // Try to decode the main client principal if available
    const clientPrincipalHeader = req.headers['x-ms-client-principal'];
    if (clientPrincipalHeader) {
        try {
            const encoded = Buffer.from(clientPrincipalHeader, 'base64');
            const decoded = encoded.toString('ascii');
            const clientPrincipal = JSON.parse(decoded);
            result.decodedPrincipal = clientPrincipal;
            result.extractedUserId = clientPrincipal.userId;
        }
        catch (error) {
            result.decodeError = error instanceof Error ? error.message : String(error);
        }
    }
    return result;
}
const httpTrigger = async (context, req) => {
    try {
        const userInfo = getUserInfo(req);
        context.res = {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
            body: userInfo
        };
    }
    catch (error) {
        console.error('Debug auth error:', error);
        context.res = {
            status: 500,
            body: { error: 'Internal server error', details: error instanceof Error ? error.message : String(error) }
        };
    }
};
exports.default = httpTrigger;
