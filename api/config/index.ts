import '../shared/appInsights' // Initialize Application Insights
import { getDatabase } from "../shared/db";

// Copy the handler logic locally to avoid import issues
interface ApiContext {
  log: (message: string) => void;
  logError: (message: string, error?: any) => void;
}

interface ApiRequest {
  method: string;
  params: Record<string, string>;
  body?: any;
  headers?: Record<string, string>;
}

interface ApiResponse {
  status: number;
  headers?: Record<string, string>;
  body: any;
}

async function handleConfigRequestLocal(
  db: any,
  req: ApiRequest,
  context: ApiContext
): Promise<ApiResponse> {
  const key = req.params.key;

  context.log(`Config endpoint called: ${req.method} /api/config/${key}`);

  if (!key) {
    context.logError('Missing key parameter');
    return {
      status: 400,
      body: { error: "Missing key parameter" }
    };
  }

  try {
    if (req.method === "GET") {
      const value = await db.getConfig(key);
      context.log(`Retrieved config for key '${key}': ${value !== null ? 'found' : 'null'}`);
      
      return {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache'
        },
        body: { key, value }
      };
    } else if (req.method === "PUT") {
      const { value } = req.body || {};
      await db.setConfig(key, value);
      context.log(`Updated config for key '${key}'`);
      
      return {
        status: 200,
        body: { key, value, ok: true }
      };
    } else {
      return {
        status: 405,
        body: { error: "Method not allowed" }
      };
    }
  } catch (error) {
    context.logError("Config endpoint error:", error);
    return {
      status: 500,
      body: { 
        error: "Internal server error", 
        details: error instanceof Error ? error.message : String(error) 
      }
    };
  }
}

// Protected endpoint – requires administrator role via Static Web Apps auth
export default async function (context: any, req: any): Promise<void> {
  const db = getDatabase();
  
  // Create API context adapter
  const apiContext: ApiContext = {
    log: (message: string) => context.log(message),
    logError: (message: string, error?: any) => {
      context.log.error(message);
      if (error) context.log.error(error);
    }
  };

  // Create API request adapter
  const apiRequest: ApiRequest = {
    method: req.method,
    params: req.params,
    body: req.body,
    headers: req.headers
  };

  try {
    const response = await handleConfigRequestLocal(db, apiRequest, apiContext);
    context.res = {
      status: response.status,
      headers: response.headers,
      body: response.body
    };
  } catch (error) {
    context.log.error("Config endpoint adapter error:", error);
    context.res = {
      status: 500,
      body: { error: "Internal server error", details: error instanceof Error ? error.message : String(error) }
    };
  }
}
