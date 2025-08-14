import { AzureFunction, Context, HttpRequest } from "@azure/functions";
import { getDatabase } from "../shared/db";

// Protected endpoint (temporarily anonymous for testing) – requires administrator role via Static Web Apps auth
const httpTrigger: AzureFunction = async (context: Context, req: HttpRequest): Promise<void> => {
  const key = req.params.key;

  if (!key) {
    context.res = {
      status: 400,
      body: { error: "Missing key parameter" }
    };
    return;
  }

  const db = getDatabase();

  try {
    if (req.method === "GET") {
      const value = db.getConfig(key);
      context.res = {
        status: 200,
        body: { key, value }
      };
    } else if (req.method === "PUT") {
      const { value } = req.body || {};
      db.setConfig(key, value);
      context.res = {
        status: 200,
        body: { key, value, ok: true }
      };
    } else {
      context.res = {
        status: 405,
        body: { error: "Method not allowed" }
      };
    }
  } catch (error) {
    context.log.error("Config endpoint error:", error);
    context.res = {
      status: 500,
      body: { error: "Internal server error", details: error instanceof Error ? error.message : String(error) }
    };
  }
};

export default httpTrigger;
