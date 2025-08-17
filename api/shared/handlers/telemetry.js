"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleTelemetryRequest = handleTelemetryRequest;
async function handleTelemetryRequest(db, req, context) {
    context.log(`Telemetry endpoint called: ${req.method}`);
    try {
        if (req.method === "GET") {
            const limit = req.params.limit ? parseInt(req.params.limit, 10) : 200;
            const telemetry = await db.listTelemetry(limit);
            return {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
                body: telemetry
            };
        }
        else if (req.method === "POST") {
            const { event, ...payload } = req.body || {};
            if (!event) {
                return {
                    status: 400,
                    body: { error: "Missing 'event' field" }
                };
            }
            const row = await db.insertTelemetry(event, payload);
            context.log(`Telemetry event recorded: ${event}`);
            return {
                status: 201,
                body: { ok: true, id: row.id, event }
            };
        }
        else {
            return {
                status: 405,
                body: { error: "Method not allowed" }
            };
        }
    }
    catch (error) {
        context.logError("Telemetry endpoint error:", error);
        return {
            status: 500,
            body: {
                error: "Internal server error",
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
}
