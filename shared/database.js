import fs from 'fs';
import path from 'path';
export class LocalDatabase {
    file;
    data;
    lastId;
    constructor(file = 'data.json') {
        this.file = file;
        this.data = {
            telemetry: [],
            suggestions: [],
            config: {},
            userData: []
        };
        this.lastId = 0;
        this.load();
        this.initializeDefaults();
    }
    load() {
        try {
            if (fs.existsSync(this.file)) {
                const raw = JSON.parse(fs.readFileSync(this.file, 'utf-8'));
                this.data = { ...this.data, ...raw };
                const maxId = Math.max(0, ...this.data.telemetry.map((r) => r.id || 0), ...this.data.suggestions.map((r) => r.id || 0));
                this.lastId = maxId;
            }
            else {
                fs.mkdirSync(path.dirname(this.file), { recursive: true });
                this.save();
            }
        }
        catch {
            this.save();
        }
    }
    save() {
        fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
    }
    nextId() {
        return ++this.lastId;
    }
    initializeDefaults() {
        if (!this.data.config.planner_settings) {
            this.data.config.planner_settings = {
                overdraftLimit: -2000,
                guardrailFloor: -1200,
                autoProtectFloor: true
            };
        }
        if (!this.data.config.planner_ui_defaults) {
            this.data.config.planner_ui_defaults = {
                showCats: { ai: true, tech: true, global: true },
                showScens: { bear: false, base: true, bull: true },
                priorities: { reduceWants: true, smoothEOM: true, keepETF: true }
            };
        }
        this.save();
    }
    async getUserData(userId, dataType) {
        const userData = this.data.userData.find((item) => item.userId === userId && item.dataType === dataType);
        return userData?.data || null;
    }
    async setUserData(userId, dataType, data) {
        const existingIndex = this.data.userData.findIndex((item) => item.userId === userId && item.dataType === dataType);
        const userData = {
            id: `${userId}-${dataType}`,
            ts: new Date().toISOString(),
            userId,
            dataType,
            data
        };
        if (existingIndex >= 0) {
            this.data.userData[existingIndex] = userData;
        }
        else {
            this.data.userData.push(userData);
        }
        this.save();
    }
    async getAllUserData(userId) {
        const userItems = this.data.userData.filter((item) => item.userId === userId);
        const result = {};
        for (const item of userItems) {
            result[item.dataType] = item.data;
        }
        return result;
    }
    async insertTelemetry(event, payload) {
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
        return [...this.data.telemetry]
            .sort((a, b) => b.id - a.id)
            .slice(0, limit);
    }
    async insertSuggestion(kind, payload) {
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
        return [...this.data.suggestions]
            .sort((a, b) => b.id - a.id)
            .slice(0, limit);
    }
    async getConfig(key) {
        return (this.data.config[key] ?? null);
    }
    async setConfig(key, value) {
        this.data.config[key] = value;
        this.save();
    }
}
