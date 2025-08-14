import { AzureFunction, Context, HttpRequest } from "@azure/functions";
import { isCosmosEnabled, getCosmosAdapter } from "../shared/cosmos";

const httpTrigger: AzureFunction = async (context: Context, req: HttpRequest): Promise<void> => {
    try {
        const cosmosEnabled = isCosmosEnabled();
        const envVars = {
            COSMOS_DB_ENDPOINT: process.env.COSMOS_DB_ENDPOINT || 'not set',
            COSMOS_DB_KEY: process.env.COSMOS_DB_KEY ? '***configured***' : 'not set',
            COSMOS_DB_DATABASE: process.env.COSMOS_DB_DATABASE || 'not set',
            COSMOS_DB_CONTAINER: process.env.COSMOS_DB_CONTAINER || 'not set'
        };

        let cosmosStatus = 'not tested';
        let cosmosError: string | null = null;
        
        if (cosmosEnabled) {
            try {
                const adapter = getCosmosAdapter();
                // Try a simple operation to test connectivity
                await adapter.getConfig('test');
                cosmosStatus = 'connected successfully';
            } catch (error) {
                cosmosStatus = 'connection failed';
                cosmosError = error instanceof Error ? error.message : String(error);
            }
        }

        context.res = {
            status: 200,
            headers: {
                'Content-Type': 'application/json'
            },
            body: {
                cosmosEnabled,
                envVars,
                cosmosStatus,
                cosmosError,
                timestamp: new Date().toISOString()
            }
        };
    } catch (error) {
        context.log.error("Test Cosmos endpoint error:", error);
        context.res = {
            status: 500,
            body: { 
                error: "Internal server error", 
                details: error instanceof Error ? error.message : String(error) 
            }
        };
    }
};

export default httpTrigger;
