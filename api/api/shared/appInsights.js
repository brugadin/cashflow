"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initializeAppInsights = initializeAppInsights;
exports.isAppInsightsInitialized = isAppInsightsInitialized;
const monitor_opentelemetry_1 = require("@azure/monitor-opentelemetry");
// Application Insights connection string - prefer environment variable
const connectionString = process.env.APPLICATIONINSIGHTS_CONNECTION_STRING ||
    'InstrumentationKey=171bea5e-ad68-47a3-b5d0-17e5aafe0c97;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/;LiveEndpoint=https://westeurope.livediagnostics.monitor.azure.com/;ApplicationId=cb21185d-e466-48b1-adc3-a345500c7edb';
let isInitialized = false;
/**
 * Initialize Application Insights for Azure Functions backend
 * Uses OpenTelemetry-based Azure Monitor for modern telemetry collection
 * Only initializes in production to avoid development noise
 *
 * Service name (cloud role name) is configured via OTEL_SERVICE_NAME environment variable
 * This ensures consistent naming across all backend functions in Application Insights
 */
function initializeAppInsights() {
    // Skip initialization in development or if already initialized
    if (process.env.NODE_ENV === 'development' || isInitialized) {
        if (process.env.NODE_ENV === 'development') {
            console.log('Application Insights disabled in development mode');
        }
        return isInitialized;
    }
    try {
        // Initialize Azure Monitor with OpenTelemetry
        const options = {
            azureMonitorExporterOptions: {
                connectionString
            },
            samplingRatio: 1.0, // Sample 100% of telemetry
            instrumentationOptions: {
                azureSdk: { enabled: true }, // Track Azure SDK calls
                mongoDb: { enabled: false },
                mySql: { enabled: false },
                postgreSql: { enabled: false },
                redis: { enabled: false },
                http: { enabled: true }
            }
        };
        (0, monitor_opentelemetry_1.useAzureMonitor)(options);
        isInitialized = true;
        console.log('Application Insights initialized for Azure Functions backend');
        return true;
    }
    catch (error) {
        console.error('Failed to initialize Application Insights:', error);
        return false;
    }
}
/**
 * Get initialization status
 */
function isAppInsightsInitialized() {
    return isInitialized;
}
// Auto-initialize if not in development
if (process.env.NODE_ENV !== 'development') {
    initializeAppInsights();
}
