import { AzureFunction, Context, HttpRequest } from "@azure/functions";

const httpTrigger: AzureFunction = async function (context: Context, req: HttpRequest): Promise<void> {
  const action = context.bindingData.action;

  if (req.method === "POST" && !action) {
    // Record a suggestion
    context.res = {
      status: 200,
      body: { ok: true }
    };
  } else if (req.method === "GET" && !action) {
    // List suggestions
    context.res = {
      status: 200,
      body: []
    };
  } else if (req.method === "PUT" && action === "apply") {
    // Apply suggestion
    context.res = {
      status: 200,
      body: { ok: true }
    };
  } else {
    context.res = {
      status: 404,
      body: { error: "Not found" }
    };
  }
};

export default httpTrigger;
