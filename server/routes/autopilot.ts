import express from 'express'
import path from 'path'
import { runUISimulation } from '../sim/simulate-ui'
import { analyzeScreenshotsAndSuggest } from '../sim/vision'
import fs from 'fs'
import archiver from 'archiver'

export const autopilotRouter = express.Router()

// POST /api/autopilot/run { baseUrl?, autoApply?: boolean }
autopilotRouter.post('/run', async (req, res)=>{
  const db: any = req.app.get('db')
  const baseUrl = req.body?.baseUrl || process.env.SIM_BASE_URL || 'http://localhost:5173'
  const months = Number(req.body?.months || process.env.SIM_MONTHS || 6)
  try{
    const sim = await runUISimulation({ baseUrl, months })
    const settings = db.getConfig('planner_settings') || {}
    const suggestions = await analyzeScreenshotsAndSuggest({ screenshots: sim.screenshots, htmlSnippets: sim.htmlSnippets, settings })

    // Store raw suggestions for audit
    for (const s of suggestions){
      db.insertSuggestion('autopilot', s)
    }

    // Build a consolidated prompt for the next code agent
    const agentPrompt = buildAgentPrompt({
      baseUrl,
      outDir: sim.outDir,
      screenshots: sim.screenshots.map(p=> path.basename(p)),
      suggestions,
      months,
    })
    db.insertSuggestion('autopilot_prompt', { agentPrompt, outDir: sim.outDir, baseUrl })

    res.json({ ok: true, sim, suggestions, agentPrompt })
  }catch(err: any){
    res.status(500).json({ error: String(err?.message || err) })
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
    '- Confirm telemetry events still fire: settings_changed, planned_changed, date_range_changed, ui_toggle, risk_status, oneoff_added, planned_added, export_csv, preset_applied.',
    '',
    'Test flow for the next headless run:',
    `1) Set the date range to ${input.months} months via quick preset.
2) Toggle invest overlays in the chart header.
3) Turn on profits tooltip.
4) Add a one‑off expense (groceries) and a planned monthly item (gym at day 15).
5) Visit Admin, run simulator and suggestions.
6) Confirm new suggestions are recorded and artifacts are generated.`,
    '',
    'Update README-AGENTS.md (append under Change log):',
    `- [${new Date().toISOString().slice(0,10)}] Implemented quick date presets, invest overlays header toggles, starting balances editor, add one‑off & planned forms, and planned overview. Telemetry preserved.`,
  ].join('\n')
}

// GET /api/autopilot/zip-latest -> zips the most recent artifacts folder under artifacts/sim
autopilotRouter.get('/zip-latest', async (req, res)=>{
  try{
    const root = path.resolve(process.cwd(), 'artifacts', 'sim')
    if (!fs.existsSync(root)) return res.status(404).json({ error: 'No artifacts found' })
    const dirs = fs.readdirSync(root).filter(d=> fs.statSync(path.join(root, d)).isDirectory()).sort()
    const latest = dirs[dirs.length - 1]
    if (!latest) return res.status(404).json({ error: 'No artifacts found' })
    const dirPath = path.join(root, latest)
    const zipPath = path.join(dirPath, 'artifacts.zip')
    await zipDirectory(dirPath, zipPath)
    res.json({ ok: true, zipPath })
  }catch(err: any){
    res.status(500).json({ error: String(err?.message || err) })
  }
})

function zipDirectory(sourceDir: string, outPath: string){
  return new Promise<void>((resolve, reject)=>{
    const output = fs.createWriteStream(outPath)
    const archive = archiver('zip', { zlib: { level: 9 }})
    output.on('close', ()=> resolve())
    archive.on('error', (err)=> reject(err))
    archive.pipe(output)
    archive.directory(sourceDir, false)
    archive.finalize()
  })
}
