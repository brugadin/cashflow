"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.suggestFeatures = suggestFeatures;
exports.suggestRecurringAdjustments = suggestRecurringAdjustments;
exports.suggestSafetyPlan = suggestSafetyPlan;
// Extracted subset of server/lib/llm.ts needed for Functions (simplified)
const openai_1 = __importDefault(require("openai"));
function heuristicSuggestions({ telemetry, settings }) {
    const seenRisk = telemetry.some((t) => t.event === 'risk_status' && t.riskZone !== 'ok');
    const suggestions = [];
    if (seenRisk) {
        suggestions.push({
            type: 'feature',
            title: 'Auto-trim ETF transfers when approaching guardrail',
            detail: 'Scale ETF contributions based on trailing 7-day average personal balance.',
            configKey: 'planner_settings',
            configPatch: { autoTrimEtf: true, trimLookbackDays: 7 }
        });
    }
    if (!suggestions.length) {
        suggestions.push({ type: 'info', title: 'No issues detected', detail: 'Usage looks healthy.' });
    }
    return suggestions;
}
async function suggestFeatures(input) {
    const apiKey = process.env.OPENAI_API_KEY;
    const fallback = heuristicSuggestions(input);
    if (!apiKey)
        return fallback;
    const client = new openai_1.default({ apiKey });
    const system = 'You are an expert product engineer for a personal cashflow planner. Return JSON {"suggestions": [...]}.';
    const user = JSON.stringify({ telemetrySample: input.telemetry.slice(-100), settings: input.settings });
    try {
        const resp = await client.chat.completions.create({
            model: process.env.OPENAI_MODEL || 'gpt-4o',
            messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
            temperature: 0.2,
            response_format: { type: 'json_object' }
        });
        const text = resp.choices[0]?.message?.content || '';
        const parsed = JSON.parse(text);
        const arr = Array.isArray(parsed) ? parsed : parsed?.suggestions;
        const cleaned = (Array.isArray(arr) ? arr : fallback).slice(0, 5);
        return cleaned.length ? cleaned : fallback;
    }
    catch {
        return fallback;
    }
}
async function suggestRecurringAdjustments(input) {
    const apiKey = process.env.OPENAI_API_KEY;
    const fallback = {
        summary: 'Heuristic: trim Wants by 10% and delay invest transfers to late month.',
        proposals: (input.planned || []).slice(0, 30).map((p) => {
            if (/^Wants/i.test(p.label || ''))
                return { action: 'update', id: p.id, label: p.label, changes: { amount: Math.round(p.amount * 0.9) }, reason: 'Trim discretionary 10%' };
            return { action: 'skip', id: p.id, label: p.label };
        })
    };
    if (!apiKey)
        return fallback;
    return fallback;
}
async function suggestSafetyPlan(input) {
    const apiKey = process.env.OPENAI_API_KEY;
    const fallback = () => ({
        summary: 'Enable stagger and add small buffer transfer.',
        rationale: 'Heuristic safeguard without LLM.',
        actions: [{ kind: 'enable_stagger' }, { kind: 'buffer_transfer', amount: 200, from: 'shared', to: 'personal' }]
    });
    if (!apiKey)
        return fallback();
    return fallback();
}
