import { app, HttpRequest, HttpResponseInit } from '@azure/functions'
import path from 'path'
import { runUISimulation } from '../../server/sim/simulate-ui'
import { analyzeScreenshotsAndSuggest } from '../../server/sim/vision'
import { getDb } from '../shared/db'

app.http('autopilot-run', {
  methods: ['POST'],
  route: 'autopilot/run',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest): Promise<HttpResponseInit> => {
    const db = getDb()
    const body = await req.json().catch(()=> ({} as any))
    const baseUrl = body?.baseUrl || process.env.SIM_BASE_URL || 'https://'+ (process.env.WEBSITE_HOSTNAME || '')
    const months = Number(body?.months || process.env.SIM_MONTHS || 6)
    try {
      const sim = await runUISimulation({ baseUrl, months })
      const settings = db.getConfig('planner_settings') || {}
      const suggestions = await analyzeScreenshotsAndSuggest({ screenshots: sim.screenshots, htmlSnippets: sim.htmlSnippets, settings })
      for (const s of suggestions) db.insertSuggestion('autopilot', s)
      const agentPrompt = buildAgentPrompt({ baseUrl, outDir: sim.outDir, screenshots: sim.screenshots.map(p=> path.basename(p)), suggestions, months })
      db.insertSuggestion('autopilot_prompt', { agentPrompt, outDir: sim.outDir, baseUrl })
      return { status: 200, jsonBody: { ok: true, sim, suggestions, agentPrompt } }
    } catch (e: any) {
      return { status: 500, jsonBody: { error: String(e?.message || e) } }
    }
  }
})

function buildAgentPrompt(input: { baseUrl: string; outDir: string; screenshots: string[]; suggestions: Array<any>; months: number }){
  const filesOfInterest = [
    'src/planner/Planner.tsx',
    'src/pages/Admin.tsx',
    'src/components/ui',
    'server/routes/optimizer.ts',
    'server/routes/autopilot.ts',
    'server/sim/simulate-ui.ts',
    'server/sim/vision.ts',
    'server/lib/llm.ts',
  ]
  const bullets = input.suggestions.map((s, i)=>`- ${s.type || 'info'}: ${s.title || 'Suggestion'} — ${s.detail || ''}${s.configKey?` (configKey: ${s.configKey})`:''}`).join('\n')
  const shots = input.screenshots.map(s=>`- ${s}`).join('\n')
  return [
    `Objective: Improve the app UI/UX based on a ${input.months}‑month headless walkthrough with vision. Do not apply server config patches automatically; instead, adapt the React components and routes for better usability and long‑horizon planning.`,
    '',
    `Artifacts directory (check screenshots/HTML): ${input.outDir}`,
    'Screenshot files:',
    shots || '- (no screenshots) ',
    '',
    'Vision-derived suggestions to consider:',
    bullets || '- No specific issues; consider minor clarity improvements.',
    '',
    'Project files to inspect/edit:',
    filesOfInterest.map(f=>`- ${f}`).join('\n'),
    '',
    'Guidance / expected UX improvements:',
    '- Streamline frequent actions (toggle overlays, export, settings) into clearer, fewer clicks.',
    '- Add concise helper text or tooltips where confusion is likely.',
    '- Preserve data integrity; avoid breaking expected telemetry events.',
    '- Keep changes minimal and focused; avoid adding heavy dependencies.',
    '- Support long‑range date presets (6/12m) and make overlays accessible from the chart area.',
    '',
    `Run context base URL: ${input.baseUrl}`,
    '',
    'New functionality to implement and validate next run:',
    '- Ensure quick date presets (3/6/12m) are present and visible near the date inputs.',
    '- Ensure invest overlay toggles (Base/Bull/Bear) exist in the Projection header section.',
    '- Provide forms for Adding One‑off and Planned (recurring) items, and a Planned items overview (toggle active/remove).',
    '- Confirm telemetry events still fire: settings_changed, planned_changed, date_range_changed, ui_toggle, risk_status, oneoff_added, planned_added, preset_applied.',
    '',
    'Test flow for the next headless run:',
    `1) Set the date range to ${input.months} months via quick preset.\n2) Toggle invest overlays in the chart header.\n3) Turn on profits tooltip.\n4) Add a one‑off expense (groceries) and a planned monthly item (gym at day 15).\n5) Visit Admin, run simulator and suggestions.\n6) Confirm new suggestions are recorded and artifacts are generated.`,
    '',
    'Update README-AGENTS.md (append under Change log):',
    `- [${new Date().toISOString().slice(0,10)}] Implemented quick date presets, invest overlays header toggles, starting balances editor, add one‑off & planned forms, and planned overview. Telemetry preserved.`,
  ].join('\n')
}
