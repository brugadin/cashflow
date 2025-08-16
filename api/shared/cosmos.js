"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CosmosAdapter = void 0;
exports.isCosmosEnabled = isCosmosEnabled;
exports.getCosmosContainer = getCosmosContainer;
exports.getCosmosAdapter = getCosmosAdapter;
const cosmos_1 = require("@azure/cosmos");
let cosmosClient = null;
let database = null;
let container = null;
function getCosmosConfig() {
    const endpoint = process.env.COSMOS_DB_ENDPOINT;
    const key = process.env.COSMOS_DB_KEY;
    const databaseName = process.env.COSMOS_DB_DATABASE || 'cashflow';
    const containerName = process.env.COSMOS_DB_CONTAINER || 'appdata';
    if (!endpoint || !key) {
        return null;
    }
    return { endpoint, key, databaseName, containerName };
}
function isCosmosEnabled() {
    return getCosmosConfig() !== null;
}
async function initializeCosmosClient() {
    if (database && container) {
        return { database, container };
    }
    const config = getCosmosConfig();
    if (!config) {
        return null;
    }
    try {
        if (!cosmosClient) {
            cosmosClient = new cosmos_1.CosmosClient({
                endpoint: config.endpoint,
                key: config.key
            });
        }
        // Create database if it doesn't exist
        const { database: db } = await cosmosClient.databases.createIfNotExists({
            id: config.databaseName
        });
        database = db;
        // Create container if it doesn't exist
        const { container: cont } = await database.containers.createIfNotExists({
            id: config.containerName,
            partitionKey: { paths: ['/pk'] }
        });
        container = cont;
        console.log(`Cosmos DB initialized: ${config.endpoint}/${config.databaseName}/${config.containerName}`);
        return { database, container };
    }
    catch (error) {
        console.error('Failed to initialize Cosmos DB:', error);
        return null;
    }
}
async function getCosmosContainer() {
    const result = await initializeCosmosClient();
    return result?.container || null;
}
// Cosmos DB operations
class CosmosAdapter {
    constructor() {
        Object.defineProperty(this, "container", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: null
        });
        this.initContainer();
    }
    async initContainer() {
        this.container = await getCosmosContainer();
    }
    async ensureContainer() {
        if (!this.container) {
            this.container = await getCosmosContainer();
            if (!this.container) {
                throw new Error('Cosmos DB not available');
            }
        }
        return this.container;
    }
    // Telemetry operations
    async insertTelemetry(event, payload) {
        const container = await this.ensureContainer();
        const maxAttempts = 5;
        let attempt = 0;
        const now = new Date().toISOString();
        const stringPayload = JSON.stringify(payload ?? null);
        while (attempt < maxAttempts) {
            attempt++;
            try {
                // Read existing aggregate (create if absent)
                let aggregate = null;
                let etag;
                try {
                    const { resource } = await container.item('telemetry', 'telemetry').read();
                    if (resource) {
                        aggregate = resource;
                        // @ts-ignore _etag is internal but present
                        etag = resource._etag;
                    }
                }
                catch (err) {
                    if (err.code !== 404)
                        throw err;
                }
                if (!aggregate) {
                    aggregate = {
                        id: 'telemetry',
                        pk: 'telemetry',
                        ts: now,
                        nextSeq: 1,
                        events: []
                    };
                }
                const seq = aggregate.nextSeq;
                aggregate.nextSeq = seq + 1;
                aggregate.ts = now;
                aggregate.events.push({ seq, ts: now, event, payload: stringPayload });
                // Trim to cap to avoid oversized document (approx payload control)
                const MAX_EVENTS = 5000;
                if (aggregate.events.length > MAX_EVENTS) {
                    aggregate.events = aggregate.events.slice(aggregate.events.length - MAX_EVENTS);
                }
                // Replace with optimistic concurrency
                const itemRef = container.item('telemetry', 'telemetry');
                const options = etag ? { accessCondition: { type: 'IfMatch', condition: etag } } : {};
                const { resource } = await (aggregate.events.length === 1 && seq === 1 && !etag
                    ? container.items.create(aggregate)
                    : itemRef.replace(aggregate, options));
                return { seq, ts: now, event, payload: stringPayload };
            }
            catch (err) {
                // 412 precondition failed -> retry
                if (err.code === 412 || err.code === 409) {
                    await new Promise(r => setTimeout(r, 25 * attempt));
                    continue;
                }
                console.error('insertTelemetry error attempt', attempt, err);
                if (attempt >= maxAttempts)
                    throw err;
            }
        }
        throw new Error('Failed to insert telemetry after retries');
    }
    async listTelemetry(limit = 200) {
        const container = await this.ensureContainer();
        try {
            const { resource } = await container.item('telemetry', 'telemetry').read();
            if (!resource)
                return [];
            const events = resource.events || [];
            return [...events]
                .sort((a, b) => b.seq - a.seq)
                .slice(0, limit);
        }
        catch (err) {
            if (err.code === 404)
                return [];
            throw err;
        }
    }
    // Suggestions operations
    async insertSuggestion(kind, payload) {
        const container = await this.ensureContainer();
        const item = {
            id: `suggestion-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            pk: 'suggestions',
            ts: new Date().toISOString(),
            kind,
            payload: JSON.stringify(payload ?? null)
        };
        const { resource } = await container.items.create(item);
        return resource;
    }
    async listSuggestions(limit = 100) {
        const container = await this.ensureContainer();
        const query = 'SELECT * FROM c WHERE c.pk = "suggestions" ORDER BY c.ts DESC';
        const { resources } = await container.items.query(query, {
            maxItemCount: limit
        }).fetchAll();
        return resources;
    }
    // Config operations
    async getConfig(key) {
        const container = await this.ensureContainer();
        try {
            const { resource } = await container.item(key, 'config').read();
            return resource?.value ?? null;
        }
        catch (error) {
            if (error.code === 404) {
                return null;
            }
            throw error;
        }
    }
    async setConfig(key, value) {
        const container = await this.ensureContainer();
        const item = {
            id: key,
            pk: 'config',
            ts: new Date().toISOString(),
            value
        };
        await container.items.upsert(item);
    }
    // User data operations
    async getUserData(userId, dataType) {
        const container = await this.ensureContainer();
        const pk = `user#${userId}`;
        try {
            const { resource } = await container.item(dataType, pk).read();
            return resource?.data ?? null;
        }
        catch (error) {
            if (error.code === 404) {
                return null;
            }
            throw error;
        }
    }
    async setUserData(userId, dataType, data) {
        const container = await this.ensureContainer();
        const pk = `user#${userId}`;
        const item = {
            id: dataType,
            pk,
            ts: new Date().toISOString(),
            userId,
            dataType,
            data: JSON.parse(JSON.stringify(data)) // Deep copy
        };
        await container.items.upsert(item);
    }
    async getAllUserData(userId) {
        const container = await this.ensureContainer();
        const pk = `user#${userId}`;
        const query = 'SELECT * FROM c WHERE c.pk = @pk';
        const querySpec = {
            query,
            parameters: [{ name: '@pk', value: pk }]
        };
        const { resources } = await container.items.query(querySpec).fetchAll();
        const result = {};
        for (const item of resources) {
            result[item.dataType] = item.data;
        }
        return result;
    }
    // Invitation operations  
    async createInvitation(invitation) {
        const container = await this.ensureContainer();
        const inviteId = `invite-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const item = {
            ...invitation,
            id: inviteId,
            pk: 'invitations',
            ts: new Date().toISOString()
        };
        await container.items.create(item);
        return inviteId;
    }
    async getInvitation(inviteId) {
        const container = await this.ensureContainer();
        try {
            const { resource } = await container.item(inviteId, 'invitations').read();
            return resource || null;
        }
        catch (error) {
            if (error.code === 404) {
                return null;
            }
            throw error;
        }
    }
    async listInvitations() {
        const container = await this.ensureContainer();
        const query = 'SELECT * FROM c WHERE c.pk = "invitations" ORDER BY c.generatedAt DESC';
        const { resources } = await container.items.query(query).fetchAll();
        return resources;
    }
    async updateInvitationStatus(inviteId, status, acceptedAt) {
        const container = await this.ensureContainer();
        try {
            const { resource } = await container.item(inviteId, 'invitations').read();
            if (resource) {
                resource.status = status;
                if (acceptedAt && status === 'accepted') {
                    resource.acceptedAt = acceptedAt;
                }
                resource.ts = new Date().toISOString();
                await container.item(inviteId, 'invitations').replace(resource);
            }
        }
        catch (error) {
            if (error.code === 404) {
                return; // Invitation not found, nothing to update
            }
            throw error;
        }
    }
}
exports.CosmosAdapter = CosmosAdapter;
// Singleton instance
let cosmosAdapter = null;
function getCosmosAdapter() {
    if (!cosmosAdapter) {
        cosmosAdapter = new CosmosAdapter();
    }
    return cosmosAdapter;
}
