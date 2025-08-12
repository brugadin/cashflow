import React, { useEffect, useState } from 'react'

export function Admin(){
  const [telemetry, setTelemetry] = useState<any[]>([])
  const [suggestions, setSuggestions] = useState<any[]>([])
  const [key, setKey] = useState('planner_settings')
  const [value, setValue] = useState('')
  const [simOut, setSimOut] = useState<any>(null)
  const [autopilotOut, setAutopilotOut] = useState<any>(null)
  const [copied, setCopied] = useState(false)

  useEffect(()=>{
    fetch('/api/telemetry').then(r=>r.json()).then(setTelemetry).catch(()=>{})
    fetch('/api/suggestions').then(r=>r.json()).then(setSuggestions).catch(()=>{})
  }, [])

  return (
    <div className="p-4 grid gap-4">
      <h1 className="text-xl font-semibold">Admin</h1>
      <section>
        <h2 className="font-medium mb-2">Recent telemetry</h2>
        <div className="text-xs border rounded divide-y max-h-80 overflow-auto">
          {telemetry.map((t:any)=> (
            <div key={t.id} className="p-2">
              <div className="opacity-70">{t.ts} · {t.event}</div>
              <pre className="whitespace-pre-wrap">{t.payload}</pre>
            </div>
          ))}
        </div>
      </section>
      <section className="grid gap-2">
        <h2 className="font-medium mb-1">Simulator</h2>
  <div className="text-xs text-gray-600">Runs a naive 30-day usage simulation using current settings to estimate interactions and potential pain points.</div>
        <button className="border rounded px-2 py-1 text-sm" onClick={async ()=>{
          const settingsRes = await fetch('/api/config/planner_settings').then(r=>r.json()).catch(()=>({ value: null }))
          const plannedCountGuess = 20
          const start = new Date().toISOString().slice(0,10)
          const end = new Date(Date.now()+30*86400000).toISOString().slice(0,10)
          const resp = await fetch('/api/optimizer/simulate', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ start, end, settings: settingsRes.value, plannedCount: plannedCountGuess }) })
          const js = await resp.json()
          setSimOut(js)
        }}>Run 30-day usage simulation</button>
        {simOut && (
          <pre className="text-xs border rounded p-2 whitespace-pre-wrap">{JSON.stringify(simOut, null, 2)}</pre>
        )}
      </section>
      <section className="grid gap-2">
        <h2 className="font-medium mb-1">Generate Feature Suggestions</h2>
  <div className="text-xs text-gray-600">Analyzes recent telemetry and current settings to propose safe, concrete product tweaks.</div>
        <button className="border rounded px-2 py-1 text-sm" onClick={async ()=>{
          const telem = await fetch('/api/telemetry').then(r=>r.json()).catch(()=>[])
          const settingsRes = await fetch('/api/config/planner_settings').then(r=>r.json()).catch(()=>({ value: null }))
          const resp = await fetch('/api/optimizer/suggest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ telemetry: telem, settings: settingsRes.value }) })
          const js = await resp.json()
          // Store suggestions also in suggestions table for audit
          if (Array.isArray(js?.suggestions)){
            await Promise.all(js.suggestions.map((s:any)=> fetch('/api/suggestions', { method: 'POST', headers: { 'Content-Type':'application/json' }, body: JSON.stringify({ kind: 'feature', ...s }) })))
          }
          fetch('/api/suggestions').then(r=>r.json()).then(setSuggestions)
        }}>Analyze telemetry and propose enhancements</button>
      </section>
      <section className="grid gap-2">
        <h2 className="font-medium mb-1">Autopilot (vision-driven)</h2>
        <button className="border rounded px-2 py-1 text-sm" onClick={async ()=>{
          const resp = await fetch('/api/autopilot/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ autoApply: false, baseUrl: window.location.origin }) })
          const js = await resp.json().catch(()=>null)
          setAutopilotOut(js)
          // Refresh suggestions list
          fetch('/api/suggestions').then(r=>r.json()).then(setSuggestions).catch(()=>{})
        }}>Run headless UI walkthrough</button>
        {autopilotOut && (
          <div className="text-xs border rounded p-2 grid gap-1">
            <div>Artifacts: <code>{autopilotOut?.sim?.outDir}</code></div>
            <div className="flex gap-2 items-center">
              <button className="border rounded px-2 py-0.5 w-max" onClick={async ()=>{
                try{
                  const r = await fetch('/api/autopilot/zip-latest')
                  const j = await r.json()
                  if (j?.zipPath){
                    alert('ZIP created at '+j.zipPath+' on server. You can fetch it via static file explorer on the host.')
                  } else {
                    alert('ZIP failed: '+(j?.error||'unknown'))
                  }
                }catch{ alert('ZIP failed') }
              }}>Create artifacts.zip</button>
              <a className="border rounded px-2 py-0.5" href="/README-AGENTS.md" target="_blank" rel="noreferrer">Open README-AGENTS</a>
            </div>
            {autopilotOut?.agentPrompt && (
              <div className="grid gap-1">
                <div className="font-medium">Next code agent prompt</div>
                <textarea className="border p-2 h-40" readOnly value={autopilotOut.agentPrompt} />
                <button className="border rounded px-2 py-0.5 w-max" onClick={async ()=>{
                  try{ await navigator.clipboard.writeText(autopilotOut.agentPrompt); setCopied(true); setTimeout(()=>setCopied(false), 1500) } catch {}
                }}>{copied? 'Copied' : 'Copy prompt'}</button>
              </div>
            )}
            <details>
              <summary className="cursor-pointer select-none">Output</summary>
              <pre className="whitespace-pre-wrap">{JSON.stringify(autopilotOut, null, 2)}</pre>
            </details>
          </div>
        )}
      </section>
      <section>
        <h2 className="font-medium mb-2">AI suggestions</h2>
        <div className="text-xs border rounded divide-y max-h-96 overflow-auto">
          {suggestions.map((row:any)=>{
            let payload: any = null
            try { payload = row?.payload ? JSON.parse(row.payload) : null } catch {}
            const title = payload?.title || payload?.message || row.kind
            const detail = payload?.detail || payload?.reason || null
            const configKey = payload?.configKey
            const configPatch = payload?.configPatch
            return (
              <div key={row.id} className="p-2 grid gap-1">
                <div className="opacity-70">{row.ts} · {payload?.type || row.kind}</div>
                <div className="font-medium">{title}</div>
                {detail && <div className="opacity-90">{detail}</div>}
                {configKey && configPatch && (
                  <div className="flex items-center gap-2">
                    <div>
                      <span className="opacity-70">Patch</span> <code>{configKey}</code>
                    </div>
                    <button
                      className="border rounded px-2 py-0.5"
                      onClick={async ()=>{
                        await fetch('/api/suggestions/apply', {
                          method: 'PUT', headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ key: configKey, value: configPatch })
                        })
                        alert('Applied config patch to '+configKey)
                      }}
                    >Apply patch</button>
                  </div>
                )}
                <details>
                  <summary className="cursor-pointer select-none">Raw</summary>
                  <pre className="whitespace-pre-wrap">{row.payload}</pre>
                </details>
              </div>
            )
          })}
        </div>
      </section>
      <section className="grid gap-2">
        <h2 className="font-medium mb-1">Apply config</h2>
        <input className="border px-2 py-1" placeholder="key" value={key} onChange={e=>setKey(e.target.value)} />
        <textarea className="border px-2 py-1 h-24" placeholder="JSON value" value={value} onChange={e=>setValue(e.target.value)} />
        <button className="border rounded px-2 py-1 text-sm"
          onClick={async ()=>{
            try{
              const v = value ? JSON.parse(value) : null
              await fetch('/api/suggestions/apply', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value: v })})
              alert('Applied')
            }catch(err){ alert('Invalid JSON') }
          }}>Apply</button>
      </section>
    </div>
  )
}
