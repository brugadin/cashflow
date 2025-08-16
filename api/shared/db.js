"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Database = void 0;
exports.getDatabase = getDatabase;
const cosmos_1 = require("./cosmos");
class Database {
    constructor(file = 'data.json') {
        Object.defineProperty(this, "cosmosAdapter", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: null
        });
        // Always use Cosmos DB for data storage
        console.log('Using Cosmos DB for data storage');
        this.cosmosAdapter = (0, cosmos_1.getCosmosAdapter)();
        this.initializeCosmosDefaults();
    }
    async initializeCosmosDefaults() {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            // Initialize default config if it doesn't exist
            const plannerSettings = await this.cosmosAdapter.getConfig('planner_settings');
            if (!plannerSettings) {
                await this.cosmosAdapter.setConfig('planner_settings', {
                    overdraftLimit: -2000,
                    guardrailFloor: -1200,
                    autoProtectFloor: true
                });
                console.log('Initialized Cosmos DB with default planner_settings');
            }
            const plannerUIDefaults = await this.cosmosAdapter.getConfig('planner_ui_defaults');
            if (!plannerUIDefaults) {
                await this.cosmosAdapter.setConfig('planner_ui_defaults', {
                    showCats: { ai: true, tech: true, global: true },
                    showScens: { bear: false, base: true, bull: true },
                    priorities: { reduceWants: true, smoothEOM: true, keepETF: true }
                });
                console.log('Initialized Cosmos DB with default planner_ui_defaults');
            }
        }
        catch (error) {
            console.error('Failed to initialize Cosmos DB defaults:', error);
            throw error;
        }
    }
    // User data management methods
    async getUserData(userId, dataType) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            return await this.cosmosAdapter.getUserData(userId, dataType);
        }
        catch (error) {
            console.error('Cosmos DB getUserData error:', error);
            throw error;
        }
    }
    async setUserData(userId, dataType, data) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            await this.cosmosAdapter.setUserData(userId, dataType, data);
        }
        catch (error) {
            console.error('Cosmos DB setUserData error:', error);
            throw error;
        }
    }
    async getAllUserData(userId) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            return await this.cosmosAdapter.getAllUserData(userId);
        }
        catch (error) {
            console.error('Cosmos DB getAllUserData error:', error);
            throw error;
        }
    }
    async insertTelemetry(event, payload) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            const aggEvent = await this.cosmosAdapter.insertTelemetry(event, payload);
            return { id: aggEvent.seq, ts: aggEvent.ts, event: aggEvent.event, payload: aggEvent.payload };
        }
        catch (error) {
            console.error('Cosmos DB insertTelemetry error:', error);
            throw error;
        }
    }
    async listTelemetry(limit = 200) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            const events = await this.cosmosAdapter.listTelemetry(limit);
            return events.map(ev => ({ id: ev.seq, ts: ev.ts, event: ev.event, payload: ev.payload }));
        }
        catch (error) {
            console.error('Cosmos DB listTelemetry error:', error);
            throw error;
        }
    }
    async insertSuggestion(kind, payload) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            const cosmosItem = await this.cosmosAdapter.insertSuggestion(kind, payload);
            // Convert to Row format for compatibility
            return {
                id: parseInt(cosmosItem.id.split('-')[1]) || Date.now(),
                ts: cosmosItem.ts,
                kind,
                payload: cosmosItem.payload
            };
        }
        catch (error) {
            console.error('Cosmos DB insertSuggestion error:', error);
            throw error;
        }
    }
    async listSuggestions(limit = 100) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            const cosmosItems = await this.cosmosAdapter.listSuggestions(limit);
            // Convert to Row format for compatibility
            return cosmosItems.map((item, index) => ({
                id: parseInt(item.id.split('-')[1]) || (Date.now() - index),
                ts: item.ts,
                kind: item.kind,
                payload: item.payload
            }));
        }
        catch (error) {
            console.error('Cosmos DB listSuggestions error:', error);
            throw error;
        }
    }
    async getConfig(key) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            return await this.cosmosAdapter.getConfig(key);
        }
        catch (error) {
            console.error('Cosmos DB getConfig error:', error);
            throw error;
        }
    }
    async setConfig(key, value) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            await this.cosmosAdapter.setConfig(key, value);
        }
        catch (error) {
            console.error('Cosmos DB setConfig error:', error);
            throw error;
        }
    }
    // Role invitation methods
    async createInvitation(invitation) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            return await this.cosmosAdapter.createInvitation(invitation);
        }
        catch (error) {
            console.error('Cosmos DB createInvitation error:', error);
            throw error;
        }
    }
    async getInvitation(inviteId) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            const cosmosItem = await this.cosmosAdapter.getInvitation(inviteId);
            return cosmosItem;
        }
        catch (error) {
            console.error('Cosmos DB getInvitation error:', error);
            throw error;
        }
    }
    async listInvitations() {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            const cosmosItems = await this.cosmosAdapter.listInvitations();
            return cosmosItems;
        }
        catch (error) {
            console.error('Cosmos DB listInvitations error:', error);
            throw error;
        }
    }
    async updateInvitationStatus(inviteId, status, acceptedAt) {
        if (!this.cosmosAdapter) {
            throw new Error('Cosmos DB adapter not available');
        }
        try {
            await this.cosmosAdapter.updateInvitationStatus(inviteId, status, acceptedAt);
        }
        catch (error) {
            console.error('Cosmos DB updateInvitationStatus error:', error);
            throw error;
        }
    }
}
exports.Database = Database;
// Singleton instance
let dbInstance = null;
function getDatabase() {
    if (!dbInstance) {
        dbInstance = new Database();
    }
    return dbInstance;
}
