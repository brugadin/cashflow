"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LocalDatabase = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
class LocalDatabase {
    constructor(file = 'data.json') {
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
        this.data = {
            telemetry: [],
            suggestions: [],
            config: {},
            userData: [],
            invitations: []
        };
        this.lastId = 0;
        this.load();
        this.initializeDefaults();
    }
    load() {
        try {
            if (fs_1.default.existsSync(this.file)) {
                const raw = JSON.parse(fs_1.default.readFileSync(this.file, 'utf-8'));
                this.data = { ...this.data, ...raw };
                const maxId = Math.max(0, ...this.data.telemetry.map((r) => r.id || 0), ...this.data.suggestions.map((r) => r.id || 0));
                this.lastId = maxId;
            }
            else {
                fs_1.default.mkdirSync(path_1.default.dirname(this.file), { recursive: true });
                this.save();
            }
        }
        catch {
            // ignore parse errors; start fresh
            this.save();
        }
    }
    save() {
        fs_1.default.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
    }
    nextId() {
        return ++this.lastId;
    }
    initializeDefaults() {
        // Initialize default config if it doesn't exist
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
    // Role invitation methods
    async createInvitation(invitation) {
        const inviteId = `invite-${this.nextId()}`;
        const fullInvitation = {
            ...invitation,
            id: inviteId
        };
        this.data.invitations.push(fullInvitation);
        this.save();
        return inviteId;
    }
    async getInvitation(inviteId) {
        const invitation = this.data.invitations.find((inv) => inv.id === inviteId);
        return invitation || null;
    }
    async listInvitations() {
        return [...this.data.invitations].sort((a, b) => new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime());
    }
    async updateInvitationStatus(inviteId, status, acceptedAt) {
        const invitationIndex = this.data.invitations.findIndex((inv) => inv.id === inviteId);
        if (invitationIndex >= 0) {
            this.data.invitations[invitationIndex].status = status;
            if (acceptedAt && status === 'accepted') {
                this.data.invitations[invitationIndex].acceptedAt = acceptedAt;
            }
            this.save();
        }
    }
}
exports.LocalDatabase = LocalDatabase;
