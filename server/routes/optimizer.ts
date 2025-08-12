import express from 'express'
import { suggestFeatures, suggestRecurringAdjustments, suggestSafetyPlan } from '../lib/llm'

export const optimizerRouter = express.Router()

// POST /api/optimizer/simulate
// Accepts: { start, end, settings, plannedCount, telemetrySample }
// Returns: a naive simulated usage summary (placeholder for LLM-driven agent)
optimizerRouter.post('/simulate', (req, res)=>{
  const { start, end, settings, plannedCount } = req.body || {}
  const durationDays = Math.max(1, Math.ceil((new Date(end).getTime() - new Date(start).getTime()) / 86400000))
  const interactions = Math.round(plannedCount * 1.5 + durationDays * 0.3)
  const riskHints: string[] = []
  if ((settings?.guardrailFloor ?? -1200) < (settings?.overdraftLimit ?? -2000)){
    riskHints.push('Guardrail below overdraft; raise guardrail to create buffer')
  }
  if (settings?.stagger === false){
    riskHints.push('Stagger off; may cluster expenses post-salary')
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
  }
  res.json(result)
})

// POST /api/optimizer/suggest
// Accepts: { telemetry, settings }
// Returns: feature enhancements suggestions via LLM (with heuristic fallback)
optimizerRouter.post('/suggest', async (req, res)=>{
  const { telemetry = [], settings = {} } = req.body || {}
  try {
    const suggestions = await suggestFeatures({ telemetry, settings })
    res.json({ suggestions })
  } catch (e){
    // Last-resort static suggestion
    res.json({ suggestions: [
      { type: 'info', title: 'Suggestion generator unavailable', detail: 'LLM offline; using defaults. Try again shortly.' }
    ] })
  }
})

// POST /api/optimizer/recurring-adjustments
// Accepts: { planned, settings, priorities, riskSummary }
// Returns: { proposals: RecurringAdjustment[], summary }
optimizerRouter.post('/recurring-adjustments', async (req, res)=>{
  const { planned = [], settings = {}, priorities = {}, riskSummary = null } = req.body || {}
  try{
    const out = await suggestRecurringAdjustments({ planned, settings, priorities, riskSummary })
    res.json(out)
  }catch(e:any){
    res.status(500).json({ error: String(e?.message || e) })
  }
})

// POST /api/optimizer/safety-plan
// Accepts: { days, planned, settings, priorities }
// Returns: { summary, rationale, actions }
optimizerRouter.post('/safety-plan', async (req, res)=>{
  const { days = [], planned = [], settings = {}, priorities = {} } = req.body || {}
  try{
    const out = await suggestSafetyPlan({ days, planned, settings, priorities })
    res.json(out)
  }catch(e:any){
    res.status(500).json({ error: String(e?.message || e) })
  }
})
