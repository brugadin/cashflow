"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const httpTrigger = async function (context, req) {
    const key = context.bindingData.key;
    if (req.method === "GET") {
        // For now, return dummy config data since we don't have DB integration yet
        context.res = {
            status: 200,
            body: { key, value: null }
        };
    }
    else if (req.method === "PUT") {
        // For now, just acknowledge the request
        context.res = {
            status: 200,
            body: { ok: true }
        };
    }
    else {
        context.res = {
            status: 405,
            body: { error: "Method not allowed" }
        };
    }
};
exports.default = httpTrigger;
