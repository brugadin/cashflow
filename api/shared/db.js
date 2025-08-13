"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDb = getDb;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
class FileDatabase {
    constructor(file) {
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
        this.file = file;
        this.data = { telemetry: [], suggestions: [], config: {} };
        this.lastId = 0;
        this.load();
    }
    load() {
        try {
            if (fs_1.default.existsSync(this.file)) {
                const raw = JSON.parse(fs_1.default.readFileSync(this.file, 'utf-8'));
                this.data = raw || this.data;
                const maxId = Math.max(0, ...this.data.telemetry.map(r => r.id || 0), ...this.data.suggestions.map(r => r.id || 0));
                this.lastId = maxId;
            }
            else {
                fs_1.default.mkdirSync(path_1.default.dirname(this.file), { recursive: true });
                this.save();
            }
        }
        catch {
            this.save();
        }
    }
    save() { fs_1.default.writeFileSync(this.file, JSON.stringify(this.data, null, 2)); }
    nextId() { return ++this.lastId; }
    insertTelemetry(event, payload) {
        const row = { id: this.nextId(), ts: new Date().toISOString(), event, payload: JSON.stringify(payload ?? null) };
        this.data.telemetry.push(row);
        this.save();
    }
    listTelemetry(limit = 200) { return [...this.data.telemetry].sort((a, b) => b.id - a.id).slice(0, limit); }
    insertSuggestion(kind, payload) {
        const row = { id: this.nextId(), ts: new Date().toISOString(), kind, payload: JSON.stringify(payload ?? null) };
        this.data.suggestions.push(row);
        this.save();
    }
    listSuggestions(limit = 100) { return [...this.data.suggestions].sort((a, b) => b.id - a.id).slice(0, limit); }
    getConfig(key) { return (this.data.config[key] ?? null); }
    setConfig(key, value) { this.data.config[key] = value; this.save(); }
}
let _db = null;
function getDb() {
    if (!_db) {
        const file = path_1.default.resolve(process.cwd(), 'data.sqlite');
        _db = new FileDatabase(file);
    }
    return _db;
}
