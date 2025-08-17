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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleUserDataRequest = exports.handleTelemetryRequest = exports.handleSuggestionsRequest = exports.handleOptimizerRequest = exports.handleInvitationRequest = exports.handleHealthRequest = exports.handleConfigRequest = exports.handleChatRequest = void 0;
__exportStar(require("./types"), exports);
__exportStar(require("./database"), exports);
// Export all handlers
var chat_simple_1 = require("./handlers/chat-simple");
Object.defineProperty(exports, "handleChatRequest", { enumerable: true, get: function () { return chat_simple_1.handleChatRequest; } });
var config_1 = require("./handlers/config");
Object.defineProperty(exports, "handleConfigRequest", { enumerable: true, get: function () { return config_1.handleConfigRequest; } });
var health_1 = require("./handlers/health");
Object.defineProperty(exports, "handleHealthRequest", { enumerable: true, get: function () { return health_1.handleHealthRequest; } });
var invitations_1 = require("./handlers/invitations");
Object.defineProperty(exports, "handleInvitationRequest", { enumerable: true, get: function () { return invitations_1.handleInvitationRequest; } });
var optimizer_1 = require("./handlers/optimizer");
Object.defineProperty(exports, "handleOptimizerRequest", { enumerable: true, get: function () { return optimizer_1.handleOptimizerRequest; } });
var suggestions_1 = require("./handlers/suggestions");
Object.defineProperty(exports, "handleSuggestionsRequest", { enumerable: true, get: function () { return suggestions_1.handleSuggestionsRequest; } });
var telemetry_1 = require("./handlers/telemetry");
Object.defineProperty(exports, "handleTelemetryRequest", { enumerable: true, get: function () { return telemetry_1.handleTelemetryRequest; } });
var userdata_1 = require("./handlers/userdata");
Object.defineProperty(exports, "handleUserDataRequest", { enumerable: true, get: function () { return userdata_1.handleUserDataRequest; } });
