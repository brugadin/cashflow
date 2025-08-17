"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleSuggestionsRequest = handleSuggestionsRequest;
async function handleSuggestionsRequest(db, req, context) {
    context.log(`Suggestions endpoint called: ${req.method}`);
    try {
        if (req.method === "GET") {
            const limit = req.params.limit ? parseInt(req.params.limit, 10) : 100;
            const suggestions = await db.listSuggestions(limit);
            return {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
                body: suggestions
            };
        }
        else if (req.method === "POST") {
            const { kind, ...payload } = req.body || {};
            if (!kind) {
                return {
                    status: 400,
                    body: { error: "Missing 'kind' field" }
                };
            }
            const row = await db.insertSuggestion(kind, payload);
            context.log(`Suggestion recorded: ${kind}`);
            return {
                status: 201,
                body: { ok: true, id: row.id, kind }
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
        context.logError("Suggestions endpoint error:", error);
        return {
            status: 500,
            body: {
                error: "Internal server error",
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
}
