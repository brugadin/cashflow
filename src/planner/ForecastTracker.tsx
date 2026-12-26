import React,{useState} from 'react'
import {Button} from '@/components/ui/button'
import {AccuracyReport} from './AccuracyReport'
import {freeze,confirmWeek,postedCloses,readWeeks,type Week} from './accuracy'
import {localDay,niceDate,shift,cashKeys,type CashKey} from './payday'
import {fmtEUR} from './model'
import type {Plan} from './changes'

type Props={plan:Plan;today:string;history:unknown;disabled:boolean;onSave:(weeks:Week[])=>Promise<void>}
const field='w-full min-w-0 max-w-36 rounded border bg-white p-2 text-sm'
const valid=(s:string)=>s.trim()!==''&&Number.isFinite(+s)&&Math.abs(+s*100-Math.round(+s*100))<1e-6

function Actuals({week,account,plan,onConfirm,disabled}:{week:Week;account:CashKey;plan:Plan;onConfirm:(values:number[],changed:boolean)=>void;disabled:boolean}){
  const [values,setValues]=useState<string[]>(Array(7).fill(''))
  const [opening,setOpening]=useState('')
  const [checked,check]=useState(false)
  const [changed,setChanged]=useState(false)
  const fill=()=>{setValues(postedCloses(plan,week,account,+opening).map(String));check(false)}
  return <details className="space-y-2 border-t pt-2">
    <summary className="cursor-pointer font-semibold">Confirm {account} · {niceDate(week.start)} – {niceDate(shift(week.start,6))}</summary>
    <p>Enter the seven bank closing balances, or fill from postings using the confirmed opening balance. Check each date against the bank, including quiet days.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1">Opening balance (€)<input type="number" step="0.01" value={opening} className={field}
        onChange={e=>{setOpening(e.target.value);check(false)}}/></label>
      <Button variant="outline" disabled={!valid(opening)} onClick={fill}>Fill from postings</Button>
    </div>
    {values.map((v,i)=><label className="flex flex-wrap items-center justify-between gap-2" key={i}>
      <span>{niceDate(shift(week.start,i))} · forecast {fmtEUR(week.forecast[account][i])}</span>
      <input type="number" step="0.01" value={v} placeholder="Actual (€)" className={field}
        onChange={e=>{setValues(values.map((val,j)=>i===j?e.target.value:val));check(false)}}/>
    </label>)}
    <label className="block"><input type="checkbox" checked={changed} onChange={e=>setChanged(e.target.checked)}/> The plan changed during this week</label>
    <label className="block"><input type="checkbox" checked={checked} onChange={e=>check(e.target.checked)}/> I verified all seven closes against the bank. This locks the comparison.</label>
    <Button disabled={disabled||!checked||!values.every(valid)} onClick={()=>onConfirm(values.map(Number),changed)}>Confirm week</Button>
  </details>
}

export function Accuracy({plan,today,history,disabled,onSave}:Props) {
  const weeks=readWeeks(history)
  const last=weeks[weeks.length-1]
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const locked=disabled||busy
  async function save(change:()=>Week[]){
    setBusy(true)
    setNotice('')
    try{await onSave(change());setNotice('Saved and verified.')}
    catch(e){setNotice(e instanceof Error?e.message:'Save could not be verified.')}
    finally{setBusy(false)}
  }
  return <details className="min-w-0 space-y-3 rounded-xl border bg-white p-4 text-sm">
    <summary className="cursor-pointer text-base font-semibold">Forecast accuracy · {weeks.length} {weeks.length===1?'week':'weeks'} saved</summary>
    <p>Save the next seven days before they begin. After the week ends, confirm the actual daily balances for each account. Comparisons stay in your private plan.</p>
    {last&&shift(last.start,6)>today?<p>Next forecast available on {niceDate(shift(last.start,6))}.</p>:
    <Button disabled={locked} onClick={()=>save(()=>freeze(weeks,plan,localDay()))}>Save next 7 days</Button>}
    {notice&&<p role="status">{notice}</p>}
    {weeks.length>0&&<AccuracyReport weeks={weeks}/>}
    {weeks.slice().reverse().map(w=><div key={w.start} className="space-y-2">
      {shift(w.start,6)>=today?<p>Week of {niceDate(w.start)} · check results from {niceDate(shift(w.start,7))}.</p>:
        cashKeys.map(k=>w.actual?.[k]?<p key={k}>{niceDate(w.start)} · {k} low · forecast {fmtEUR(Math.min(...w.forecast[k]))} · actual {fmtEUR(Math.min(...w.actual[k]!))}</p>:
          <Actuals key={k} plan={plan} week={w} account={k} disabled={locked}
            onConfirm={(values,changed)=>save(()=>confirmWeek(weeks,w.start,k,values,today,changed))}/>)}
    </div>)}
  </details>
}
