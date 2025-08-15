import React from 'react'
import { fmtEUR } from '@/planner/model'

export function CompactTooltip({ active, payload, label }: any) {
  if (!active || !payload || payload.length === 0) return null
  
  const rows = payload
    .filter((p: any) => p && p.value != null && isFinite(p.value))
    .filter((p: any) => !(String(p.name).toLowerCase().includes('profit')))
    .map((p: any) => ({ name: String(p.name), value: Number(p.value), color: p.stroke || '#000' }))
  
  const seen = new Set<string>()
  const uniq = rows.filter(r => { 
    if (seen.has(r.name)) return false
    seen.add(r.name)
    return true 
  })
  
  uniq.sort((a, b) => b.value - a.value)
  
  return (
    <div className="bg-white/95 backdrop-blur rounded-md shadow p-2 text-xs">
      <div className="font-medium mb-1">{label}</div>
      {uniq.slice(0, 6).map(r => (
        <div key={r.name} className="flex items-center gap-2">
          <span className="inline-block w-2 h-2 rounded" style={{ background: r.color }} />
          <span className="opacity-80">{r.name}</span>
          <span className="ml-auto font-medium">{fmtEUR(r.value)}</span>
        </div>
      ))}
      {uniq.length > 6 && <div className="mt-1 text-[10px] text-muted-foreground">(+{uniq.length - 6} more…)</div>}
    </div>
  )
}
