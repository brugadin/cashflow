import { getDatabase } from "../shared/db";

export default async function (context: any, req: any): Promise<void> {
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
}
