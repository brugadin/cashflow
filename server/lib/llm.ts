import OpenAI from 'openai'

type Suggestion = {
  type: 'feature' | 'ux' | 'info'
  title: string
  detail: string
  configKey?: string
  configPatch?: Record<string, any>
}

export async function suggestFeatures(input: {
  telemetry: any[]
  settings: Record<string, any>
}): Promise<Suggestion[]> {
  const apiKey = process.env.OPENAI_API_KEY || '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'
  const fallback = heuristicSuggestions(input)
  if (!apiKey) return fallback

  const client = new OpenAI({ apiKey })

  const system = `You are an expert product engineer for a personal cashflow planner.
You receive anonymized telemetry events and current planner settings.
Provide 1-3 concrete, safe product suggestions focused on:
- improving month-end balance safety, 
- reducing user friction, 
- preserving data integrity.
If suggesting runtime tweaks, return a configPatch for one of: planner_settings, planner_ui_defaults.
Output strictly as JSON with key "suggestions": an array of { type, title, detail, configKey?, configPatch? }.`

  const user = JSON.stringify({
    telemetrySample: input.telemetry.slice(-100),
    settings: input.settings,
  })

  try {
    const resp = await client.chat.completions.create({
  model: process.env.OPENAI_MODEL || 'gpt-4o',
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.2,
      response_format: { type: 'json_object' as any },
      seed: 42,
    })
    const text = resp.choices[0]?.message?.content || ''
    let parsed: any
    try { parsed = JSON.parse(text) } catch { parsed = { suggestions: fallback } }
    const arr = Array.isArray(parsed) ? parsed : parsed?.suggestions
    const cleaned = (Array.isArray(arr) ? arr : fallback)
      .map(normalizeSuggestion)
      .filter(Boolean) as Suggestion[]
    return cleaned.length ? cleaned.slice(0, 5) : fallback
  } catch {
    return fallback
  }
}

function normalizeSuggestion(s: any): Suggestion | null {
  if (!s || typeof s !== 'object') return null
  const type = s.type === 'feature' || s.type === 'ux' ? s.type : 'info'
  const title = String(s.title || 'Suggestion')
  const detail = String(s.detail || 'Consider a small UX improvement based on recent usage.')
  const configKey = s.configKey && typeof s.configKey === 'string' ? s.configKey : undefined
  const configPatch = s.configPatch && typeof s.configPatch === 'object' ? s.configPatch : undefined
  return { type, title, detail, ...(configKey ? { configKey } : {}), ...(configPatch ? { configPatch } : {}) }
}

function heuristicSuggestions({ telemetry, settings }: { telemetry: any[]; settings: any }): Suggestion[] {
  const seenRisk = telemetry.some((t: any) => t.event === 'risk_status' && t.riskZone !== 'ok')
  const toggles = telemetry.filter((t: any) => t.event === 'ui_toggle').slice(-5)
  const frequentOverlayUse = toggles.some((t: any) => t.showInvestScens?.base || t.showInvestScens?.bull || t.showInvestScens?.bear)
  const suggestions: Suggestion[] = []

  if (seenRisk) {
    suggestions.push({
      type: 'feature',
      title: 'Auto-trim ETF transfers when approaching guardrail',
      detail: 'Introduce an auto-trim option for ETF transfers that scales contributions based on trailing 7-day average personal balance.',
      configKey: 'planner_settings',
      configPatch: { autoTrimEtf: true, trimLookbackDays: 7 },
    })
  }
  if (frequentOverlayUse) {
    suggestions.push({
      type: 'ux',
      title: 'Sticky investing overlays',
      detail: 'Keep the last selected Invest overlays on refresh and add a hover help explaining base/bull/bear overlays.',
      configKey: 'planner_ui_defaults',
      configPatch: { showInvestScens: { base: true, bull: true } },
    })
  }
  if (!suggestions.length) {
    suggestions.push({ type: 'info', title: 'No issues detected', detail: 'The current settings and usage look healthy. Consider scenario notes and saved presets.' })
  }
  return suggestions
}

// Recurring adjustments suggestion
export type RecurringAdjustment = {
  action: 'update' | 'remove' | 'add' | 'skip'
  id?: string
  label?: string
  changes?: {
    amount?: number
    recurrence?: {
      kind?: 'none'|'weekly'|'monthly_fixed'|'monthly_eom'|'monthly_lbd'
      dayOfWeek?: number
      day?: number
      until?: string
    }
    active?: boolean
  }
  reason?: string
  estimatedImpact?: { minPersonalDelta?: number }
}

export async function suggestRecurringAdjustments(input: {
  planned: any[]
  settings: Record<string, any>
  priorities: Record<string, boolean>
  riskSummary?: { minPersonal: number; overdraftLimit: number; guardrailFloor: number }
}): Promise<{ proposals: RecurringAdjustment[]; summary: string }>{
  const apiKey = process.env.OPENAI_API_KEY || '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'
  const model = process.env.OPENAI_MODEL_RECURRING || process.env.OPENAI_MODEL || 'gpt-4o'
  const fallback: { proposals: RecurringAdjustment[]; summary: string } = {
    summary: 'Heuristic: reduce discretionary (Wants) by 10% and shift ETF to day 29 if below guardrail near EOM.',
    proposals: (input.planned || []).slice(0, 50).map((p: any)=>{
      if (/^Wants/i.test(p.label)){
        return { action:'update', id:p.id, label:p.label, changes:{ amount: Math.max(0, Math.round(p.amount*0.9)) }, reason:'Trim discretionary by ~10% to protect floor' }
      }
      if (p.type==='transfer' && p.to==='invest'){
        return { action:'update', id:p.id, label:p.label, changes:{ recurrence: { ...(p.recurrence||{}), kind:'monthly_fixed', day: 29 } }, reason:'Shift ETF to day 29 to avoid clustering' }
      }
      return { action:'skip', id:p.id, label:p.label }
    })
  }
  if (!apiKey) return fallback

  const client = new OpenAI({ apiKey })
  const system = `You are a careful financial assistant helping adjust recurring items for a personal cashflow planner.
Constraints:
- Never remove critical obligations (mortgage, health insurance) unless explicitly allowed by priorities.
- Prefer shifting days over cutting amounts, unless the user prioritizes reducing discretionary (wants) or smoothing month-end.
- Avoid pushing balances below overdraft; try to keep above guardrail.
Return STRICT JSON: { proposals: RecurringAdjustment[], summary: string }.
RecurringAdjustment = { action: 'update'|'remove'|'add'|'skip', id?, label?, changes?:{ amount?, recurrence?:{ kind, day?, dayOfWeek?, until? }, active? }, reason?, estimatedImpact?:{ minPersonalDelta? } }`;

  const user = JSON.stringify({
    planned: input.planned,
    settings: input.settings,
    priorities: input.priorities,
    risk: input.riskSummary,
  })

  try{
    const resp = await client.chat.completions.create({
      model,
      messages:[
        { role:'system', content: system },
        { role:'user', content: user },
      ],
      temperature: 0.2,
      response_format: { type: 'json_object' as any },
    })
    const text = resp.choices[0]?.message?.content || ''
    let parsed: any
    try{ parsed = JSON.parse(text) } catch { parsed = fallback }
    const proposals = Array.isArray(parsed?.proposals) ? parsed.proposals : fallback.proposals
    const summary = typeof parsed?.summary === 'string' ? parsed.summary : fallback.summary
    return { proposals, summary }
  }catch{
    return fallback
  }
}

// Safety plan generation — holistic reasoning over forecast and rules of thumb
export type SafetyPlanAction =
  | { kind: 'enable_stagger'; reason?: string }
  | { kind: 'raise_guardrail'; value: number; reason?: string }
  | { kind: 'buffer_transfer'; amount: number; from?: string; to?: string; date?: string; reason?: string }
  | { kind: 'recurring_update'; recurring: RecurringAdjustment; reason?: string }
  | { kind: 'recurring_remove'; recurring: RecurringAdjustment; reason?: string }
  | { kind: 'recurring_add'; recurring: RecurringAdjustment; reason?: string }
  | { kind: 'recurring_pause'; recurring: RecurringAdjustment; resumeHintDate?: string; reason?: string }

export async function suggestSafetyPlan(input: {
  days: Array<{ date: string; personal: number; shared: number; invest: number }>
  planned: any[]
  settings: Record<string, any>
  priorities: Record<string, boolean>
}): Promise<{ summary: string; rationale: string; actions: SafetyPlanAction[] }>{
  const apiKey = process.env.OPENAI_API_KEY || ''
  const model = process.env.OPENAI_MODEL_SAFETY || process.env.OPENAI_MODEL || 'gpt-4o'
  const fallback = () => {
    // Simple heuristic fallback if no key: recommend stagger on and a small buffer
    const minPersonal = Math.min(...(input.days||[]).map(d=> d.personal ?? 0))
    const overdraft = input.settings?.overdraftLimit ?? -2000
    const buffer = Math.max(100, Math.round((overdraft - minPersonal) + 200))
    return {
      summary: 'Heuristic safety plan: enable stagger and add a modest buffer transfer to remain above the overdraft threshold.',
      rationale: 'Without LLM, applying rule-of-thumb fixes to avoid floor breaches.',
      actions: [
        { kind:'enable_stagger' as const, reason:'Reduce end-of-month clustering' },
        { kind:'buffer_transfer' as const, amount: buffer, from:'shared', to:'personal', reason:'Protect against projected dip' }
      ]
    }
  }
  if (!apiKey) return fallback()

  const client = new OpenAI({ apiKey })
  const downsampled = (input.days || []).filter((_,i)=> i%3===0).slice(0, 365) // keep payload modest
  const system = `You are a seasoned financial planning assistant.
Given a daily balance forecast (personal/shared/invest), current recurring items, settings (overdraft, guardrail, stagger), and user priorities, recommend a compact safety plan to avoid going below overdraft and aim to stay above guardrail.
Rules:
- Prefer low-risk, reversible actions.
- Never remove critical obligations (mortgage, health insurance) unless priorities explicitly allow.
- Prefer shifting days over cutting amounts when KEEP ETF is true.
- Suggest a precise buffer transfer amount only if necessary.
- Identify discretionary or deferrable items (e.g., labels starting with "Wants", travel savings buckets like dr_* or ski_fund) that can be reduced temporarily or skipped this month.
- Use 'recurring_pause' for a reversible, short-term skip (optionally include resumeHintDate). Prefer pause over remove.
Return STRICT JSON: { summary: string, rationale: string, actions: SafetyPlanAction[] }.
SafetyPlanAction: one of
  { kind:'enable_stagger' }
  { kind:'raise_guardrail', value:number }
  { kind:'buffer_transfer', amount:number, from?:string, to?:string, date?:string }
  { kind:'recurring_update', recurring: RecurringAdjustment }
  { kind:'recurring_remove', recurring: RecurringAdjustment }
  { kind:'recurring_add', recurring: RecurringAdjustment }
  { kind:'recurring_pause', recurring: RecurringAdjustment, resumeHintDate?: string }`;

  const user = JSON.stringify({ days: downsampled, planned: input.planned, settings: input.settings, priorities: input.priorities })

  try{
    const resp = await client.chat.completions.create({
      model,
      messages:[
        { role:'system', content: system },
        { role:'user', content: user },
      ],
      temperature: 0.2,
      response_format: { type:'json_object' as any },
    })
    const text = resp.choices[0]?.message?.content || ''
    let parsed: any
    try{ parsed = JSON.parse(text) } catch { parsed = null }
    if (!parsed || !Array.isArray(parsed?.actions)) return fallback()
    return { summary: String(parsed.summary||''), rationale: String(parsed.rationale||''), actions: parsed.actions }
  }catch{
    return fallback()
  }
}
