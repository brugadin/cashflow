"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const { requirePrincipal } = require('../shared/access');
require('../shared/appInsights');
const { getDatabase } = require("../shared/db");
function isIsoDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
exports.default = async function (context, req) {
    const userId = requirePrincipal(context, req);
    if (!userId) return;
    try {
        const db = getDatabase();
        const dataType = req.params.dataType;
        if (req.method === 'GET') {
            if (dataType) {
                const data = await db.getUserData(userId, dataType);
                context.log(`Retrieved ${dataType}: ${data !== null ? 'found' : 'null'}`);
                context.res = {
                    status: 200,
                    headers: {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'no-store'
                    },
                    body: {
                        dataType,
                        data
                    }
                };
            } else {
                const allData = await db.getAllUserData(userId);
                context.log(`Retrieved all data: ${Object.keys(allData).length} types`);
                context.res = {
                    status: 200,
                    headers: {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'no-store'
                    },
                    body: allData
                };
            }
        } else if (req.method === 'POST' || req.method === 'PUT') {
            if (!dataType) {
                context.res = {
                    status: 400,
                    body: {
                        error: 'dataType parameter is required for POST/PUT operations'
                    }
                };
                return;
            }
            const validDataTypes = [
                'accounts',
                'planned',
                'oneoffs',
                'goals',
                'ui_preferences',
                'budget_actuals',
                'date_range',
                'balances_start'
            ];
            if (!validDataTypes.includes(dataType)) {
                context.res = {
                    status: 400,
                    body: {
                        error: `Invalid dataType. Must be one of: ${validDataTypes.join(', ')}`
                    }
                };
                return;
            }
            const { data } = req.body || {};
            if (data === undefined) {
                context.res = {
                    status: 400,
                    body: {
                        error: 'data field is required in request body'
                    }
                };
                return;
            }
            if (dataType === 'balances_start' && !isIsoDate(data)) {
                context.res = {
                    status: 400,
                    body: {
                        error: 'balances_start must be a valid YYYY-MM-DD date'
                    }
                };
                return;
            }
            await db.setUserData(userId, dataType, data);
            context.log(`Saved ${dataType}`);
            context.res = {
                status: 200,
                body: {
                    success: true,
                    dataType,
                    message: 'Data saved successfully'
                }
            };
        } else {
            context.res = {
                status: 405,
                body: {
                    error: 'Method not allowed'
                }
            };
        }
    } catch (error) {
        context.log.error('UserData API error:', error);
        context.res = {
            status: 500,
            body: {
                error: 'Internal server error'
            }
        };
    }
}
