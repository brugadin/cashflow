// Protected endpoint (authLevel:function) – requires administrator role via Static Web Apps auth
export default async function (context: any, req: any): Promise<void> {
  const key = req.params.key;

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
}
