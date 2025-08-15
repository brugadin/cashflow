import React, { useState, useEffect } from 'react'

interface StatusNotifierProps {
  loading: boolean
  syncing: boolean
  pendingCount: number
  offline: boolean
  error?: any
  initial: boolean
}

function Spinner({ small, className = '' }: { small?: boolean; className?: string }) {
  const size = small ? 'h-4 w-4' : 'h-8 w-8'
  return (
    <div className={`relative ${size} ${className}`} role="progressbar" aria-label="Loading">
      <div className="absolute inset-0 rounded-full border-2 border-gray-200" aria-hidden="true" />
      <div className="absolute inset-0 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" aria-hidden="true" />
    </div>
  )
}

export function StatusNotifier({ 
  loading, 
  syncing, 
  pendingCount, 
  offline, 
  error, 
  initial 
}: StatusNotifierProps) {
  const [recentlyDone, setRecentlyDone] = useState(false)
  
  // Track transitions to show a brief "Saved" state
  useEffect(() => {
    if (!loading && !syncing) {
      setRecentlyDone(true)
      const t = setTimeout(() => setRecentlyDone(false), 2000)
      return () => clearTimeout(t)
    }
  }, [loading, syncing])

  // Full-screen modal during very first load for clearer feedback
  if (initial && loading) {
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-white/85 backdrop-blur-sm" aria-live="assertive" role="status">
        <div className="px-7 py-6 rounded-2xl shadow-xl bg-white/95 border w-[360px] max-w-[90%] text-center flex flex-col items-center gap-4">
          <Spinner className="" />
          <div className="space-y-1">
            <div className="font-medium text-sm sm:text-base tracking-wide">Loading your plan…</div>
            <div className="text-[11px] sm:text-xs text-gray-500">Fetching accounts, planned items, goals & budgets.</div>
          </div>
        </div>
      </div>
    )
  }

  // Decide content
  let tone: 'info' | 'warn' | 'error' | 'ok' = 'info'
  let msg = ''
  if (error) { tone = 'error'; msg = 'Error syncing data. Some changes may not be saved.' }
  else if (offline) { tone = 'warn'; msg = 'Offline – working locally. Sync will resume automatically.' }
  else if (loading) { tone = 'info'; msg = 'Loading…' }
  else if (syncing) { tone = 'info'; msg = pendingCount > 1 ? `Syncing ${pendingCount} changes…` : 'Syncing change…' }
  else if (recentlyDone) { tone = 'ok'; msg = 'All changes saved' }
  else return null

  const baseCls = 'pointer-events-auto flex items-center gap-3 rounded-full shadow-lg px-4 py-2 text-sm border'
  const toneCls = tone === 'error' ? 'bg-red-600 text-white border-red-700' : tone === 'warn' ? 'bg-amber-500 text-black border-amber-600' : tone === 'ok' ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-gray-900 text-white border-gray-800'

  return (
    <div aria-live="polite" className="fixed z-[55] inset-x-0 bottom-3 flex justify-center md:justify-end md:bottom-auto md:top-4 md:right-4 md:left-auto px-3 md:px-0">
      <div className={`${baseCls} ${toneCls} backdrop-blur-md`}>
        {(loading || syncing) && <Spinner small />}
        {tone === 'ok' && <span className="inline-block w-2 h-2 rounded-full bg-emerald-300" />}
        {tone === 'warn' && <span className="inline-block w-2 h-2 rounded-full bg-black/40" />}
        {tone === 'error' && <span className="inline-block w-2 h-2 rounded-full bg-white/70" />}
        <span>{msg}</span>
      </div>
    </div>
  )
}
