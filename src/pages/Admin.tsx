import React, { useEffect, useState } from 'react'

interface Invitation {
  id: string
  provider: string
  userDetails: string
  roles: string
  domain: string
  status: 'valid' | 'pending' | 'accepted' | 'expired'
  generatedAt: string
  numHoursToExpiration: number
}

interface InviteFormData {
  provider: 'aad' | 'github'
  userDetails: string
  numHoursToExpiration: number
}

type HistoryRow = { id: number; ts: string; event: string; view?: string }
type HistoryPage = { items: HistoryRow[]; nextBefore: number | null; total: number }

function TelemetryHistory() {
  const [pages, setPages] = useState<HistoryPage[]>([])
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(false)
  const current = pages[index]

  async function load(before?: number, signal?: AbortSignal) {
    setBusy(true)
    setError(false)
    try {
      const query = new URLSearchParams({ view: 'history', limit: '200' })
      if (before !== undefined) query.set('before', String(before))
      const response = await fetch('/api/telemetry?' + query, { signal, cache: 'no-store' })
      if (!response.ok) throw new Error()
      const result = await response.json()
      // Local development servers can still return the original one-page response.
      const page: HistoryPage = Array.isArray(result)
        ? { items: result.map(({ id, ts, event }) => ({ id, ts, event })), nextBefore: null, total: result.length }
        : result
      if (signal?.aborted) return
      if (!Array.isArray(page.items)) throw new Error()
      if (before === undefined) {
        setPages([page])
        setIndex(0)
      } else {
        setPages(previous => [...previous, page])
        setIndex(previous => previous + 1)
      }
    } catch {
      if (!signal?.aborted) setError(true)
    } finally {
      if (!signal?.aborted) setBusy(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    void load(undefined, controller.signal)
    return () => controller.abort()
  }, [])

  const button = 'rounded border px-3 py-1.5 text-sm disabled:opacity-40'
  return (
    <section className="min-w-0 space-y-2" aria-labelledby="history-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="history-heading" className="font-medium">Recent telemetry</h2>
        <button type="button" className={button} disabled={busy} onClick={() => load()}>Refresh history</button>
      </div>
      <p className="text-xs text-gray-600">Recent tracking covers administrators. Older records may include other roles. Automatic updates count as events.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span role="status" className="text-sm">
          {busy ? 'Loading history…' : current && 'Page ' + (index + 1) + ' · ' + current.items.length + ' shown · ' + pages[0].total + ' events at refresh'}
        </span>
        <div className="flex gap-2">
          <button type="button" className={button} disabled={busy || index === 0}
            onClick={() => { setError(false); setIndex(index - 1) }}>Newer</button>
          <button type="button" className={button} disabled={busy || current?.nextBefore == null}
            onClick={() => {
              if (pages[index + 1]) { setError(false); setIndex(index + 1) }
              else if (current?.nextBefore != null) void load(current.nextBefore)
            }}>Older</button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">Could not load history. Please retry.</p>}
      {current && (current.items.length === 0
        ? <p className="text-sm">No events available on this page.</p>
        : <ol key={current.items[0].id} aria-label="Telemetry events" tabIndex={0}
              className="max-h-80 overflow-auto divide-y rounded border text-xs">
            {current.items.map(row => (
              <li key={row.id} className="flex flex-wrap gap-x-3 gap-y-1 px-3 py-2">
                <span className="text-gray-500">#{row.id}</span>
                <time dateTime={row.ts} className="text-gray-600">{row.ts}</time>
                <span className="break-all">{row.event}</span>
                {row.view && <span className="font-medium">{row.view}</span>}
              </li>
            ))}
          </ol>)}
    </section>
  )
}

export function Admin(){
  const [suggestions, setSuggestions] = useState<any[]>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [key, setKey] = useState('planner_settings')
  const [value, setValue] = useState('')
  const [simOut, setSimOut] = useState<any>(null)
  const [copied, setCopied] = useState(false)
  const [inviteForm, setInviteForm] = useState<InviteFormData>({
    provider: 'aad',
    userDetails: '',
    numHoursToExpiration: 168
  })
  const [inviteLoading, setInviteLoading] = useState(false)
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [lastInviteResult, setLastInviteResult] = useState<any>(null)

  useEffect(()=>{
    fetch('/api/suggestions').then(r=>r.json()).then(setSuggestions).catch(()=>{})
    loadInvitations()
  }, [])

  const loadInvitations = async () => {
    try {
      const response = await fetch('/api/invites')
      if (!response.ok) {
        throw new Error(`Failed to fetch invitations: ${response.status}`)
      }
      const data = await response.json()
      setInvitations(data.invitations || [])
      
      // Show development mode message if present
      if (data.message && window.location.hostname === 'localhost') {
        console.info('Invitation system:', data.message)
      }
    } catch (error) {
      console.error('Failed to load invitations:', error)
      // In development mode, show a helpful message
      if (window.location.hostname === 'localhost') {
        console.info('Note: Full invitation functionality requires Azure deployment')
      }
    }
  }

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!inviteForm.userDetails) {
      setInviteError('Please fill in all required fields')
      return
    }

    setLastInviteResult(null)
    setInviteLoading(true)
    setInviteError(null)

    try {
      const response = await fetch('/api/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(inviteForm)
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.message || result.error || 'Failed to create invitation')
      }

      // Use the share link from the API response directly
      setLastInviteResult({ shareLink: result.shareLink })
      setInviteForm({ ...inviteForm, userDetails: '' }) // Clear user details but keep other settings
      await loadInvitations() // Refresh the list
      
    } catch (error) {
      setInviteError(error instanceof Error ? error.message : 'Failed to create invitation')
    } finally {
      setInviteLoading(false)
    }
  }

  const copyToClipboard = async (text: string, type: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      console.error(`Failed to copy ${type}:`, error)
    }
  }

  const getStatusBadge = (status: string) => {
    const baseClasses = "px-2 py-1 text-xs font-medium rounded-full"
    switch (status) {
      case 'valid':
      case 'pending':
        return `${baseClasses} bg-yellow-100 text-yellow-800`
      case 'accepted':
        return `${baseClasses} bg-green-100 text-green-800`
      case 'expired':
        return `${baseClasses} bg-red-100 text-red-800`
      default:
        return `${baseClasses} bg-gray-100 text-gray-800`
    }
  }

  return (
    <div className="p-4 grid gap-4">
      <h1 className="text-xl font-semibold">Admin</h1>
      
      {/* Role Invitations Panel */}
      <section className="border rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-medium">Role Invitations</h2>
        </div>
        
        {/* Create Invitation Form */}
        <div className="bg-gray-50 rounded-lg p-4 mb-4">
          <h3 className="text-sm font-medium mb-3">Create New Invitation</h3>
          <form onSubmit={handleCreateInvitation} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Provider</label>
                <select
                  value={inviteForm.provider}
                  onChange={(e) => setInviteForm({ ...inviteForm, provider: e.target.value as 'aad' | 'github' })}
                  className="w-full text-sm border border-gray-300 rounded px-2 py-1"
                >
                  <option value="aad">Azure AD</option>
                  <option value="github">GitHub</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">User (Email/Username)</label>
                <input
                  type="text"
                  value={inviteForm.userDetails}
                  onChange={(e) => setInviteForm({ ...inviteForm, userDetails: e.target.value })}
                  className="w-full text-sm border border-gray-300 rounded px-2 py-1"
                  placeholder="user@example.com"
                  required
                />
              </div>
              <p className="text-sm text-gray-600">Invites grant member access. Manage administrators in Azure.</p>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Expiration (hours)</label>
                <input
                  type="number"
                  min="1"
                  max="168"
                  value={inviteForm.numHoursToExpiration}
                  onChange={(e) => setInviteForm({ ...inviteForm, numHoursToExpiration: parseInt(e.target.value) || 168 })}
                  className="w-24 text-sm border border-gray-300 rounded px-2 py-1"
                />
              </div>
              <button
                type="submit"
                disabled={inviteLoading || !inviteForm.userDetails}
                className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white text-sm font-medium px-3 py-1.5 rounded"
              >
                {inviteLoading ? 'Creating...' : 'Create Invitation'}
              </button>
            </div>
            {inviteError && (
              <div className="text-red-600 text-sm bg-red-50 p-2 rounded">
                {inviteError}
              </div>
            )}
          </form>
        </div>

        {/* Last Created Invitation */}
        {lastInviteResult && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-4">
            <h3 className="text-lg font-medium text-green-800 mb-4">Invitation Created Successfully</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-green-700 mb-2">Share Link (for users):</label>
                <div className="flex gap-2">
                  <input 
                    readOnly 
                    value={lastInviteResult.shareLink}
                    className="flex-1 text-sm bg-white px-3 py-2 rounded border font-mono text-green-800"
                  />
                  <button
                    onClick={() => copyToClipboard(lastInviteResult.shareLink, 'share link')}
                    className="bg-green-600 hover:bg-green-700 text-white text-sm px-4 py-2 rounded whitespace-nowrap"
                  >
                    {copied ? 'Copied!' : 'Copy'}
                  </button>
                </div>
              </div>
              <p className="text-sm text-green-800">Copy this link now. It cannot be retrieved later.</p>
              <button type="button" onClick={() => setLastInviteResult(null)}>Hide link</button>
            </div>
          </div>
        )}

        {/* Invitations List */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2">User</th>
                <th className="text-left py-2">Provider</th>
                <th className="text-left py-2">Roles</th>
                <th className="text-left py-2">Created</th>
                <th className="text-left py-2">Expires</th>
                <th className="text-left py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {invitations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-gray-500">
                    No invitations found
                  </td>
                </tr>
              ) : (
                invitations.map((invitation) => {
                  const expiryDate = new Date(new Date(invitation.generatedAt).getTime() + invitation.numHoursToExpiration * 60 * 60 * 1000)
                  
                  return (
                    <tr key={invitation.id} className="border-b">
                      <td className="py-2 font-medium">{invitation.userDetails}</td>
                      <td className="py-2">
                        <span className="px-2 py-0.5 bg-gray-100 text-gray-800 text-xs rounded uppercase">
                          {invitation.provider}
                        </span>
                      </td>
                      <td className="py-2">{invitation.roles}</td>
                      <td className="py-2">{new Date(invitation.generatedAt).toLocaleDateString()}</td>
                      <td className="py-2">{expiryDate.toLocaleDateString()}</td>
                      <td className="py-2">
                        <span className={getStatusBadge(invitation.status)}>
                          {invitation.status}
                        </span>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
        
        <button
          onClick={loadInvitations}
          className="mt-3 text-sm text-blue-600 hover:text-blue-700"
        >
          Refresh Invitations
        </button>
      </section>
      <TelemetryHistory />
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
  {/* Autopilot feature removed; headless UI walkthrough & vision suggestions deprecated. */}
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
