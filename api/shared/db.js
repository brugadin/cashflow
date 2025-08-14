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
        // In Azure Functions, use the TEMP directory for file storage
        this.file = path.resolve(file);
        this.data = { telemetry: [], suggestions: [], config: {} };
        this.lastId = 0;
        this.load();
    }
    load() {
        try {
            if (fs.existsSync(this.file)) {
                const raw = JSON.parse(fs.readFileSync(this.file, 'utf-8'));
                this.data = raw || this.data;
                const maxId = Math.max(0, ...this.data.telemetry.map(r => r.id || 0), ...this.data.suggestions.map(r => r.id || 0));
                this.lastId = maxId;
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
        this.data = {
            telemetry: [],
            suggestions: [],
            config: {
                planner_settings: {
                    overdraftLimit: -2000,
                    guardrailFloor: -1200,
                    autoProtectFloor: true
                }
            }
        };
        this.lastId = 0;
    }
    save() {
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
    insertTelemetry(event, payload) {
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
    listTelemetry(limit = 200) {
        return [...this.data.telemetry].sort((a, b) => b.id - a.id).slice(0, limit);
    }
    insertSuggestion(kind, payload) {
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
    listSuggestions(limit = 100) {
        return [...this.data.suggestions].sort((a, b) => b.id - a.id).slice(0, limit);
    }
    getConfig(key) {
        return (this.data.config[key] ?? null);
    }
    setConfig(key, value) {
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
