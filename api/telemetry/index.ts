import { AzureFunction, Context, HttpRequest } from "@azure/functions";

const httpTrigger: AzureFunction = async function (context: Context, req: HttpRequest): Promise<void> {
  if (req.method === "POST") {
    // Record telemetry event
    context.res = {
      status: 200,
      body: { ok: true }
    };
  } else if (req.method === "GET") {
    // Return telemetry data (placeholder)
    context.res = {
      status: 200,
      body: []
    };
  } else {
    context.res = {
      status: 405,
      body: { error: "Method not allowed" }
    };
  }
};

export default httpTrigger;
