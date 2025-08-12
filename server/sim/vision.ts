import OpenAI from 'openai'
import fs from 'fs'

export type VisionSuggestion = {
  type: 'feature' | 'ux' | 'info'
  title: string
  detail: string
  configKey?: string
  configPatch?: Record<string, any>
}

export async function analyzeScreenshotsAndSuggest(opts: {
  screenshots: string[]
  htmlSnippets?: Array<{ url: string; file: string }>
  settings: any
}): Promise<VisionSuggestion[]>{
  const apiKey = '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'
  if (!apiKey) return [{ type: 'info', title: 'Vision disabled', detail: 'No OPENAI_API_KEY set; skipping vision-based UI optimization.' }]

  const client = new OpenAI({ apiKey })
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini'

  const system = `You are an expert UX engineer improving a personal cashflow planner. Given app screenshots and settings, propose small, safe UI improvements that reduce clicks and clarify options. If a change can be expressed as a server config patch, include configKey (planner_settings or planner_ui_defaults) and a compact configPatch. Output JSON with { suggestions: [...] }.`

  // Build a multi-part user message with images
  const contents: any[] = [{ type: 'text', text: 'Context settings:' }, { type: 'text', text: JSON.stringify(opts.settings).slice(0, 6000) }]

  for (const s of opts.screenshots.slice(0, 6)){
    const b64 = fs.readFileSync(s).toString('base64')
    contents.push({ type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` }})
  }

  const messages: any[] = [
    { role: 'system', content: system },
    { role: 'user', content: contents },
  ]

  try{
    const resp = await client.chat.completions.create({
      model,
      messages,
      temperature: 0,
      response_format: { type: 'json_object' as any },
      seed: 7,
    })
    const text = resp.choices[0]?.message?.content || ''
    const parsed = JSON.parse(text)
    const out = Array.isArray(parsed) ? parsed : parsed?.suggestions
    return Array.isArray(out) ? out : []
  }catch{
    return [{ type: 'info', title: 'Vision analysis failed', detail: 'Falling back without UI changes.' }]
  }
}
