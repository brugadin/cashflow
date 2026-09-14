import '../shared/appInsights' // Initialize Application Insights
import { getDatabase } from "../shared/db";

interface ClientPrincipal {
    identityProvider: string;
    userId: string;
    userDetails: string;
    userRoles: string[];
}

function getUserId(req: any): string {
    // In Azure Static Web Apps with authentication enabled, user info is passed
    // via the x-ms-client-principal header as a Base64-encoded JSON object
    const clientPrincipalHeader = req.headers['x-ms-client-principal'] as string;
    
    if (clientPrincipalHeader) {
        try {
            // Decode the Base64 encoded JSON
            const encoded = Buffer.from(clientPrincipalHeader, 'base64');
            const decoded = encoded.toString('ascii');
            const clientPrincipal: ClientPrincipal = JSON.parse(decoded);
            
            // Use the unique userId from Azure Static Web Apps
            return clientPrincipal.userId;
        } catch (error) {
            console.warn('Failed to parse x-ms-client-principal header:', error);
        }
    }
    
    // Fallback to other headers that might be available (for compatibility)
    const principalId = req.headers['x-ms-client-principal-id'] as string;
    if (principalId && principalId !== 'anonymous') {
        return principalId;
    }
    
    const principalName = req.headers['x-ms-client-principal-name'] as string;
    if (principalName && principalName !== 'anonymous') {
        return principalName;
    }
    
    // Default fallback for local development and testing
    // This ensures the app works without authentication in development
    return 'default_user';
}

function isIsoDate(value: unknown): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export default async function (context: any, req: any): Promise<void> {
    try {
        const db = getDatabase();
        
        // Get the real user ID from Azure AD authentication
        const userId = getUserId(req);
        context.log(`UserData request for user: ${userId}`);
        
    const dataType = req.params.dataType as 'accounts' | 'planned' | 'oneoffs' | 'goals' | 'ui_preferences' | 'budget_actuals' | 'date_range' | 'balances_start' | undefined;
        
        if (req.method === 'GET') {
            if (dataType) {
                // Get specific data type
                const data = await db.getUserData(userId, dataType);
                context.log(`Retrieved ${dataType} for user ${userId}: ${data !== null ? 'found' : 'null'}`);
                
                context.res = {
                    status: 200,
                    headers: {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'no-cache'
                    },
                    body: { dataType, data }
                };
            } else {
                // Get all user data
                const allData = await db.getAllUserData(userId);
                context.log(`Retrieved all data for user ${userId}: ${Object.keys(allData).length} types`);
                
                context.res = {
                    status: 200,
                    headers: {
                        'Content-Type': 'application/json', 
                        'Cache-Control': 'no-cache'
                    },
                    body: allData
                };
            }
        } else if (req.method === 'POST' || req.method === 'PUT') {
            if (!dataType) {
                context.res = {
                    status: 400,
                    body: { error: 'dataType parameter is required for POST/PUT operations' }
                };
                return;
            }
            
            const validDataTypes = ['accounts', 'planned', 'oneoffs', 'goals', 'ui_preferences', 'budget_actuals', 'date_range', 'balances_start'];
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

            if (dataType === 'balances_start' && !isIsoDate(data)) {
                context.res = {
                    status: 400,
                    body: { error: 'balances_start must be a valid YYYY-MM-DD date' }
                };
                return;
            }
            
            await db.setUserData(userId, dataType, data);
            context.log(`Saved ${dataType} for user ${userId}`);
            
            context.res = {
                status: 200,
                body: { success: true, dataType, message: 'Data saved successfully' }
            };
        } else {
            context.res = {
                status: 405,
                body: { error: 'Method not allowed' }
            };
        }
    } catch (error) {
        context.log.error('UserData API error:', error);
        context.res = {
            status: 500,
            body: { 
                error: 'Internal server error',
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
}
