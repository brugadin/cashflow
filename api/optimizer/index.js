"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = default_1;
require("../shared/appInsights"); // Initialize Application Insights
async function default_1(context, req) {
    const action = req.params.action;
    if (req.method !== "POST") {
        context.res = {
            status: 405,
            body: { error: "Method not allowed" }
        };
        return;
    }
    try {
        if (action === "simulate") {
            const body = req.body;
            const { start, end, settings, plannedCount } = body || {};
            const durationDays = Math.max(1, Math.ceil((new Date(end).getTime() - new Date(start).getTime()) / 86400000));
            const interactions = Math.round(plannedCount * 1.5 + durationDays * 0.3);
            const riskHints = [];
            if ((settings?.guardrailFloor ?? -1200) < (settings?.overdraftLimit ?? -2000)) {
                riskHints.push('Guardrail below overdraft; raise guardrail to create buffer');
            }
            if (settings?.stagger === false) {
                riskHints.push('Stagger off; may cluster expenses post-salary');
            }
            const result = {
                durationDays,
                estimatedInteractions: interactions,
                potentialPainPoints: [
                    settings?.stagger ? null : 'Consider enabling stagger to reduce end-of-month clustering',
                    (settings?.alloc?.ai ?? 0) + (settings?.alloc?.tech ?? 0) + (settings?.alloc?.global ?? 0) !== 100 ? 'Allocation not summing to 100%' : null,
                ].filter(Boolean),
                uxTweaks: [
                    'Add quick Safety advisor actions when risk detected (enable stagger, raise guardrail, add buffer transfer)',
                    'Keep invest overlay toggles near chart header and profits tooltip option visible',
                    'Surface weekly snapshots and allow CSV export for deeper analysis'
                ],
                budgetSafety: riskHints,
            };
            context.res = {
                status: 200,
                body: result
            };
        }
        else if (action === "suggest") {
            // Placeholder for LLM suggestions
            context.res = {
                status: 200,
                body: {
                    suggestions: [
                        { type: 'info', title: 'Suggestion generator unavailable', detail: 'LLM offline; using defaults. Try again shortly.' }
                    ]
                }
            };
        }
        else if (action === "recurring-adjustments") {
            // Placeholder for recurring adjustments
            context.res = {
                status: 200,
                body: { proposals: [], summary: "Feature not yet implemented" }
            };
        }
        else if (action === "safety-plan") {
            // Placeholder for safety plan
            context.res = {
                status: 200,
                body: { summary: "Feature not yet implemented", rationale: "", actions: [] }
            };
        }
        else {
            context.res = {
                status: 404,
                body: { error: "Action not found" }
            };
        }
    }
    catch (error) {
        context.res = {
            status: 500,
            body: { error: String(error) }
        };
    }
}
