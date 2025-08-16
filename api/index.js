"use strict";
// Main entry point for Azure Functions
// Import all function modules to register them with the runtime
Object.defineProperty(exports, "__esModule", { value: true });
require("./health");
require("./config");
require("./optimizer");
require("./suggestions");
require("./telemetry");
require("./invites");
