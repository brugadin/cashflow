import React, { useMemo, useState } from 'react'
import {sendTelemetry} from './telemetry'
import { Button } from '@/components/ui/button'
import type { Plan } from './changes'
import { fmtEUR, isIsoDate } from './model'
import { niceDate, shift, type CashKey } from './payday'
import { choices, compare, type Scenario } from './scenario'

const field = 'mt-1 block w-full min-w-0 max-w-full rounded-md border border-slate-300 bg-white p-2 text-sm'
const kinds = { purchase: 'Make a purchase', income: 'Delay income', transfer: 'Move a transfer' } as const
type Props = { proposed?:string; plan: Plan; start: string; end: string; floor: number }

export function Scenarios({ proposed, plan, start, end, floor }: Props) {
  const [kind, setKind] = useState<Scenario['kind']>(proposed?'transfer':'purchase')
  const [account, setAccount] = useState<CashKey>('personal')
  const [amount, setAmount] = useState('')
  const [key, setKey] = useState(proposed||'')
  const [date, setDate] = useState<string>()
  const [preview, setPreview] = useState(!!proposed)
  const options = useMemo(() => kind === 'purchase' ? [] : choices(plan, start, end, kind), [plan, start, end, kind])
  const selected = key ? options.find(row => row.key === key) : options[0]
  const purchase = kind === 'purchase'
  const earliest = selected ? shift(selected.tx.date, 1) : start
  const latest = shift(end, 90)
  const when = date ?? (kind === 'transfer' ? shift(end, 2) : earliest)

  function reset(next: Scenario['kind']) {
    setKind(next)
    setPreview(false)
    setAccount('personal')
    setAmount('')
    setKey('')
    setDate(undefined)
  }

  const result = useMemo(() => {
    if (!preview) return
    try {
      if (!isIsoDate(when) || when < earliest || when > latest)
        throw Error('Choose a date between ' + niceDate(earliest) + ' and ' + niceDate(latest) + '.')
      let scenario: Scenario
      if (kind === 'purchase') scenario = { kind, account, amount: Number(amount), date: when }
      else if (selected) scenario = { kind, key: selected.key, date: when }
      else throw Error('Choose a scheduled entry to compare.')
      return { data: compare(plan, start, end, floor, scenario) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Check the values and try again.' }
    }
  }, [preview, when, earliest, latest, kind, selected, account, amount, plan, start, end, floor])
  const data = result?.data
  const recorded=React.useRef(false)
  React.useEffect(()=>{
    if(!preview) recorded.current=false
    if(data&&!recorded.current){
      recorded.current=true
      void sendTelemetry({event:'scenario_compared'})
    }
  },[preview,data])

  return <details open={proposed?true:undefined} id="payment-preview" className="min-w-0 rounded-lg border border-slate-200 bg-white text-sm [overflow-wrap:anywhere]">
    <summary className="cursor-pointer px-3 py-2.5 font-semibold">What if I change a payment?</summary>
    <div className="space-y-3 border-t p-3">
      <p className="text-xs text-slate-600">Try one change at a time. Your plan and bank payments stay unchanged.</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Scenario type">
        {(Object.keys(kinds) as Scenario['kind'][]).map(k =>
          <Button key={k} type="button" size="sm" variant={k === kind ? 'secondary' : 'outline'}
            aria-pressed={kind === k} onClick={() => k !== kind && reset(k)}>{kinds[k]}</Button>)}
      </div>
      <form className="space-y-3" noValidate onChange={() => setPreview(false)}
        onSubmit={e => { e.preventDefault(); setPreview(true) }}>
        <div className="grid min-w-0 gap-2 text-xs sm:grid-cols-3">
          {purchase ? <>
            <label className="min-w-0">Pay from
              <select className={field} value={account} onChange={e => setAccount(e.target.value as CashKey)}>
                <option value="personal">Personal</option><option value="shared">Shared</option>
              </select>
            </label>
            <label className="min-w-0">Purchase amount (€)
              <input className={field} type="number" step="0.01" min="0.01" inputMode="decimal" placeholder="0.00"
                value={amount} onChange={e => setAmount(e.target.value)} />
            </label>
          </> : options.length ? <label className="min-w-0 sm:col-span-2">Scheduled {kind}
            <select className={field} value={selected?.key ?? ''} onChange={e => { setKey(e.target.value); setDate(undefined) }}>
              {!selected && <option value="">Choose an entry</option>}
              {options.map(({ key, tx }) => <option key={key} value={key}>
                {niceDate(tx.date)} · {fmtEUR(tx.amount)} · {tx.label}
              </option>)}
            </select>
          </label> : <p className="sm:col-span-3">No scheduled {kind} available to move through {niceDate(shift(end, 1))}.</p>}
          {(purchase || selected) && <label className="min-w-0">{purchase ? 'Purchase date' : 'New date'}
            <input className={field} type="date" min={earliest} max={latest} value={when} onChange={e => setDate(e.target.value)} />
          </label>}
        </div>
        {selected && <p className="text-xs text-slate-600">{selected.tx.label} · {fmtEUR(selected.tx.amount)} · {niceDate(selected.tx.date)} · {
          kind === 'transfer' ? selected.tx.from + ' → ' + selected.tx.to : selected.tx.account}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!purchase && !selected}>Compare balances</Button>
          <Button type="button" variant="outline" onClick={() => reset('purchase')}>Reset</Button>
        </div>
      </form>
      {result?.error && <p role="alert" className="text-red-800">{result.error}</p>}
      {data && <section aria-label="Scenario comparison" aria-live="polite" className="space-y-2 border-t pt-3">
        <h4 className="font-semibold">Lowest closing balances · {niceDate(start)} – {niceDate(data.until)}</h4>
        <p className="text-xs text-slate-600">The gap shows how much more each account needs to keep a reserve of {fmtEUR(floor)}.</p>
        <div className="grid gap-2 md:grid-cols-2">
          {data.accounts.map(({ account, before, after }) => <article key={account}
            className={'min-w-0 rounded-lg p-3 ' + (after.cautiousGap ? 'bg-orange-50' : 'bg-teal-50')}>
            <h5 className="mb-2 font-semibold">{account === 'personal' ? 'Personal' : 'Shared'}</h5>
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              {[before, after].map((p, i) => <div key={i} className="space-y-1">
                <span>{i ? 'With change' : 'Current plan'}</span>
                <strong className="block text-base">{fmtEUR(p.amount)}</strong>
                <div>{niceDate(p.date)}</div>
                <div className={p.gap > 0 ? 'font-semibold text-red-800' : ''}>Gap {fmtEUR(p.gap)}</div>
                {p.cautiousGap > p.gap && <p>Including opening cash and excluding uncertain income, the gap is {fmtEUR(p.cautiousGap)}.</p>}
              </div>)}
            </div>
          </article>)}
        </div>
        {data.destination && <div className="space-y-1 rounded-lg bg-slate-50 p-3">
          <strong className="capitalize">{data.destination.key.replace(/_/g, ' ')} balance</strong>
          <p>Before the new transfer date · {niceDate(data.destination.date)} · {fmtEUR(data.destination.before)} → {fmtEUR(data.destination.after)}</p>
          <p>At the end of the preview · {niceDate(data.until)} · {fmtEUR(data.destination.finalBefore)} → {fmtEUR(data.destination.finalAfter)}</p>
        </div>}
      </section>}
    </div>
  </details>
}
