import { AzureFunction, Context, HttpRequest } from "@azure/functions";

const httpTrigger: AzureFunction = async function (context: Context, req: HttpRequest): Promise<void> {
  const key = context.bindingData.key;

  if (req.method === "GET") {
    // For now, return dummy config data since we don't have DB integration yet
    context.res = {
      status: 200,
      body: { key, value: null }
    };
  } else if (req.method === "PUT") {
    // For now, just acknowledge the request
    context.res = {
      status: 200,
      body: { ok: true }
    };
  } else {
    context.res = {
      status: 405,
      body: { error: "Method not allowed" }
    };
  }
};

export default httpTrigger;
