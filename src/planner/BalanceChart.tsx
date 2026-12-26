import React,{useEffect,useState} from 'react'
import {LineChart,ReferenceLine,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts'
import {fmtEUR} from './model'
import {sendTelemetry} from './telemetry'

type Day={date:string;[key:string]:any}
type Props={days:Day[];today:string;children:React.ReactNode}
type Point={activeLabel?:unknown;isTooltipActive?:boolean}

// Count an inspection once per browsing burst. Neither the date nor the
// amounts enter the event. Crossing the graph on the way to a tab is ignored.
export function dayChecks(record:()=>void){
  let timer:ReturnType<typeof setTimeout>|undefined
  let hover:string|undefined
  let lastCheck:number|undefined
  function cancel(){
    clearTimeout(timer)
    hover=undefined
  }
  function check(){
    const now=Date.now()
    const quiet=lastCheck===undefined||now-lastCheck>=10000
    lastCheck=now
    if(quiet)record()
  }
  function dwell(date?:string){
    if(date===hover) return
    cancel()
    if(date){
      hover=date
      timer=setTimeout(check,650)
    }
  }
  return {dwell,check,cancel}
}

export function BalanceChart({days,today,children}:Props){
  const [picked,pick]=useState('')
  const [activity]=useState(()=>dayChecks(()=>{void sendTelemetry({event:'balance_day_checked'})}))
  const first=days[0]?.date,last=days[days.length-1]?.date
  const byDate=React.useMemo(()=>new Map(days.map((d,i)=>[d.date,i])),[days])
  useEffect(()=>()=>activity.cancel(),[activity,first,last])
  if(!days.length)return null
  const i=byDate.get(picked)??byDate.get(today)??(today<first?0:days.length-1)
  const day=days[i]
  function point(p?:Point|null){
    const date=p?.activeLabel
    return p?.isTooltipActive!==false && typeof date==='string' && byDate.has(date)?date:undefined
  }
  function select(date?:string){
    if(!date||!byDate.has(date)) return
    activity.cancel()
    activity.check()
    pick(date)
  }
  function look(p?:Point|null){activity.dwell(point(p))}
  function pin(p?:Point|null){select(point(p))}
  return <section aria-label="Daily balance projection" className="min-w-0">
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <h2 className="text-xl font-semibold">Projection</h2>
      <span className="text-xs text-slate-600">Tap a point to keep the day selected</span>
    </div>
    <div className="h-56 md:h-80">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={days} margin={{left:12,right:12,top:10,bottom:10}}
          onMouseEnter={look} onMouseMove={look} onMouseLeave={activity.cancel}
          onClick={pin} onMouseUp={pin}>
          <XAxis dataKey="date" hide/>
          <YAxis />
          <Tooltip content={<CompactTooltip />}/>
          {children}
          <ReferenceLine x={day.date} stroke="#475569" strokeDasharray="4 3"/>
        </LineChart>
      </ResponsiveContainer>
    </div>
    <div className="grid min-w-0 gap-2 rounded-lg border bg-slate-50 p-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <label htmlFor="balance-day" className="text-xs font-medium text-slate-700">Closing balances</label>
        <div className="flex min-w-0 max-w-full items-center gap-1">
          <button type="button" aria-label="Previous day" className="h-9 w-9 rounded border bg-white text-lg disabled:opacity-40"
            disabled={i===0} onClick={()=>select(days[i-1]?.date)}>‹</button>
          <input type="date" id="balance-day" min={first} max={last} className="h-9 min-w-0 rounded border bg-white px-1 text-sm"
            value={day.date} onChange={e=>select(e.target.value)}/>
          <button type="button" aria-label="Next day" className="h-9 w-9 rounded border bg-white text-lg disabled:opacity-40"
            disabled={i===days.length-1} onClick={()=>select(days[i+1]?.date)}>›</button>
        </div>
      </div>
      <div aria-live="polite" aria-atomic="true" className="grid grid-cols-2 gap-2 tabular-nums [overflow-wrap:anywhere]">
        <span className="text-blue-800">Personal <b className="block sm:inline">{fmtEUR(day.personal??0)}</b></span>
        <span className="text-emerald-800">Shared <b className="block sm:inline">{fmtEUR(day.shared??0)}</b></span>
      </div>
    </div>
  </section>
}

function CompactTooltip({ active, payload, label }: any){
  if (!active || !payload || payload.length===0) return null
  const rows = payload
    .filter((p:any)=> p && p.value != null && isFinite(p.value))
    .filter((p:any)=> !(String(p.name).toLowerCase().includes('profit')))
    .map((p:any)=> ({ name: String(p.name), value: Number(p.value), color: p.stroke || '#000' }))
  const seen = new Set<string>()
  const uniq = rows.filter(r=>{ if (seen.has(r.name)) return false; seen.add(r.name); return true })
  uniq.sort((a,b)=> b.value - a.value)
  return (
    <div className="bg-white/95 backdrop-blur rounded-md shadow p-2 text-xs">
      <div className="font-medium mb-1">{label}</div>
      {uniq.slice(0,6).map(r=> (
        <div key={r.name} className="flex items-center gap-2">
          <span className="inline-block w-2 h-2 rounded" style={{ background: r.color }}/>
          <span className="opacity-80">{r.name}</span>
          <span className="ml-auto font-medium">{fmtEUR(r.value)}</span>
        </div>
      ))}
      {uniq.length>6 && <div className="mt-1 text-[10px] text-muted-foreground">(+{uniq.length-6} more…)</div>}
    </div>
  )
}
