"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const functions_1 = require("@azure/functions");
const llm_1 = require("../shared/llm");
functions_1.app.http('optimizer-simulate', {
    methods: ['POST'],
    route: 'optimizer/simulate',
    authLevel: 'anonymous',
    handler: async (req) => {
        const body = await req.json().catch(() => ({}));
        const { start, end, settings, plannedCount } = body;
        const durationDays = Math.max(1, Math.ceil((new Date(end).getTime() - new Date(start).getTime()) / 86400000));
        const interactions = Math.round(plannedCount * 1.5 + durationDays * 0.3);
        const riskHints = [];
        if ((settings?.guardrailFloor ?? -1200) < (settings?.overdraftLimit ?? -2000)) {
            riskHints.push('Guardrail below overdraft; raise guardrail to create buffer');
        }
        if (settings?.stagger === false) {
            riskHints.push('Stagger off; may cluster expenses post-salary');
        }
        return { status: 200, jsonBody: {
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
            } };
    }
});
functions_1.app.http('optimizer-suggest', {
    methods: ['POST'],
    route: 'optimizer/suggest',
    authLevel: 'anonymous',
    handler: async (req) => {
        const body = await req.json().catch(() => ({}));
        const { telemetry = [], settings = {} } = body;
        try {
            const suggestions = await (0, llm_1.suggestFeatures)({ telemetry, settings });
            return { status: 200, jsonBody: { suggestions } };
        }
        catch {
            return { status: 200, jsonBody: { suggestions: [{ type: 'info', title: 'Suggestion generator unavailable', detail: 'LLM offline; using defaults. Try again shortly.' }] } };
        }
    }
});
functions_1.app.http('optimizer-recurring', {
    methods: ['POST'],
    route: 'optimizer/recurring-adjustments',
    authLevel: 'anonymous',
    handler: async (req) => {
        const body = await req.json().catch(() => ({}));
        const { planned = [], settings = {}, priorities = {}, riskSummary = null } = body;
        try {
            const out = await (0, llm_1.suggestRecurringAdjustments)({ planned, settings, priorities, riskSummary });
            return { status: 200, jsonBody: out };
        }
        catch (e) {
            return { status: 500, jsonBody: { error: String(e?.message || e) } };
        }
    }
});
functions_1.app.http('optimizer-safety', {
    methods: ['POST'],
    route: 'optimizer/safety-plan',
    authLevel: 'anonymous',
    handler: async (req) => {
        const body = await req.json().catch(() => ({}));
        const { days = [], planned = [], settings = {}, priorities = {} } = body;
        try {
            const out = await (0, llm_1.suggestSafetyPlan)({ days, planned, settings, priorities });
            return { status: 200, jsonBody: out };
        }
        catch (e) {
            return { status: 500, jsonBody: { error: String(e?.message || e) } };
        }
    }
});
