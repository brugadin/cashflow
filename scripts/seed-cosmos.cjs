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
exports.seedCosmosDB = main;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const cosmos_1 = require("@azure/cosmos");
// Configuration
const COSMOS_DB_ENDPOINT = process.env.COSMOS_DB_ENDPOINT || 'https://mailplandb.documents.azure.com:443/';
const COSMOS_DB_KEY = process.env.COSMOS_DB_KEY || 'KQeKupRDf2IkSSnfOWPiXAOfXBAVRloCAUdqO99QypMvqREE397qD0BUUgtRsBygpiyNygSI28DOACDbkHEsnQ==';
const COSMOS_DB_DATABASE = process.env.COSMOS_DB_DATABASE || 'cashflow';
const COSMOS_DB_CONTAINER = process.env.COSMOS_DB_CONTAINER || 'appdata';
const SEED_USER_ID = 'default_user';
async function main() {
    console.log('🌱 Seeding Cosmos DB with test-plan.json data...');
    try {
        // Read test-plan.json
        const testPlanPath = path.resolve(process.cwd(), 'test-plan.json');
        if (!fs.existsSync(testPlanPath)) {
            console.error('❌ test-plan.json not found in current directory');
            process.exit(1);
        }
        const testPlanRaw = fs.readFileSync(testPlanPath, 'utf-8');
        // Remove BOM if present
        const cleanContent = testPlanRaw.replace(/^\uFEFF/, '');
        const testPlan = JSON.parse(cleanContent);
        console.log(`📖 Loaded test plan version: ${testPlan.version}`);
        console.log(`📊 Data includes: ${testPlan.planned?.length || 0} planned items, ${testPlan.goals?.length || 0} goals`);
        // Initialize Cosmos client
        const client = new cosmos_1.CosmosClient({
            endpoint: COSMOS_DB_ENDPOINT,
            key: COSMOS_DB_KEY
        });
        // Create database and container if they don't exist
        console.log(`🔗 Connecting to ${COSMOS_DB_ENDPOINT}`);
        const { database } = await client.databases.createIfNotExists({
            id: COSMOS_DB_DATABASE
        });
        const { container } = await database.containers.createIfNotExists({
            id: COSMOS_DB_CONTAINER,
            partitionKey: { paths: ['/pk'] }
        });
        console.log(`✅ Database and container ready: ${COSMOS_DB_DATABASE}/${COSMOS_DB_CONTAINER}`);
        // Seed configuration data
        await seedConfig(container, testPlan.settings);
        // Seed user data
        await seedUserData(container, SEED_USER_ID, testPlan);
        console.log('🎉 Seeding completed successfully!');
    }
    catch (error) {
        console.error('💥 Seeding failed:', error);
        process.exit(1);
    }
}
async function seedConfig(container, settings) {
    console.log('🔧 Seeding configuration...');
    // Seed planner_settings
    const plannerSettings = {
        overdraftLimit: settings.overdraftLimit || -2000,
        guardrailFloor: settings.guardrailFloor || -1200,
        autoProtectFloor: settings.autoProtectFloor ?? true,
        stagger: settings.stagger ?? true,
        wantsDay: settings.wantsDay || 27,
        etfDay: settings.etfDay || 27,
        travelDay: settings.travelDay || 29,
        alloc: settings.alloc || { ai: 40, tech: 30, global: 30 },
        returns: settings.returns || {
            ai: { bear: -0.25, base: 0.12, bull: 0.25 },
            tech: { bear: -0.15, base: 0.08, bull: 0.18 },
            global: { bear: -0.1, base: 0.06, bull: 0.12 }
        }
    };
    await container.items.upsert({
        id: 'planner_settings',
        pk: 'config',
        ts: new Date().toISOString(),
        value: plannerSettings
    });
    // Seed planner_ui_defaults
    await container.items.upsert({
        id: 'planner_ui_defaults',
        pk: 'config',
        ts: new Date().toISOString(),
        value: {
            showCats: { ai: true, tech: true, global: true },
            showScens: { bear: false, base: true, bull: true },
            priorities: { reduceWants: true, smoothEOM: true, keepETF: true }
        }
    });
    console.log('✅ Configuration seeded');
}
async function seedUserData(container, userId, testPlan) {
    console.log(`👤 Seeding user data for ${userId}...`);
    const userPk = `user#${userId}`;
    const timestamp = new Date().toISOString();
    // Seed accounts
    await container.items.upsert({
        id: 'accounts',
        pk: userPk,
        ts: timestamp,
        userId,
        dataType: 'accounts',
        data: testPlan.accounts || {}
    });
    // Seed planned transactions
    await container.items.upsert({
        id: 'planned',
        pk: userPk,
        ts: timestamp,
        userId,
        dataType: 'planned',
        data: testPlan.planned || []
    });
    // Seed one-offs
    await container.items.upsert({
        id: 'oneoffs',
        pk: userPk,
        ts: timestamp,
        userId,
        dataType: 'oneoffs',
        data: testPlan.oneOffs || []
    });
    // Seed goals
    await container.items.upsert({
        id: 'goals',
        pk: userPk,
        ts: timestamp,
        userId,
        dataType: 'goals',
        data: testPlan.goals || []
    });
    // Seed default UI preferences
    await container.items.upsert({
        id: 'ui_preferences',
        pk: userPk,
        ts: timestamp,
        userId,
        dataType: 'ui_preferences',
        data: {
            showCats: { ai: true, tech: true, global: true },
            showScens: { bear: false, base: true, bull: true },
            priorities: { reduceWants: true, smoothEOM: true, keepETF: true }
        }
    });
    console.log('✅ User data seeded');
}
// Run the seeding
main();
