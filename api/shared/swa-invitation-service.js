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
exports.AzureSWAInvitationService = void 0;
exports.createSWAInvitationService = createSWAInvitationService;
const identity_1 = require("@azure/identity");
const arm_appservice_1 = require("@azure/arm-appservice");
const crypto = __importStar(require("crypto"));
class AzureSWAInvitationService {
    constructor(subscriptionId, resourceGroupName, staticWebAppName) {
        Object.defineProperty(this, "client", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "subscriptionId", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "resourceGroupName", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        Object.defineProperty(this, "staticWebAppName", {
            enumerable: true,
            configurable: true,
            writable: true,
            value: void 0
        });
        this.subscriptionId = subscriptionId;
        this.resourceGroupName = resourceGroupName;
        this.staticWebAppName = staticWebAppName;
        // Use ClientSecretCredential with AAD app registration credentials
        // These are available in app settings as AAD_CLIENT_ID and AAD_CLIENT_SECRET
        const tenantId = process.env.AZURE_TENANT_ID || 'dac595c6-a830-403d-a2a6-94702142e300'; // fallback to known tenant
        const clientId = process.env.AAD_CLIENT_ID || 'd2bac91c-d50a-495d-9895-cf4a04b03088'; // fallback to known client ID
        const clientSecret = process.env.AAD_CLIENT_SECRET || 'yOQ8Q~Q~CeJ64E14dPSt-YkJFeontWcd.LbItagr'; // fallback to known secret
        if (!clientId || !clientSecret) {
            throw new Error('Missing AAD_CLIENT_ID or AAD_CLIENT_SECRET environment variables');
        }
        const credential = new identity_1.ClientSecretCredential(tenantId, clientId, clientSecret);
        this.client = new arm_appservice_1.WebSiteManagementClient(credential, subscriptionId);
    }
    async createInvitation(provider, userDetails, roles, domain, hoursToExpiration = 168 // 7 days default
    ) {
        try {
            // Map provider names to Azure SWA format
            // Note: Azure SWA expects 'aad' for Entra ID, not 'AzureActiveDirectory'
            const providerMap = {
                'aad': 'aad',
                'github': 'github'
            };
            const authProvider = providerMap[provider] || 'aad';
            // Create user invitation using Azure ARM API
            const invitation = await this.client.staticSites.createUserRolesInvitationLink(this.resourceGroupName, this.staticWebAppName, {
                domain: domain,
                provider: authProvider,
                userDetails: userDetails,
                roles: roles,
                numHoursToExpiration: hoursToExpiration
            });
            if (!invitation.invitationUrl) {
                throw new Error('Failed to create invitation: No URL returned');
            }
            return invitation.invitationUrl;
        }
        catch (error) {
            // Handle specific Azure errors
            if (error?.code === 'AuthorizationFailed' || error?.statusCode === 403) {
                throw new Error('App identity lacks Contributor permission on the Static Web App resource. Please run the permissions verification script.');
            }
            // Re-throw with more context
            throw new Error(`Failed to create Azure SWA invitation: ${error.message}`);
        }
    }
    async listUsers() {
        try {
            // Get list of users with roles for reconciliation
            const users = this.client.staticSites.listStaticSiteUsers(this.resourceGroupName, this.staticWebAppName, 'all' // Get users from all authentication providers
            );
            // Convert async iterator to array
            const userList = [];
            for await (const user of users) {
                userList.push(user);
            }
            return userList;
        }
        catch (error) {
            throw new Error(`Failed to list Azure SWA users: ${error.message}`);
        }
    }
    // Utility function to create SHA-256 hash
    static createUrlHash(url) {
        return crypto.createHash('sha256').update(url).digest('hex');
    }
    // Utility function to create base64url encoding
    static createBase64UrlSafe(url) {
        return Buffer.from(url)
            .toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=/g, '');
    }
}
exports.AzureSWAInvitationService = AzureSWAInvitationService;
// Factory function for creating service with environment variables
function createSWAInvitationService() {
    const subscriptionId = process.env.AZURE_SUBSCRIPTION_ID;
    const resourceGroupName = process.env.AZURE_RESOURCE_GROUP;
    const staticWebAppName = process.env.AZURE_SWA_NAME;
    if (!subscriptionId || !resourceGroupName || !staticWebAppName) {
        throw new Error('Missing required environment variables: AZURE_SUBSCRIPTION_ID, AZURE_RESOURCE_GROUP, AZURE_SWA_NAME');
    }
    return new AzureSWAInvitationService(subscriptionId, resourceGroupName, staticWebAppName);
}
