import { requirePrincipal } from '../shared/access'
import '../shared/appInsights' // Initialize Application Insights
import { getDatabase } from "../shared/db";
import type { UserDataChange } from '../shared/cosmos'

type DataType = UserDataChange['dataType']
const validDataTypes: DataType[] = ['accounts', 'planned', 'oneoffs', 'goals', 'ui_preferences', 'budget_actuals', 'date_range', 'balances_start']

function isRecord(value: unknown): value is Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const prototype = Object.getPrototypeOf(value)
    return prototype === null || Object.getPrototypeOf(prototype) === null
}

function isIsoDate(value: unknown): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validDataset(key: DataType, data: unknown): boolean {
    switch (key) {
        case 'balances_start': return isIsoDate(data)
        case 'date_range': return isRecord(data) && isIsoDate(data.start) && isIsoDate(data.end) && data.start <= data.end
        case 'accounts': return isRecord(data) && Object.values(data).every(Number.isFinite)
        case 'ui_preferences': return isRecord(data)
        default: return Array.isArray(data) && data.every(isRecord)
    }
}

function guardedChanges(key: DataType | 'batch', body: unknown): UserDataChange[] | null {
    if (!isRecord(body)) return null
    const before = key === 'batch' ? body.before : { [key]: body.before }
    const after = key === 'batch' ? body.after : { [key]: body.data }
    if (!isRecord(before) || !isRecord(after)) return null
    const keys = Object.keys(after) as DataType[]
    if (!keys.length || keys.length !== Object.keys(before).length) return null
    const changes: UserDataChange[] = []
    for (const dataType of keys) {
        if (!validDataTypes.includes(dataType) || !Object.prototype.hasOwnProperty.call(before, dataType)
            || before[dataType] === undefined || !validDataset(dataType, after[dataType])) return null
        changes.push({ dataType, before: before[dataType], data: after[dataType] })
    }
    return changes
}

export default async function (context: any, req: any): Promise<void> {
    const userId = requirePrincipal(context, req)
    if (!userId) return
    try {
        const dataType = req.params.dataType as DataType | 'batch' | undefined
        const guarded = dataType && Object.prototype.hasOwnProperty.call(req.body ?? {}, 'before')
        if (dataType === 'batch' || (dataType && guarded && req.method !== 'GET')) {
            const headers = { 'Cache-Control': 'no-store' }
            if (req.method !== 'PUT') {
                context.res = { status: 405, headers, body: { error: 'Use PUT for guarded writes' } }
                return
            }
            const changes = guardedChanges(dataType, req.body)
            if (!changes) {
                context.res = { status: 400, headers, body: { error: 'Invalid plan changes' } }
                return
            }
            const result = await getDatabase().compareAndSetUserData(userId, changes)
            if (result === 'conflict') {
                context.res = { status: 409, headers, body: { error: 'Plan changed. Reload before saving.' } }
            } else if (result === 'too-large') {
                context.res = { status: 413, headers, body: { error: 'Plan exceeds the transaction size limit' } }
            } else {
                context.res = { status: 200, headers, body: { success: true, dataType } }
            }
            return
        }
        if (req.method === 'GET' && dataType !== undefined && !validDataTypes.includes(dataType as DataType)) {
            context.res = { status: 400, headers: { 'Cache-Control': 'no-store' }, body: { error: 'Invalid dataType' } }
            return
        }
        const db = getDatabase()
        
        if (req.method === 'GET') {
            if (dataType) {
                // Get specific data type
                const data = await db.getUserData(userId, dataType);
                context.log(`Retrieved ${dataType}: ${data !== null ? 'found' : 'null'}`);
                
                context.res = {
                    status: 200,
                    headers: {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'no-store'
                    },
                    body: { dataType, data }
                };
            } else {
                // Get all user data
                const stored = await db.getAllUserData(userId);
                // Return only the public planner dataset names; ignore unexpected stored fields.
                const allData = Object.fromEntries(validDataTypes.filter(key => Object.prototype.hasOwnProperty.call(stored, key)).map(key => [key, stored[key]]));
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
                    body: { error: 'dataType parameter is required for POST/PUT operations' }
                };
                return;
            }
            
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
            context.log(`Saved ${dataType}`);
            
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
    } catch {
        // Storage errors may include document bodies or private identifiers.
        context.log.error('UserData operation failed');
        context.res = {
            status: 500,
            body: { 
                error: 'Internal server error'
            }
        };
    }
}
