"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.Database = void 0;
exports.getDatabase = getDatabase;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const cosmos_1 = require("./cosmos");
class Database {
    constructor(file = 'data.sqlite') {
        Object.defineProperty(this, "file", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "data", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "lastId", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "lastUserDataId", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "cosmosAdapter", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: null
        });
        Object.defineProperty(this, "useCosmosDB", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: false
        });
        // Check if Cosmos DB is enabled
        this.useCosmosDB = (0, cosmos_1.isCosmosEnabled)();
        if (this.useCosmosDB) {
            console.log('Using Cosmos DB for data storage');
            this.cosmosAdapter = (0, cosmos_1.getCosmosAdapter)();
            // Still need file path for fallback scenarios
            this.file = file;
            this.data = { telemetry: [], suggestions: [], config: {}, userData: [] };
            this.lastId = 0;
            this.lastUserDataId = 0;
            this.initializeCosmosDefaults();
        }
        else {
            console.log('Using local file storage for data');
            // In Azure Functions, use a path that will persist across cold starts
            // Azure Functions can write to the temporary directory, but we need to handle the environment
            const isAzureFunction = process.env.FUNCTIONS_WORKER_RUNTIME !== undefined;
            if (isAzureFunction) {
                // Azure Functions: Use the home directory or temp directory
                const homeDir = process.env.HOME || process.env.TEMP || '/tmp';
                this.file = path.resolve(homeDir, file);
            }
            else {
                // Local development: Use the current working directory
                this.file = path.resolve(file);
            }
            console.log(`Database file path: ${this.file}`);
            this.data = { telemetry: [], suggestions: [], config: {}, userData: [] };
            this.lastId = 0;
            this.lastUserDataId = 0;
            this.load();
        }
    }
    async initializeCosmosDefaults() {
        if (!this.cosmosAdapter)
            return;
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
        }
    }
    load() {
        try {
            if (fs.existsSync(this.file)) {
                const raw = JSON.parse(fs.readFileSync(this.file, 'utf-8'));
                this.data = {
                    telemetry: raw.telemetry || [],
                    suggestions: raw.suggestions || [],
                    config: raw.config || {},
                    userData: raw.userData || []
                };
                const maxId = Math.max(0, ...this.data.telemetry.map(r => r.id || 0), ...this.data.suggestions.map(r => r.id || 0));
                this.lastId = maxId;
                const maxUserDataId = Math.max(0, ...this.data.userData.map(r => parseInt(r.id) || 0));
                this.lastUserDataId = maxUserDataId;
            }
            else {
                // Initialize with default configuration for first-time setup
                this.initializeDefaults();
                fs.mkdirSync(path.dirname(this.file), { recursive: true });
                this.save();
            }
        }
        catch (error) {
            console.error('Database load error:', error);
            // Start fresh on parse errors and initialize defaults
            this.initializeDefaults();
            this.save();
        }
    }
    initializeDefaults() {
        console.log('Initializing database with default values...');
        this.data = {
            telemetry: [],
            suggestions: [],
            config: {
                planner_settings: {
                    overdraftLimit: -2000,
                    guardrailFloor: -1200,
                    autoProtectFloor: true
                },
                planner_ui_defaults: {
                    showCats: { ai: true, tech: true, global: true },
                    showScens: { bear: false, base: true, bull: true },
                    priorities: { reduceWants: true, smoothEOM: true, keepETF: true }
                }
            },
            userData: []
        };
        this.lastId = 0;
        this.lastUserDataId = 0;
        console.log('Database initialized with config:', this.data.config);
    }
    save() {
        if (this.useCosmosDB) {
            // No need to save to file when using Cosmos DB
            return;
        }
        try {
            fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
        }
        catch (error) {
            console.error('Database save error:', error);
        }
    }
    nextId() {
        return ++this.lastId;
    }
    nextUserDataId() {
        return ++this.lastUserDataId;
    }
    // User data management methods
    async getUserData(userId, dataType) {
        if (this.useCosmosDB && this.cosmosAdapter) {
            try {
                return await this.cosmosAdapter.getUserData(userId, dataType);
            }
            catch (error) {
                console.error('Cosmos DB getUserData error:', error);
                return null;
            }
        }
        const entry = this.data.userData
            .filter(u => u.userId === userId && u.dataType === dataType)
            .sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())[0];
        return entry ? entry.data : null;
    }
    async setUserData(userId, dataType, data) {
        if (this.useCosmosDB && this.cosmosAdapter) {
            try {
                await this.cosmosAdapter.setUserData(userId, dataType, data);
                return;
            }
            catch (error) {
                console.error('Cosmos DB setUserData error:', error);
                // Fall through to file storage as backup
            }
        }
        // Remove existing entries for this user/dataType combination
        this.data.userData = this.data.userData.filter(u => !(u.userId === userId && u.dataType === dataType));
        // Add new entry
        const entry = {
            id: this.nextUserDataId().toString(),
            ts: new Date().toISOString(),
            userId,
            dataType,
            data: JSON.parse(JSON.stringify(data)) // Deep copy
        };
        this.data.userData.push(entry);
        this.save();
    }
    async getAllUserData(userId) {
        if (this.useCosmosDB && this.cosmosAdapter) {
            try {
                return await this.cosmosAdapter.getAllUserData(userId);
            }
            catch (error) {
                console.error('Cosmos DB getAllUserData error:', error);
                // Fall through to file storage as backup
            }
        }
        const result = {};
        const dataTypes = ['accounts', 'planned', 'oneoffs', 'goals', 'ui_preferences'];
        for (const dataType of dataTypes) {
            const data = await this.getUserData(userId, dataType);
            if (data !== null) {
                result[dataType] = data;
            }
        }
        return result;
    }
    async insertTelemetry(event, payload) {
        if (this.useCosmosDB && this.cosmosAdapter) {
            try {
                const cosmosItem = await this.cosmosAdapter.insertTelemetry(event, payload);
                // Convert to Row format for compatibility
                return {
                    id: parseInt(cosmosItem.id.split('-')[1]) || Date.now(),
                    ts: cosmosItem.ts,
                    event,
                    payload: cosmosItem.payload
                };
            }
            catch (error) {
                console.error('Cosmos DB insertTelemetry error:', error);
                // Fall through to file storage as backup
            }
        }
        const row = {
            id: this.nextId(),
            ts: new Date().toISOString(),
            event,
            payload: JSON.stringify(payload ?? null)
        };
        this.data.telemetry.push(row);
        this.save();
        return row;
    }
    async listTelemetry(limit = 200) {
        if (this.useCosmosDB && this.cosmosAdapter) {
            try {
                const cosmosItems = await this.cosmosAdapter.listTelemetry(limit);
                // Convert to Row format for compatibility
                return cosmosItems.map((item, index) => ({
                    id: parseInt(item.id.split('-')[1]) || (Date.now() - index),
                    ts: item.ts,
                    event: item.event,
                    payload: item.payload
                }));
            }
            catch (error) {
                console.error('Cosmos DB listTelemetry error:', error);
                // Fall through to file storage as backup
            }
        }
        return [...this.data.telemetry].sort((a, b) => b.id - a.id).slice(0, limit);
    }
    async insertSuggestion(kind, payload) {
        if (this.useCosmosDB && this.cosmosAdapter) {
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
                // Fall through to file storage as backup
            }
        }
        const row = {
            id: this.nextId(),
            ts: new Date().toISOString(),
            kind,
            payload: JSON.stringify(payload ?? null)
        };
        this.data.suggestions.push(row);
        this.save();
        return row;
    }
    async listSuggestions(limit = 100) {
        if (this.useCosmosDB && this.cosmosAdapter) {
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
                // Fall through to file storage as backup
            }
        }
        return [...this.data.suggestions].sort((a, b) => b.id - a.id).slice(0, limit);
    }
    async getConfig(key) {
        if (this.useCosmosDB && this.cosmosAdapter) {
            try {
                return await this.cosmosAdapter.getConfig(key);
            }
            catch (error) {
                console.error('Cosmos DB getConfig error:', error);
                // Fall through to file storage as backup
            }
        }
        return (this.data.config[key] ?? null);
    }
    async setConfig(key, value) {
        if (this.useCosmosDB && this.cosmosAdapter) {
            try {
                await this.cosmosAdapter.setConfig(key, value);
                return;
            }
            catch (error) {
                console.error('Cosmos DB setConfig error:', error);
                // Fall through to file storage as backup
            }
        }
        this.data.config[key] = value;
        this.save();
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
