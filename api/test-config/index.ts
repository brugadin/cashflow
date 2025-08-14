import { AzureFunction, Context, HttpRequest } from "@azure/functions";
import { getDatabase } from "../shared/db";

const httpTrigger: AzureFunction = async (context: Context, req: HttpRequest): Promise<void> => {
  try {
    const db = getDatabase();
    const plannerSettings = db.getConfig('planner_settings');
    
    context.res = {
      status: 200,
      body: { 
        message: "Config test endpoint", 
        plannerSettings,
        timestamp: new Date().toISOString(),
        hasData: !!plannerSettings
      }
    };
  } catch (error) {
    context.res = {
      status: 500,
      body: { 
        error: "Test failed", 
        details: error instanceof Error ? error.message : String(error)
      }
    };
  }
};

export default httpTrigger;
