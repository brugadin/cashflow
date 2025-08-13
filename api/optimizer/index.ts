import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions'
import { suggestFeatures, suggestRecurringAdjustments, suggestSafetyPlan } from '../../server/lib/llm'

app.http('optimizer-simulate', {
  methods: ['POST'],
  route: 'optimizer/simulate',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest): Promise<HttpResponseInit> => {
    const body = await req.json().catch(()=> ({} as any))
    const { start, end, settings, plannedCount } = body
    const durationDays = Math.max(1, Math.ceil((new Date(end).getTime() - new Date(start).getTime()) / 86400000))
    const interactions = Math.round(plannedCount * 1.5 + durationDays * 0.3)
    const riskHints: string[] = []
    if ((settings?.guardrailFloor ?? -1200) < (settings?.overdraftLimit ?? -2000)){
      riskHints.push('Guardrail below overdraft; raise guardrail to create buffer')
    }
    if (settings?.stagger === false){
      riskHints.push('Stagger off; may cluster expenses post-salary')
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
    } }
  }
})

app.http('optimizer-suggest', {
  methods: ['POST'],
  route: 'optimizer/suggest',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest): Promise<HttpResponseInit> => {
    const body = await req.json().catch(()=> ({} as any))
    const { telemetry = [], settings = {} } = body
    try {
      const suggestions = await suggestFeatures({ telemetry, settings })
      return { status: 200, jsonBody: { suggestions } }
    } catch {
      return { status: 200, jsonBody: { suggestions: [ { type: 'info', title: 'Suggestion generator unavailable', detail: 'LLM offline; using defaults. Try again shortly.' } ] } }
    }
  }
})

app.http('optimizer-recurring', {
  methods: ['POST'],
  route: 'optimizer/recurring-adjustments',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest): Promise<HttpResponseInit> => {
    const body = await req.json().catch(()=> ({} as any))
    const { planned = [], settings = {}, priorities = {}, riskSummary = null } = body
    try {
      const out = await suggestRecurringAdjustments({ planned, settings, priorities, riskSummary })
      return { status: 200, jsonBody: out }
    } catch (e: any) {
      return { status: 500, jsonBody: { error: String(e?.message || e) } }
    }
  }
})

app.http('optimizer-safety', {
  methods: ['POST'],
  route: 'optimizer/safety-plan',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest): Promise<HttpResponseInit> => {
    const body = await req.json().catch(()=> ({} as any))
    const { days = [], planned = [], settings = {}, priorities = {} } = body
    try {
      const out = await suggestSafetyPlan({ days, planned, settings, priorities })
      return { status: 200, jsonBody: out }
    } catch (e: any) {
      return { status: 500, jsonBody: { error: String(e?.message || e) } }
    }
  }
})
