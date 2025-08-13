// Extracted subset of server/lib/llm.ts needed for Functions (simplified)
import OpenAI from 'openai'

export { suggestFeatures, suggestRecurringAdjustments, suggestSafetyPlan }

type Suggestion = { type: 'feature' | 'ux' | 'info'; title: string; detail: string; configKey?: string; configPatch?: Record<string, any> }

function heuristicSuggestions({ telemetry, settings }: { telemetry: any[]; settings: any }): Suggestion[] {
  const seenRisk = telemetry.some((t: any) => t.event === 'risk_status' && t.riskZone !== 'ok')
  const suggestions: Suggestion[] = []
  if (seenRisk) {
    suggestions.push({
      type: 'feature',
      title: 'Auto-trim ETF transfers when approaching guardrail',
      detail: 'Scale ETF contributions based on trailing 7-day average personal balance.',
      configKey: 'planner_settings',
      configPatch: { autoTrimEtf: true, trimLookbackDays: 7 }
    })
  }
  if (!suggestions.length) {
    suggestions.push({ type: 'info', title: 'No issues detected', detail: 'Usage looks healthy.' })
  }
  return suggestions
}

async function suggestFeatures(input: { telemetry: any[]; settings: Record<string, any> }): Promise<Suggestion[]> {
  const apiKey = process.env.OPENAI_API_KEY
  const fallback = heuristicSuggestions(input)
  if (!apiKey) return fallback
  const client = new OpenAI({ apiKey })
  const system = 'You are an expert product engineer for a personal cashflow planner. Return JSON {"suggestions": [...]}.'
  const user = JSON.stringify({ telemetrySample: input.telemetry.slice(-100), settings: input.settings })
  try {
    const resp = await client.chat.completions.create({
      model: process.env.OPENAI_MODEL || 'gpt-4o',
      messages: [ { role:'system', content: system }, { role:'user', content: user } ],
      temperature: 0.2,
      response_format: { type: 'json_object' as any }
    })
    const text = resp.choices[0]?.message?.content || ''
    const parsed = JSON.parse(text)
    const arr = Array.isArray(parsed) ? parsed : parsed?.suggestions
    const cleaned = (Array.isArray(arr) ? arr : fallback).slice(0,5)
    return cleaned.length ? cleaned : fallback
  }catch{ return fallback }
}

// Simplified recurring adjustments/safety plan (LLM optional)

type RecurringAdjustment = {
  action: 'update' | 'remove' | 'add' | 'skip'
  id?: string
  label?: string
  changes?: { amount?: number; recurrence?: { kind?: string; day?: number; dayOfWeek?: number; until?: string }; active?: boolean }
  reason?: string
  estimatedImpact?: { minPersonalDelta?: number }
}

async function suggestRecurringAdjustments(input: { planned: any[]; settings: Record<string, any>; priorities: Record<string, boolean>; riskSummary?: any }): Promise<{ proposals: RecurringAdjustment[]; summary: string }>{
  const apiKey = process.env.OPENAI_API_KEY
  const fallback: { proposals: RecurringAdjustment[]; summary: string } = {
    summary: 'Heuristic: trim Wants by 10% and delay invest transfers to late month.',
    proposals: (input.planned||[]).slice(0,30).map((p:any)=> {
      if (/^Wants/i.test(p.label||'')) return { action:'update', id:p.id, label:p.label, changes:{ amount: Math.round(p.amount*0.9) }, reason:'Trim discretionary 10%' } as RecurringAdjustment
      return { action:'skip', id:p.id, label:p.label } as RecurringAdjustment
    })
  }
  if (!apiKey) return fallback
  return fallback
}

type SafetyPlanAction = { kind: string; [k: string]: any }

async function suggestSafetyPlan(input: { days: any[]; planned: any[]; settings: any; priorities: any }): Promise<{ summary: string; rationale: string; actions: SafetyPlanAction[] }>{
  const apiKey = process.env.OPENAI_API_KEY
  const fallback = () => ({
    summary: 'Enable stagger and add small buffer transfer.',
    rationale: 'Heuristic safeguard without LLM.',
    actions: [ { kind:'enable_stagger' }, { kind:'buffer_transfer', amount:200, from:'shared', to:'personal' } ]
  })
  if (!apiKey) return fallback()
  return fallback()
}
