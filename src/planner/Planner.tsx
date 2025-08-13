import React, { useMemo, useState, useEffect } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from '@/components/ui/select'
import { Download } from 'lucide-react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, ReferenceLine, PieChart, Pie, Cell } from 'recharts'
import { syncGoalsIntoPlanned, isOnTrack as goalIsOnTrack, requiredMonthly as goalRequiredMonthly, estimateEta as goalEstimateEta, clampBorrowAmount } from '@/lib/goals'
import type { Planned as GoalPlanned, Goal as GoalModel } from '@/lib/goals'

// The user's provided Planner code with minimal adjustments to imports and icons.
// Note: Lucide icons Settings, Plus, Trash2 aren't used here to keep footprint small; swap or add as needed.

// --- Utilities ---
const startDefault = new Date('2025-08-08T00:00:00')
const endDefault = new Date('2026-08-31T00:00:00')

function fmtEUR(n:number){
  return new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 }).format(n)
}
function iso(d: Date){ return d.toISOString().slice(0,10) }
function addDays(d: Date, n: number){ const x = new Date(d); x.setDate(x.getDate()+n); return x }
function addMonths(d: Date, n: number){ const x = new Date(d); x.setMonth(x.getMonth()+n); return x }
function endOfMonth(d: Date){ const x = new Date(d); x.setMonth(x.getMonth()+1, 0); x.setHours(0,0,0,0); return x }
function lastBusinessDay(d: Date){ const eom = endOfMonth(d); const x = new Date(eom); while (x.getDay()===0 || x.getDay()===6){ x.setDate(x.getDate()-1)} return x }

// Basic CSV builder (escaped + robust newlines)
function buildCsv(rows: any[]): string {
  if (!rows || rows.length === 0) return ''
  const safe = (v:any) => {
    const s = String(v ?? '')
    if (s.includes('"') || s.includes(',') || s.includes('\n')) {
      return '"' + s.replace(/"/g, '""') + '"'
    }
    return s
  }
  const header = Object.keys(rows[0]).join(',')
  const body = rows.map(r => Object.values(r).map(safe).join(',')).join('\n')
  return header + '\n' + body
}

// --- Types ---
type AccountId = 'personal' | 'shared' | 'invest' | 'dr_flights' | 'dr_resort' | 'dr_car' | 'dr_excursions' | 'ski_fund'

type ScenarioSet = { bear:number; base:number; bull:number }

type Recurrence = {
  kind: 'none' | 'weekly' | 'monthly_fixed' | 'monthly_eom' | 'monthly_lbd'
  dayOfWeek?: number
  day?: number
  until?: string
}

type Planned = {
  id: string
  active: boolean
  type: 'income' | 'expense' | 'transfer'
  amount: number
  from?: AccountId
  to?: AccountId
  account?: AccountId
  label: string
  start: string
  recurrence: Recurrence
}

type OneOff = {
  id: string
  date: string
  type: 'income' | 'expense' | 'transfer'
  amount: number
  from?: AccountId
  to?: AccountId
  account?: AccountId
  label: string
}

type AccountsMap = Record<AccountId, number>

type SettingsState = {
  overdraftLimit: number
  guardrailFloor: number
  autoProtectFloor: boolean
  stagger: boolean
  wantsDay: number
  etfDay: number
  travelDay: number
  alloc: { ai:number; tech:number; global:number }
  returns: { ai: ScenarioSet; tech: ScenarioSet; global: ScenarioSet }
}

// --- Defaults from plan ---
const defaultAccounts: AccountsMap = {
  personal: 0,
  shared: 0,
  invest: 0,
  dr_flights: 0,
  dr_resort: 0,
  dr_car: 0,
  dr_excursions: 0,
  ski_fund: 0,
}

const defaultSettings: SettingsState = {
  overdraftLimit: -2000,
  guardrailFloor: -1200,
  autoProtectFloor: true,
  stagger: true,
  wantsDay: 27,
  etfDay: 27,
  travelDay: 29,
  alloc: { ai: 40, tech: 30, global: 30 },
  returns: {
    ai:     { bear: -0.25, base: 0.12, bull: 0.25 },
    tech:   { bear: -0.15, base: 0.08, bull: 0.18 },
    global: { bear: -0.10, base: 0.06, bull: 0.12 },
  },
}

const defaultPlanned: Planned[] = [
  { id: 'salary', active: true, type: 'income', amount: 5130, account: 'personal', label: 'Salary (net)', start: '2025-08-25', recurrence: { kind: 'monthly_fixed', day: 25 } },
  { id: 'user2shared', active: true, type: 'transfer', amount: 2500, from: 'personal', to: 'shared', label: 'Transfer to Shared', start: '2025-08-26', recurrence: { kind: 'monthly_fixed', day: 26 } },
  { id: 'justyna2shared', active: true, type: 'income', amount: 2500, account: 'shared', label: 'Justyna → Shared (LBD)', start: '2025-08-30', recurrence: { kind: 'monthly_lbd' } },
  { id: 'subs', active: true, type: 'expense', amount: 34.98, account: 'personal', label: 'Spotify+PayPal', start: '2025-08-18', recurrence: { kind: 'monthly_fixed', day: 18 } },
  { id: 'health', active: true, type: 'expense', amount: 166, account: 'personal', label: 'Health insurance', start: '2025-08-31', recurrence: { kind: 'monthly_eom' } },
  { id: 'wants', active: true, type: 'expense', amount: 330, account: 'personal', label: 'Wants (monthly)', start: '2025-08-27', recurrence: { kind: 'monthly_fixed', day: 27 } },
  { id: 'groceries', active: true, type: 'expense', amount: 175, account: 'personal', label: 'Groceries (weekly)', start: '2025-08-10', recurrence: { kind: 'weekly', dayOfWeek: 0 } },
  { id: 'mortgage', active: true, type: 'expense', amount: 2190, account: 'shared', label: 'Mortgage', start: '2025-09-01', recurrence: { kind: 'monthly_fixed', day: 1 } },
  { id: 'internet', active: true, type: 'expense', amount: 56, account: 'shared', label: 'Internet (KPN)', start: '2025-08-05', recurrence: { kind: 'monthly_fixed', day: 5 } },
  { id: 'loan', active: true, type: 'expense', amount: 514.06, account: 'shared', label: 'Loan (EOM)', start: '2025-08-31', recurrence: { kind: 'monthly_eom' } },
  { id: 'childcare', active: true, type: 'expense', amount: 2227.16, account: 'shared', label: 'Childcare (29th)', start: '2025-08-29', recurrence: { kind: 'monthly_fixed', day: 29 } },
  { id: 'etfAug', active: true, type: 'transfer', amount: 800, from: 'personal', to: 'invest', label: 'ETF buy', start: '2025-08-27', recurrence: { kind: 'none' } },
  { id: 'etfSep', active: true, type: 'transfer', amount: 500, from: 'personal', to: 'invest', label: 'ETF buy', start: '2025-09-27', recurrence: { kind: 'monthly_fixed', day: 27, until: '2025-10-27' } },
  { id: 'etfOct', active: true, type: 'transfer', amount: 500, from: 'personal', to: 'invest', label: 'ETF buy', start: '2025-10-27', recurrence: { kind: 'none' } },
  { id: 'etfNov', active: true, type: 'transfer', amount: 300, from: 'personal', to: 'invest', label: 'ETF buy (trimmed)', start: '2025-11-27', recurrence: { kind: 'none' } },
  { id: 'etfDec', active: true, type: 'transfer', amount: 500, from: 'personal', to: 'invest', label: 'ETF buy', start: '2025-12-27', recurrence: { kind: 'monthly_fixed', day: 27, until: '2026-02-27' } },
  { id: 'etfMar', active: true, type: 'transfer', amount: 1000, from: 'personal', to: 'invest', label: 'ETF buy', start: '2026-03-27', recurrence: { kind: 'none' } },
  { id: 'dr_flights1', active: true, type: 'transfer', amount: 300, from: 'personal', to: 'dr_flights', label: 'Save: DR Flights', start: '2025-08-27', recurrence: { kind: 'none' } },
  { id: 'dr_flights2', active: true, type: 'transfer', amount: 1100, from: 'personal', to: 'dr_flights', label: 'Save: DR Flights', start: '2025-09-27', recurrence: { kind: 'none' } },
  { id: 'dr_flights3', active: true, type: 'transfer', amount: 600, from: 'personal', to: 'dr_flights', label: 'Save: DR Flights', start: '2025-10-27', recurrence: { kind: 'none' } },
  { id: 'dr_resort1', active: true, type: 'transfer', amount: 350, from: 'personal', to: 'dr_resort', label: 'Save: DR Resort', start: '2025-10-27', recurrence: { kind: 'none' } },
  { id: 'dr_resort2', active: true, type: 'transfer', amount: 350, from: 'personal', to: 'dr_resort', label: 'Save: DR Resort', start: '2025-11-27', recurrence: { kind: 'none' } },
  { id: 'dr_car1', active: true, type: 'transfer', amount: 250, from: 'personal', to: 'dr_car', label: 'Save: DR Car', start: '2025-11-27', recurrence: { kind: 'none' } },
  { id: 'dr_car2', active: true, type: 'transfer', amount: 250, from: 'personal', to: 'dr_car', label: 'Save: DR Car', start: '2025-12-27', recurrence: { kind: 'none' } },
  { id: 'dr_exc1', active: true, type: 'transfer', amount: 150, from: 'personal', to: 'dr_excursions', label: 'Save: DR Excursions', start: '2025-11-27', recurrence: { kind: 'none' } },
  { id: 'dr_exc2', active: true, type: 'transfer', amount: 150, from: 'personal', to: 'dr_excursions', label: 'Save: DR Excursions', start: '2025-12-27', recurrence: { kind: 'none' } },
  { id: 'ski1', active: true, type: 'transfer', amount: 400, from: 'personal', to: 'ski_fund', label: 'Save: Ski Fund', start: '2025-10-27', recurrence: { kind: 'none' } },
  { id: 'ski2', active: true, type: 'transfer', amount: 400, from: 'personal', to: 'ski_fund', label: 'Save: Ski Fund', start: '2025-11-27', recurrence: { kind: 'none' } },
  { id: 'ski3', active: true, type: 'transfer', amount: 400, from: 'personal', to: 'ski_fund', label: 'Save: Ski Fund', start: '2025-12-27', recurrence: { kind: 'none' } },
  { id: 'ski4', active: true, type: 'transfer', amount: 500, from: 'personal', to: 'ski_fund', label: 'Save: Ski Fund', start: '2026-01-27', recurrence: { kind: 'none' } },
  { id: 'ski5', active: true, type: 'transfer', amount: 400, from: 'personal', to: 'ski_fund', label: 'Save: Ski Fund', start: '2026-02-27', recurrence: { kind: 'none' } },
  { id: 'cc', active: true, type: 'expense', amount: 324, account: 'personal', label: 'Credit Card payoff', start: '2025-09-04', recurrence: { kind: 'none' } },
]

function ensureSettings(raw:any): SettingsState {
  const d = defaultSettings
  const s = raw ?? {}
  return {
    overdraftLimit: typeof s.overdraftLimit === 'number' ? s.overdraftLimit : d.overdraftLimit,
    guardrailFloor: typeof s.guardrailFloor === 'number' ? s.guardrailFloor : d.guardrailFloor,
  autoProtectFloor: typeof s.autoProtectFloor === 'boolean' ? s.autoProtectFloor : d.autoProtectFloor,
    stagger: typeof s.stagger === 'boolean' ? s.stagger : d.stagger,
    wantsDay: typeof s.wantsDay === 'number' ? s.wantsDay : d.wantsDay,
    etfDay: typeof s.etfDay === 'number' ? s.etfDay : d.etfDay,
    travelDay: typeof s.travelDay === 'number' ? s.travelDay : d.travelDay,
    alloc: {
      ai: typeof s?.alloc?.ai === 'number' ? s.alloc.ai : d.alloc.ai,
      tech: typeof s?.alloc?.tech === 'number' ? s.alloc.tech : d.alloc.tech,
      global: typeof s?.alloc?.global === 'number' ? s.alloc.global : d.alloc.global,
    },
    returns: {
      ai: {
        bear: typeof s?.returns?.ai?.bear === 'number' ? s.returns.ai.bear : d.returns.ai.bear,
        base: typeof s?.returns?.ai?.base === 'number' ? s.returns.ai.base : d.returns.ai.base,
        bull: typeof s?.returns?.ai?.bull === 'number' ? s.returns.ai.bull : d.returns.ai.bull,
      },
      tech: {
        bear: typeof s?.returns?.tech?.bear === 'number' ? s.returns.tech.bear : d.returns.tech.bear,
        base: typeof s?.returns?.tech?.base === 'number' ? s.returns.tech.base : d.returns.tech.base,
        bull: typeof s?.returns?.tech?.bull === 'number' ? s.returns.tech.bull : d.returns.tech.bull,
      },
      global: {
        bear: typeof s?.returns?.global?.bear === 'number' ? s.returns.global.bear : d.returns.global.bear,
        base: typeof s?.returns?.global?.base === 'number' ? s.returns.global.base : d.returns.global.base,
        bull: typeof s?.returns?.global?.bull === 'number' ? s.returns.global.bull : d.returns.global.bull,
      },
    },
  }
}

function sanitizePlanned(list:any[]): Planned[] {
  const arr = Array.isArray(list) ? list : []
  return arr.map((p:any)=> ({
    id: String(p.id ?? `pl-${Date.now()}`),
    active: typeof p.active === 'boolean' ? p.active : true,
    type: (p.type === 'income' || p.type === 'expense' || p.type === 'transfer') ? p.type : 'expense',
    amount: Number(p.amount ?? 0),
    from: p.from, to: p.to, account: p.account,
    label: String(p.label ?? 'Planned'),
    start: String(p.start ?? iso(new Date())),
    recurrence: p.recurrence && typeof p.recurrence.kind === 'string' ? p.recurrence : { kind: 'none' },
  }))
}

function monthDate(year:number, month:number, day:number){
  return new Date(year, month, day, 0, 0, 0, 0)
}

function dailyFactor(annual:number){ return Math.pow(1 + annual, 1/365) }

function computeProfitSeries(
  days: {date:string}[],
  etfInflowsByDate: Record<string, number>,
  alloc: { ai:number; tech:number; global:number },
  returns: { ai: ScenarioSet; tech: ScenarioSet; global: ScenarioSet }
){
  const keys = ['ai','tech','global'] as const
  const totalAlloc = Math.max(alloc.ai + alloc.tech + alloc.global, 1)
  const af = { ai: alloc.ai/totalAlloc, tech: alloc.tech/totalAlloc, global: alloc.global/totalAlloc } as const
  const value:any = { ai:{bear:0,base:0,bull:0}, tech:{bear:0,base:0,bull:0}, global:{bear:0,base:0,bull:0} }
  const contrib:any = { ai:0, tech:0, global:0 }
  const f:any = {
    ai: { bear: dailyFactor(returns.ai.bear), base: dailyFactor(returns.ai.base), bull: dailyFactor(returns.ai.bull) },
    tech: { bear: dailyFactor(returns.tech.bear), base: dailyFactor(returns.tech.base), bull: dailyFactor(returns.tech.bull) },
    global: { bear: dailyFactor(returns.global.bear), base: dailyFactor(returns.global.base), bull: dailyFactor(returns.global.bull) },
  }
  const out: Record<string, any> = {}
  for (const d of days){
    for (const k of keys){
      value[k].bear *= f[k].bear
      value[k].base *= f[k].base
      value[k].bull *= f[k].bull
    }
    const inflow = etfInflowsByDate[d.date] || 0
    if (inflow>0){
      const aiAmt = inflow * af.ai; const techAmt = inflow * af.tech; const glAmt = inflow * af.global
      contrib.ai += aiAmt; contrib.tech += techAmt; contrib.global += glAmt
      value.ai.bear += aiAmt; value.ai.base += aiAmt; value.ai.bull += aiAmt
      value.tech.bear += techAmt; value.tech.base += techAmt; value.tech.bull += techAmt
      value.global.bear += glAmt; value.global.base += glAmt; value.global.bull += glAmt
    }
    out[d.date] = {
      ai_bear_profit: value.ai.bear - contrib.ai,
      ai_base_profit: value.ai.base - contrib.ai,
      ai_bull_profit: value.ai.bull - contrib.ai,
      tech_bear_profit: value.tech.bear - contrib.tech,
      tech_base_profit: value.tech.base - contrib.tech,
      tech_bull_profit: value.tech.bull - contrib.tech,
      global_bear_profit: value.global.bear - contrib.global,
      global_base_profit: value.global.base - contrib.global,
      global_bull_profit: value.global.bull - contrib.global,
    }
  }
  return out
}

function expandPlanned(p: Planned, start: Date, end: Date, settings: SettingsState): OneOff[] {
  if (!p.active) return []
  const out: OneOff[] = []
  const rec = p.recurrence ?? { kind: 'none' as const }
  const until = rec.until ? new Date(rec.until) : end
  const startOfWindow = new Date(start)
  startOfWindow.setHours(0,0,0,0)

  const push = (d: Date) => {
    if (d < start || d > end) return
    out.push({ id: `${p.id}-${iso(d)}`, date: iso(d), type: p.type, amount: p.amount, from: p.from, to: p.to, account: p.account, label: p.label })
  }

  const classify = (pl: Planned) => ({
    isETF: pl.type === 'transfer' && pl.to === 'invest',
    isTravel: pl.type === 'transfer' && ['dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'].includes(pl.to as string),
    isWants: /^Wants/.test(pl.label)
  })

  const applyStagger = (d: Date) => {
    if (!settings.stagger) return d
    const { isETF, isTravel, isWants } = classify(p)
    const mm = d.getMonth()
    const yy = d.getFullYear()
    if (isETF) return monthDate(yy, mm, settings.etfDay)
    if (isTravel) return monthDate(yy, mm, settings.travelDay)
    if (isWants) return monthDate(yy, mm, settings.wantsDay)
    return d
  }

  switch (rec.kind) {
    case 'none': {
      let d = new Date(p.start)
      d = applyStagger(d)
      push(d)
      return out
    }
    case 'weekly': {
      let d = new Date(Math.max(new Date(p.start).getTime(), start.getTime()))
      const wantDow = rec.dayOfWeek ?? 0
      while (d.getDay() !== wantDow) d = addDays(d, 1)
      while (d <= until) { push(d); d = addDays(d, 7) }
      return out
    }
    case 'monthly_fixed': {
      let iter = new Date(startOfWindow); iter.setDate(1)
      while (iter <= until) {
        const d = new Date(iter.getFullYear(), iter.getMonth(), rec.day || 1)
        push(applyStagger(d))
        iter.setMonth(iter.getMonth()+1, 1)
      }
      return out
    }
    case 'monthly_eom': {
      let iter = new Date(startOfWindow); iter.setDate(1)
      while (iter <= until) { const d = endOfMonth(iter); push(d); iter.setMonth(iter.getMonth()+1, 1) }
      return out
    }
    case 'monthly_lbd': {
      let iter = new Date(startOfWindow); iter.setDate(1)
      while (iter <= until) { const d = lastBusinessDay(iter); push(d); iter.setMonth(iter.getMonth()+1, 1) }
      return out
    }
  }
}

const COLORS = {
  ai: { base: '#7e22ce', bull: '#a855f7', bear: '#581c87' },
  tech: { base: '#2563eb', bull: '#60a5fa', bear: '#1e3a8a' },
  global: { base: '#16a34a', bull: '#86efac', bear: '#14532d' },
  investBase: '#1f2937',
  investBull: '#374151',
  investBear: '#9ca3af',
} as const

const PIE_COLORS: Record<string, string> = {
  personal: '#0ea5e9', // sky-500
  shared: '#f59e0b',   // amber-500
  invest: '#16a34a',   // green-600
  dr_flights: '#ef4444', // red-500
  dr_resort: '#8b5cf6',  // violet-500
  dr_car: '#f97316',     // orange-500
  dr_excursions: '#22c55e', // green-500
  ski_fund: '#06b6d4',   // cyan-500
}

function simulate(accounts: AccountsMap, planned: Planned[], oneOffs: OneOff[], start: Date, end: Date, settings: SettingsState){
  const balances: AccountsMap = JSON.parse(JSON.stringify(accounts))
  const txs: OneOff[] = []
  planned.forEach(p => txs.push(...expandPlanned(p, start, end, settings)))
  txs.push(...oneOffs)
  txs.sort((a,b)=> a.date.localeCompare(b.date))

  const days: any[] = []
  const etfInflowsByDate: Record<string, number> = {}

  let i = 0; let cursor = new Date(start)
  while (cursor <= end){
    const dayIso = iso(cursor)
    while (i < txs.length && txs[i].date === dayIso){
      const t = txs[i]
      const isETF = t.type === 'transfer' && t.from === 'personal' && t.to === 'invest'
      if (isETF) {
        const planAmt = t.amount
        const headroom = balances.personal - settings.guardrailFloor
        const actual = Math.max(0, Math.min(planAmt, headroom))
        if (actual > 0){
          balances.personal -= actual; balances.invest += actual
          etfInflowsByDate[dayIso] = (etfInflowsByDate[dayIso] || 0) + actual
        }
      } else if (t.type === 'income' && t.account){
        balances[t.account] += t.amount
      } else if (t.type === 'expense' && t.account){
        balances[t.account] -= t.amount
      } else if (t.type === 'transfer' && t.from && t.to){
        balances[t.from] -= t.amount; balances[t.to] += t.amount
      }
      i++
    }
    // Auto-protect: if personal falls below overdraft, top-up from shared when enabled
    if (settings.autoProtectFloor && balances.personal < settings.overdraftLimit){
      const needed = settings.overdraftLimit - balances.personal + 100 // small buffer
      const canMove = Math.max(0, Math.min(needed, balances.shared))
      if (canMove > 0){
        balances.shared -= canMove
        balances.personal += canMove
      }
    }
    days.push({ date: dayIso, ...balances })
    cursor = addDays(cursor, 1)
  }
  return { days, txs, etfInflowsByDate }
}

export default function Planner(){
  const [start, setStart] = useState<string>(iso(startDefault))
  const [end, setEnd] = useState<string>(iso(endDefault))

  // v2 migration: run once per session to map legacy keys to tacp.v2.*
  useEffect(()=>{
    try{
      if (!localStorage.getItem('tacp.v2.migratedAt')){
        const v1Accounts = localStorage.getItem('planner_accounts_v2') || localStorage.getItem('planner_accounts')
        const v1Planned = localStorage.getItem('planner_planned')
        const v1Settings = localStorage.getItem('planner_settings')
        if (v1Accounts) localStorage.setItem('tacp.v2.accounts', v1Accounts)
        if (v1Planned) localStorage.setItem('tacp.v2.planned', v1Planned)
        if (v1Settings) localStorage.setItem('tacp.v2.settings', v1Settings)
        // Map known destination accounts into initial goals as a convenience
        const accs = v1Accounts ? JSON.parse(v1Accounts) : {}
        const seedGoals = [
          { id:'g-dr-flights', name:'DR Flights', accountId:'dr_flights', targetAmount: 2500 },
          { id:'g-dr-resort', name:'DR Resort', accountId:'dr_resort', targetAmount: 1200 },
          { id:'g-dr-car', name:'DR Car', accountId:'dr_car', targetAmount: 700 },
          { id:'g-dr-exc', name:'DR Excursions', accountId:'dr_excursions', targetAmount: 600 },
          { id:'g-ski', name:'Ski Fund', accountId:'ski_fund', targetAmount: 2000 },
        ].map(g=> ({ id:g.id, name:g.name, targetAmount:g.targetAmount, startingBalance: Number(accs[g.accountId]||0), priority:3, accountId: g.accountId as any, allowBorrowFrom: true }))
        if (!localStorage.getItem('tacp.v2.goals')) localStorage.setItem('tacp.v2.goals', JSON.stringify(seedGoals))
        localStorage.setItem('tacp.v2.migratedAt', new Date().toISOString())
      }
    }catch{}
  }, [])

  const [accounts, setAccounts] = useState<AccountsMap>(()=>{
    const savedV2 = localStorage.getItem('tacp.v2.accounts')
    if (savedV2) return JSON.parse(savedV2)
    const saved = localStorage.getItem('planner_accounts_v2')
    return saved ? JSON.parse(saved) : defaultAccounts
  })
  const [planned, setPlanned] = useState<Planned[]>(()=>{
    const savedV2 = localStorage.getItem('tacp.v2.planned')
    if (savedV2) try{ return sanitizePlanned(JSON.parse(savedV2)) }catch{}
    const saved = localStorage.getItem('planner_planned')
    try{ return sanitizePlanned(saved ? JSON.parse(saved) : defaultPlanned) } catch{ return sanitizePlanned(defaultPlanned) }
  })
  const [oneOffs, setOneOffs] = useState<OneOff[]>(()=>{
    const saved = localStorage.getItem('planner_oneoffs')
    return saved ? JSON.parse(saved) : []
  })
  const [settings, setSettings] = useState<SettingsState>(()=>{
    const saved = localStorage.getItem('planner_settings')
    try{ return ensureSettings(saved ? JSON.parse(saved) : defaultSettings) } catch{ return ensureSettings(defaultSettings) }
  })
  const [showCats, setShowCats] = useState(()=>{
    const saved = localStorage.getItem('planner_showCats')
    return saved ? JSON.parse(saved) : { ai:true, tech:true, global:true }
  })
  const [showScens, setShowScens] = useState(()=>{
    const saved = localStorage.getItem('planner_showScens')
    return saved ? JSON.parse(saved) : { bear:false, base:true, bull:true }
  })
  const [showInvestScens, setShowInvestScens] = useState(()=>{
    const saved = localStorage.getItem('planner_showInvestScens')
    return saved ? JSON.parse(saved) : { bear:false, base:false, bull:false }
  })
  const [showProfitTooltip, setShowProfitTooltip] = useState(()=>{
    const saved = localStorage.getItem('planner_showProfitTooltip')
    return saved ? JSON.parse(saved) : false
  })
  const [priorities, setPriorities] = useState<{ reduceWants:boolean; smoothEOM:boolean; keepETF:boolean }>(()=>{
    const saved = localStorage.getItem('planner_priorities')
    return saved ? JSON.parse(saved) : { reduceWants: true, smoothEOM: true, keepETF: true }
  })
  const [llmProposals, setLlmProposals] = useState<any[] | null>(null)
  const [llmSummary, setLlmSummary] = useState<string>('')
  const [applyPreview, setApplyPreview] = useState<boolean>(false)
  const [safetyPlan, setSafetyPlan] = useState<{ summary:string; rationale:string; actions:any[] }|null>(null)
  const [planPreview, setPlanPreview] = useState<boolean>(false)
  const exportPlanJson = () => {
    const backup = {
      version: 'tacp.v2',
      exportedAt: new Date().toISOString(),
      accounts,
      planned: sanitizePlanned(planned),
      oneOffs,
      settings: ensureSettings(settings),
      goals: goals || [],
    }
    const json = '\uFEFF' + JSON.stringify(backup, null, 2)
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const dt = new Date().toISOString().slice(0,10)
    a.href = url; a.download = `cashflow-plan-${dt}.json`; a.click()
    URL.revokeObjectURL(url)
    fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'plan_backup_downloaded' })}).catch(()=>{})
  }
  const restorePlanFromFile = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'application/json,.json'
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return
      const reader = new FileReader()
      reader.onload = () => {
        try{
          const parsed = JSON.parse(String(reader.result||'{}')) || {}
          // permissive shape support
          const nextAccounts = parsed.accounts ?? accounts
          const nextPlanned = parsed.planned ? sanitizePlanned(parsed.planned) : planned
          const nextOneOffs = Array.isArray(parsed.oneOffs) ? parsed.oneOffs : oneOffs
          const nextSettings = parsed.settings ? ensureSettings(parsed.settings) : settings
          const nextGoals = Array.isArray(parsed.goals) ? parsed.goals : goals
          setAccounts(nextAccounts)
          setPlanned(nextPlanned)
          setOneOffs(nextOneOffs)
          setSettings(nextSettings)
          try{
            localStorage.setItem('tacp.v2.goals', JSON.stringify(nextGoals))
            setGoals(nextGoals)
          }catch{}
          fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'plan_backup_restored', planned: nextPlanned.length, oneOffs: nextOneOffs.length })}).catch(()=>{})
          alert('Plan restored successfully.')
        }catch(err){
          alert('Failed to restore: invalid JSON file.')
        }
      }
      reader.readAsText(file)
    }
    input.click()
  }

  // UI simplification states
  const [panel, setPanel] = useState<'balances'|'oneoff'|'recurring'|'goals'>('balances')
  const [showLegend, setShowLegend] = useState<boolean>(false)
  const [plannedQuery, setPlannedQuery] = useState<string>('')
  const [plannedActiveOnly, setPlannedActiveOnly] = useState<boolean>(false)
  const [mainTab, setMainTab] = useState<'safety'|'editor'|'settings'|'planned'|'snapshot'>((()=>{
    const t = sessionStorage.getItem('planner.initialTab') as any
    return t === 'planned' ? 'planned' : t === 'settings' ? 'settings' : 'safety'
  })())
  const [chartTab, setChartTab] = useState<'projection'|'balances'|'allocation'>('projection')
  const [editPlanned, setEditPlanned] = useState<Planned|null>(null)

  // goals state (read-only here; editing is on Goals page)
  const [goals, setGoals] = useState<any[]>(()=>{
    try{ return JSON.parse(localStorage.getItem('tacp.v2.goals')||'[]') }catch{ return [] }
  })
  useEffect(()=>{
    const id = setInterval(()=>{
      try{ setGoals(JSON.parse(localStorage.getItem('tacp.v2.goals')||'[]')) }catch{}
    }, 1500)
    return ()=> clearInterval(id)
  }, [])

  // persist v2 keys alongside legacy for one session
  useEffect(()=>{ localStorage.setItem('tacp.v2.accounts', JSON.stringify(accounts)); localStorage.setItem('planner_accounts_v2', JSON.stringify(accounts)) }, [accounts])
  useEffect(()=>{ localStorage.setItem('tacp.v2.planned', JSON.stringify(sanitizePlanned(planned))); localStorage.setItem('planner_planned', JSON.stringify(sanitizePlanned(planned))) }, [planned])
  useEffect(()=>{ /* settings set below already targets legacy; mirror to v2 in that effect */ }, [])

  // derive planned with goals auto-contributions injected
  useEffect(()=>{
    try{
      const adaptedPlanned = sanitizePlanned(planned) as unknown as GoalPlanned[]
      const adaptedGoals = (goals||[]) as unknown as GoalModel[]
      const next = syncGoalsIntoPlanned(adaptedPlanned, adaptedGoals, start) as unknown as Planned[]
       if (JSON.stringify(next) !== JSON.stringify(planned)){
         setPlanned(next)
       }
     }catch{}
   // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [JSON.stringify(goals), start])

  // Load server-side config override if present
  useEffect(()=>{
    fetch('/api/config/planner_settings').then(r=>r.json()).then((res)=>{
      if (res && res.value){
        setSettings((s)=> ensureSettings({ ...s, ...res.value }))
      }
    }).catch(()=>{})
    fetch('/api/config/planner_ui_defaults').then(r=>r.json()).then((res)=>{
      if (res && res.value){
        const v = res.value || {}
        if (v.showCats) setShowCats((s)=> ({ ...s, ...v.showCats }))
        if (v.showScens) setShowScens((s)=> ({ ...s, ...v.showScens }))
        if (v.showInvestScens) setShowInvestScens((s)=> ({ ...s, ...v.showInvestScens }))
        if (typeof v.showProfitTooltip === 'boolean') setShowProfitTooltip(v.showProfitTooltip)
      }
    }).catch(()=>{})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(()=>{ localStorage.setItem('planner_accounts_v2', JSON.stringify(accounts)) }, [accounts])
  useEffect(()=>{ localStorage.setItem('planner_planned', JSON.stringify(sanitizePlanned(planned))) }, [planned])
  useEffect(()=>{ localStorage.setItem('planner_oneoffs', JSON.stringify(oneOffs)) }, [oneOffs])
  useEffect(()=>{ localStorage.setItem('planner_settings', JSON.stringify(ensureSettings(settings))); localStorage.setItem('tacp.v2.settings', JSON.stringify(ensureSettings(settings))) }, [settings])
  useEffect(()=>{ localStorage.setItem('planner_showCats', JSON.stringify(showCats)) }, [showCats])
  useEffect(()=>{ localStorage.setItem('planner_showScens', JSON.stringify(showScens)) }, [showScens])
  useEffect(()=>{ localStorage.setItem('planner_showInvestScens', JSON.stringify(showInvestScens)) }, [showInvestScens])
  useEffect(()=>{ localStorage.setItem('planner_showProfitTooltip', JSON.stringify(showProfitTooltip)) }, [showProfitTooltip])
  useEffect(()=>{ localStorage.setItem('planner_priorities', JSON.stringify(priorities)) }, [priorities])

  const projection = useMemo(()=> simulate(accounts, planned, oneOffs, new Date(start), new Date(end), settings), [accounts, planned, oneOffs, start, end, settings])

  const chartData = useMemo(()=>{
    const safeSettings = ensureSettings(settings)
    const profit = computeProfitSeries(projection.days, projection.etfInflowsByDate, safeSettings.alloc, safeSettings.returns)
    return projection.days.map(d=> {
      const p = profit[d.date] || {}
      const baseProfitSum = (p.ai_base_profit||0) + (p.tech_base_profit||0) + (p.global_base_profit||0)
      const bullProfitSum = (p.ai_bull_profit||0) + (p.tech_bull_profit||0) + (p.global_bull_profit||0)
      const bearProfitSum = (p.ai_bear_profit||0) + (p.tech_bear_profit||0) + (p.global_bear_profit||0)
      return { ...d, ...p, invest_base: d.invest + baseProfitSum, invest_bull: d.invest + bullProfitSum, invest_bear: d.invest + bearProfitSum }
    })
  }, [projection.days, projection.etfInflowsByDate, settings])

  const weekly = useMemo(()=>{
    const out: any[] = []
    const days = projection.days
    if (!days.length) return out
    for (let idx=0; idx<days.length; idx+=7){
      const weekStart = days[idx]
      const endIdx = Math.min(idx + 6, days.length-1)
      const weekEnd = days[endIdx]
      out.push({
        week: `${weekStart.date} → ${weekEnd.date}`,
        personalStart: weekStart.personal, personalEnd: weekEnd.personal,
        sharedStart: weekStart.shared, sharedEnd: weekEnd.shared,
        investEnd: weekEnd.invest,
      })
    }
    return out
  }, [projection.days])

  // Balances at the end date for the pie chart
  const endBalancesData = useMemo(()=>{
    const last = projection.days[projection.days.length - 1] as any
    if (!last) return [] as { key:string; name:string; value:number; color:string }[]
    const keys: AccountId[] = ['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund']
    const rows = keys.map((k)=> ({ key: k, name: k.replace(/_/g,' '), value: Math.max(0, Number(last[k]||0)), color: PIE_COLORS[k] || '#94a3b8' }))
    // Hide tiny/zero segments
    return rows.filter(r=> r.value > 0.01)
  }, [projection.days])
  const endTotal = useMemo(()=> endBalancesData.reduce((a,b)=> a + b.value, 0), [endBalancesData])

  // send lightweight telemetry on settings change and one-off additions
  useEffect(()=>{
    fetch('/api/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'settings_changed', settings })}).catch(()=>{})
  }, [settings])
  useEffect(()=>{
    fetch('/api/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'planned_changed', plannedCount: planned.length })}).catch(()=>{})
  }, [planned.length])
  useEffect(()=>{
    fetch('/api/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'date_range_changed', start, end })}).catch(()=>{})
  }, [start, end])
  useEffect(()=>{
    fetch('/api/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'ui_toggle', showCats, showScens, showInvestScens, showProfitTooltip })}).catch(()=>{})
  }, [showCats, showScens, showInvestScens, showProfitTooltip])

  // Post current risk zone for analysis
  useEffect(()=>{
    const minPersonal = Math.min(...projection.days.map((d:any)=>d.personal))
    const riskZone = minPersonal < settings.overdraftLimit ? 'overdraft' : minPersonal < settings.guardrailFloor ? 'guardrail' : 'ok'
    fetch('/api/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'risk_status', minPersonal, overdraftLimit: settings.overdraftLimit, guardrailFloor: settings.guardrailFloor, riskZone })}).catch(()=>{})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projection.days])

  function addOneOff(o: Partial<OneOff>){
    const id = `oo-${Date.now()}`
    setOneOffs(curr=>[...curr, { id, date: o.date!, type: o.type!, amount: Number(o.amount)||0, from: o.from as AccountId, to: o.to as AccountId, account: o.account as AccountId, label: o.label||'One‑off' }])
  fetch('/api/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'oneoff_added', o })}).catch(()=>{})
  }
  function addPlanned(p: Partial<Planned>){
    const id = `pl-${Date.now()}`
    setPlanned(curr=>[...sanitizePlanned(curr), { id, active: true, type: p.type!, amount: Number(p.amount)||0, from: p.from as AccountId, to: p.to as AccountId, account: p.account as AccountId, label: p.label || 'Planned', start: p.start || start, recurrence: p.recurrence || { kind: 'none' } }])
  fetch('/api/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'planned_added', p })}).catch(()=>{})
  }
  function removePlanned(id: string){ setPlanned(curr=>curr.filter(x=>x.id!==id)) }
  function removeOneOff(id: string){ setOneOffs(curr=>curr.filter(x=>x.id!==id)) }
  function resetAll(){ setAccounts(defaultAccounts); setPlanned(defaultPlanned); setOneOffs([]); setSettings(defaultSettings) }

  // KPI bar and banners
  const minPersonal = Math.min(...projection.days.map(d=>d.personal))
  const minDate = projection.days[projection.days.findIndex(d=>d.personal===minPersonal)]?.date
  const nextDip = minPersonal < settings.guardrailFloor ? minDate : null
  const goalsOnTrack = goals.filter((g:any)=>{
    try { return goalIsOnTrack(g, start, accounts) !== false } catch { return true }
  }).length
  const banner: { kind:'risk'|'ok'; text:string } | null = nextDip ? { kind:'risk', text:`Risk: projected dip on ${nextDip}` } : { kind:'ok', text:'All clear next 60 days' }
  const riskColor = minPersonal < settings.overdraftLimit ? 'text-red-600' : minPersonal < settings.guardrailFloor ? 'text-amber-600' : 'text-emerald-700'
  const showSafety = minPersonal < settings.overdraftLimit

  const allocSum = settings.alloc.ai + settings.alloc.tech + settings.alloc.global
  const allocWarn = allocSum !== 100 ? `Allocation totals ${allocSum}%.` : ''

  function applyPreset(name: 'minimal'|'investing'|'detailed'){
    if (name==='minimal'){
      setShowCats({ai:false, tech:false, global:false})
      setShowScens({bear:false, base:false, bull:false})
      setShowInvestScens({bear:false, base:false, bull:false})
    } else if (name==='investing'){
      setShowCats({ai:false, tech:false, global:false})
      setShowScens({bear:false, base:true, bull:true})
      setShowInvestScens({bear:false, base:true, bull:false})
    } else {
      setShowCats({ai:true, tech:true, global:true})
      setShowScens({bear:true, base:true, bull:true})
      setShowInvestScens({bear:true, base:true, bull:true})
    }
  fetch('/api/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'preset_applied', name })}).catch(()=>{})
  }

  return (
    <div className="min-h-screen bg-white text-gray-900 p-4 md:p-6 grid gap-6">
      <div className="sticky top-0 z-10 bg-white/90 backdrop-blur flex flex-col md:flex-row md:items-center md:justify-between gap-3 py-2 border-b">
        <h1 className="text-2xl font-semibold">Trip‑Aware Cashflow Planner</h1>
        <div className="flex flex-wrap items-center gap-2">
          {/* KPI bar */}
          <div className="hidden md:flex items-center gap-2 mr-3 text-xs">
            <Chip label={`Next dip: ${nextDip||'—'}`} tone={nextDip? 'warn':'ok'} />
            <Chip label={`Min personal: ${fmtEUR(minPersonal)} ${minDate? '('+minDate+')':''}`} tone={minPersonal<settings.overdraftLimit? 'risk' : minPersonal<settings.guardrailFloor? 'warn' : 'ok'} />
            {nextDip && <Button size="sm" onClick={()=> setMainTab('safety')}>Protect next dip</Button>}
          </div>
          {/* existing controls */}
          <Input type="date" value={start} onChange={e=>setStart(e.target.value)} className="w-36" />
          <Input type="date" value={end} onChange={e=>setEnd(e.target.value)} className="w-36" />
          <div className="flex items-center gap-1 text-xs">
            <span className="opacity-70">Range:</span>
            <Button size="sm" variant="outline" title="Set end to 3 months from start"
              onClick={()=>{ const s = new Date(start); const e = addMonths(s, 3); setEnd(iso(e)) }}>3m</Button>
            <Button size="sm" variant="outline" title="Set end to 6 months from start"
              onClick={()=>{ const s = new Date(start); const e = addMonths(s, 6); setEnd(iso(e)) }}>6m</Button>
            <Button size="sm" variant="outline" title="Set end to 12 months from start"
              onClick={()=>{ const s = new Date(start); const e = addMonths(s, 12); setEnd(iso(e)) }}>12m</Button>
          </div>
          <div className="hidden md:block w-px h-6 bg-gray-200 mx-1" />
          {/* Quick toggles in sticky header */}
          <div className="text-xs flex items-center gap-2" title="Invest growth overlays">
            <span className="opacity-70">Overlays:</span>
            <label className="flex items-center gap-1"><input type="checkbox" checked={showInvestScens.base} onChange={e=>setShowInvestScens(s=>({...s, base:e.target.checked}))}/> Base</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={showInvestScens.bull} onChange={e=>setShowInvestScens(s=>({...s, bull:e.target.checked}))}/> Bull</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={showInvestScens.bear} onChange={e=>setShowInvestScens(s=>({...s, bear:e.target.checked}))}/> Bear</label>
            <label className="flex items-center gap-1" title="Show legend under chart">
              <input type="checkbox" checked={showLegend} onChange={e=>setShowLegend(e.target.checked)} /> Legend
            </label>
            <label className="flex items-center gap-1" title="Show profit lines in tooltip">
              <input type="checkbox" checked={showProfitTooltip} onChange={e=>setShowProfitTooltip(e.target.checked)} /> Profits tooltip
            </label>
          </div>
          <ExportCSVButton rows={chartData} />
          <div className="hidden md:block w-px h-6 bg-gray-200 mx-1" />
          <Button variant="outline" onClick={resetAll}>Reset</Button>
          {/* Preset dropdown for fewer buttons */}
          <div className="flex items-center gap-2 text-xs">
            <span className="opacity-70">Preset:</span>
            <Select onValueChange={(v:any)=> applyPreset(v)}>
              <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="minimal">Minimal</SelectItem>
                <SelectItem value="investing">Investing</SelectItem>
                <SelectItem value="detailed">Detailed</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {banner && (
        <div className={`text-sm px-3 py-2 rounded-md ${banner.kind==='risk' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>{banner.text}</div>
      )}

      {/* Chart + Balances (responsive with tabs on mobile) */}
      <div className="grid grid-cols-1 gap-4">
        <Card>
          <CardContent className="p-4 space-y-3">
            {/* Mobile tabs */}
            <div className="md:hidden flex items-center gap-2">
              <Button size="sm" variant={chartTab==='projection'?'secondary':'outline'} onClick={()=> setChartTab('projection')}>Projection</Button>
              <Button size="sm" variant={chartTab==='balances'?'secondary':'outline'} onClick={()=> setChartTab('balances')}>Allocation</Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              {/* Projection (left) */}
              <div className={`${chartTab==='projection' ? 'block' : 'hidden'} md:block`}>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-xl font-semibold">Projection</h2>
                  <div className="flex items-center gap-3 flex-wrap" />
                </div>
                <div className="h-56 md:h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ left: 12, right: 12, top: 10, bottom: 10 }}>
                      <XAxis dataKey="date" hide/>
                      <YAxis />
                      <Tooltip content={<CompactTooltip includeProfits={showProfitTooltip} />} />
                      {showLegend && <Legend />}
                      <ReferenceLine y={settings.overdraftLimit} strokeDasharray="3 3" label="Overdraft" />
                      <ReferenceLine y={settings.guardrailFloor} strokeDasharray="3 3" label="Guardrail" />
                      <Line type="monotone" dataKey="personal" name="Personal" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="shared" name="Shared" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="invest" name="Invest (contrib only)" dot={false} strokeWidth={2} />
                      {showInvestScens.base && (
                        <Line type="monotone" dataKey="invest_base" name="Invest overlay (base)" dot={false} stroke={COLORS.investBase} strokeDasharray="4 2" strokeOpacity={0.7} />
                      )}
                      {showInvestScens.bull && (
                        <Line type="monotone" dataKey="invest_bull" name="Invest overlay (bull)" dot={false} stroke={COLORS.investBull} strokeOpacity={0.7} />
                      )}
                      {showInvestScens.bear && (
                        <Line type="monotone" dataKey="invest_bear" name="Invest overlay (bear)" dot={false} stroke={COLORS.investBear} strokeDasharray="6 3" strokeOpacity={0.7} />
                      )}
                      {showCats.ai && showScens.base && (
                        <Line type="monotone" dataKey="ai_base_profit" name="AI base profit" dot={false} stroke={COLORS.ai.base} />
                      )}
                      {showCats.ai && showScens.bull && (
                        <Line type="monotone" dataKey="ai_bull_profit" name="AI bull profit" dot={false} stroke={COLORS.ai.bull} />
                      )}
                      {showCats.ai && showScens.bear && (
                        <Line type="monotone" dataKey="ai_bear_profit" name="AI bear profit" dot={false} stroke={COLORS.ai.bear} strokeDasharray="6 3" />
                      )}
                      {showCats.tech && showScens.base && (
                        <Line type="monotone" dataKey="tech_base_profit" name="Tech base profit" dot={false} stroke={COLORS.tech.base} />
                      )}
                      {showCats.tech && showScens.bull && (
                        <Line type="monotone" dataKey="tech_bull_profit" name="Tech bull profit" dot={false} stroke={COLORS.tech.bull} />
                      )}
                      {showCats.tech && showScens.bear && (
                        <Line type="monotone" dataKey="tech_bear_profit" name="Tech bear profit" dot={false} stroke={COLORS.tech.bear} strokeDasharray="6 3" />
                      )}
                      {showCats.global && showScens.base && (
                        <Line type="monotone" dataKey="global_base_profit" name="Global base profit" dot={false} stroke={COLORS.global.base} />
                      )}
                      {showCats.global && showScens.bull && (
                        <Line type="monotone" dataKey="global_bull_profit" name="Global bull profit" dot={false} stroke={COLORS.global.bull} />
                      )}
                      {showCats.global && showScens.bear && (
                        <Line type="monotone" dataKey="global_bear_profit" name="Global bear profit" dot={false} stroke={COLORS.global.bear} strokeDasharray="6 3" />
                      )}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                {/* Removed footer labels under the chart per feedback */}
              </div>

              {/* Allocation (right) */}
              <div className={`${chartTab==='balances' ? 'block' : 'hidden'} md:block`}>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-xl font-semibold">Allocation</h2>
                </div>
                {/* existing donut renamed semantically */}
                <div className="h-56 md:h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={endBalancesData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={60}
                        outerRadius={90}
                        paddingAngle={1}
                        labelLine={false}
                        label={({ name, percent }: any) => `${name} ${(percent*100).toFixed(0)}%`}
                      >
                        {endBalancesData.map((entry, index) => (
                          <Cell key={`cell-${entry.key}-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v:any, n:any)=> [fmtEUR(Number(v)), n]} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 text-sm">Total: <span className="font-medium">{fmtEUR(endTotal)}</span></div>
                {/* Goal progress list based on projection and current date filter */}
                <div className="mt-3 space-y-2">
                  <div className="font-semibold text-sm">Goals</div>
                  {goals.map((g:any)=>{
                    const safeTarget = Number(g.targetAmount||0)
                    const hasTarget = safeTarget > 0
                    // Evaluate progress by the end of current filter or goal target, whichever comes first
                    const evalISO = (g.targetDate && new Date(g.targetDate) < new Date(end)) ? g.targetDate : end
                    const dayExact = projection.days.find((d:any)=> d.date === evalISO)
                    const dayNear = dayExact || [...projection.days].reverse().find((d:any)=> d.date <= evalISO) || projection.days[projection.days.length-1]
                    const predicted = Number(dayNear?.[g.accountId] ?? (accounts[g.accountId]||g.startingBalance||0))
                    const pctNum = hasTarget ? Math.min(100, Math.max(0, Math.round((predicted/Math.max(1, safeTarget))*100))) : 0
                    const pct = `${pctNum}%`
                    const barColor = hasTarget && predicted >= safeTarget && g.targetDate && (new Date(g.targetDate) <= new Date(end)) ? 'bg-emerald-600' : 'bg-blue-600'
                    const eta = (()=>{ try{ return goalEstimateEta(g, start, accounts) }catch{return null} })()
                    const rightText = g.targetDate
                      ? `By ${evalISO}: ${pct}`
                      : (eta ? `ETA ${eta}` : '')
                    return (
                      <div key={g.id} className="text-xs flex items-center gap-2">
                        <div className="w-28 truncate" title={g.name}>{g.name}</div>
                        <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden" title={`${pct} (${fmtEUR(predicted)} of ${fmtEUR(safeTarget)})`}>
                          <div className={`h-full ${barColor}`} style={{ width: pct }} />
                        </div>
                        <div className="w-32 text-right text-gray-600 truncate" title={rightText}>{rightText}</div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

  {/* Safety Advisor */}
        {/* Tabs below the chart */}
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {(['safety','editor','settings','planned','snapshot'] as const).map(t => (
                <Button key={t} size="sm" variant={mainTab===t?'secondary':'outline'} onClick={()=>{ setMainTab(t); fetch('/api/telemetry',{ method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'main_tab_changed', tab:t })}).catch(()=>{}) }}>
                  {t==='safety'?'Safety':t==='editor'?'Editor':t==='settings'?'Settings':t==='planned'?'Planned':'Weekly'}
                </Button>
              ))}
            </div>

            {/* SAFETY TAB */}
            {mainTab==='safety' && (
              <div className="space-y-2">
                <h3 className="font-semibold">Safety advisor</h3>
                {showSafety ? (
                  <>
                    <div className="text-sm text-red-700">Forecast dips below overdraft by {fmtEUR(settings.overdraftLimit - minPersonal)}.</div>
                    <div className="grid grid-cols-1 gap-2">
                      {!settings.stagger && (
                        <Button variant="outline" onClick={()=>{
                          setSettings(s=>ensureSettings({ ...s, stagger: true }))
                          fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'safety_fix_applied', fix:'enable_stagger' })}).catch(()=>{})
                        }}>Enable staggered debits</Button>
                      )}
                      <Button variant="outline" onClick={()=>{
                        const newGuard = Math.min(-500, settings.overdraftLimit + 500)
                        setSettings(s=>ensureSettings({ ...s, guardrailFloor: newGuard }))
                        fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'safety_fix_applied', fix:'raise_guardrail', value:newGuard })}).catch(()=>{})
                      }}>Raise guardrail to {fmtEUR(Math.min(-500, settings.overdraftLimit + 500))}</Button>
                      <Button onClick={()=>{
                        const deficit = (settings.overdraftLimit - minPersonal) + 200
                        const today = iso(new Date())
                        addOneOff({ date: today, type:'transfer', amount: Math.max(50, Math.round(deficit)), from:'shared', to:'personal', label:'Buffer top‑up' })
                        fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'safety_fix_applied', fix:'buffer_transfer', amount: Math.max(50, Math.round(deficit)) })}).catch(()=>{})
                      }}>Add buffer transfer from Shared → Personal</Button>
                      {/* Goal-aware options */}
                      <div className="mt-2 border-t pt-2">
                        <div className="font-medium text-sm mb-1">Goal-aware options</div>
                        <div className="grid gap-2">
                          {/* Borrow from goal within cap */}
                          {(goals as any[]).filter(g=> g.allowBorrowFrom).map((g:any)=>{
                            const deficit = (settings.overdraftLimit - minPersonal) + 200
                            const cap = clampBorrowAmount(g, accounts as any, Math.max(0, deficit))
                            if (cap <= 0) return null
                            return (
                              <div key={g.id} className="flex items-center gap-2 text-xs">
                                <div className="flex-1 truncate">Borrow from {g.name} (max {fmtEUR(cap)})</div>
                                <Button size="sm" variant="outline" onClick={()=>{
                                  const amt = Math.round(cap)
                                  if (amt<=0) return
                                  addOneOff({ date: iso(new Date()), type:'transfer', amount: amt, from: g.accountId as any, to: 'personal', label: `Borrow from goal: ${g.name}` })
                                  fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'safety_fix_applied', fix:'borrow_goal', goalId:g.id, amount: amt })}).catch(()=>{})
                                }}>Borrow</Button>
                              </div>
                            )
                          })}
                          {/* Pause auto-contributions this month */}
                          {planned.some(p=> String(p.id).startsWith('goal-auto-')) && (
                            <div className="flex items-center gap-2 text-xs">
                              <div className="flex-1">Pause goal auto‑contributions</div>
                              <Button size="sm" variant="outline" onClick={()=>{
                                setPlanned(curr=> curr.map(p=> String(p.id).startsWith('goal-auto-') ? { ...p, active: false } : p))
                                fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'safety_fix_applied', fix:'pause_goal_auto' })}).catch(()=>{})
                              }}>Pause</Button>
                            </div>
                          )}
                        </div>
                      </div>
                      <label className="text-xs flex items-center gap-2">
                        <input type="checkbox" checked={settings.autoProtectFloor} onChange={e=> setSettings(s=>ensureSettings({ ...s, autoProtectFloor: e.target.checked }))} /> Auto‑protect overdraft during simulation
                      </label>
                    </div>
                    <div className="text-xs text-gray-500">Quick actions to keep you above your floor. You can undo transfers in Planned.</div>
                  </>
                ) : (
                  <div className="text-sm text-emerald-700">Your plan stays above the overdraft and guardrail thresholds.</div>
                )}

                {/* LLM-driven recurring adjustments */}
                <div className="mt-2 border-t pt-2">
                  <div className="font-semibold mb-1">Recurring adjustments (AI)</div>
                  <div className="grid grid-cols-3 gap-2 text-xs mb-2">
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={priorities.reduceWants} onChange={e=> setPriorities(p=>({ ...p, reduceWants: e.target.checked }))} /> Reduce Wants
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={priorities.smoothEOM} onChange={e=> setPriorities(p=>({ ...p, smoothEOM: e.target.checked }))} /> Smooth EOM
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={priorities.keepETF} onChange={e=> setPriorities(p=>({ ...p, keepETF: e.target.checked }))} /> Keep ETF (prefer shift over cut)
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={async ()=>{
                      const risk = { minPersonal, overdraftLimit: settings.overdraftLimit, guardrailFloor: settings.guardrailFloor }
                      const resp = await fetch('/api/optimizer/recurring-adjustments', {
                        method:'POST', headers:{ 'Content-Type': 'application/json' },
                        body: JSON.stringify({ planned, settings, priorities, riskSummary: risk })
                      })
                      const js = await resp.json().catch(()=>null)
                      setLlmProposals(js?.proposals || [])
                      setLlmSummary(js?.summary || '')
                      setApplyPreview(true)
                      fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'recurring_llm_proposed', count: (js?.proposals||[]).length })}).catch(()=>{})
                    }}>Get proposals</Button>
                    <Button onClick={async ()=>{
                      const resp = await fetch('/api/optimizer/safety-plan', {
                        method:'POST', headers:{ 'Content-Type': 'application/json' },
                        body: JSON.stringify({ days: chartData.map(d=>({ date:d.date, personal:d.personal, shared:d.shared, invest:d.invest })), planned, settings, priorities })
                      })
                      const js = await resp.json().catch(()=>null)
                      setSafetyPlan(js || null)
                      setPlanPreview(true)
                      fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'safety_plan_generated', actions: js?.actions?.length||0 })}).catch(()=>{})
                    }}>Get safety plan</Button>
                    {applyPreview && (
                      <Button onClick={()=>{
                        setPlanned(curr=>{
                          let next = sanitizePlanned(curr)
                          for (const p of (llmProposals||[])){
                            if (p.action==='update' && p.id){
                              next = next.map(x=> x.id===p.id ? { ...x, amount: (p.changes?.amount ?? x.amount), recurrence: { ...x.recurrence, ...(p.changes?.recurrence||{}) }, active: typeof p.changes?.active==='boolean'? p.changes.active : x.active } : x)
                            } else if (p.action==='remove' && p.id){
                              next = next.filter(x=> x.id!==p.id)
                            } else if (p.action==='add'){
                              const id = `pl-${Date.now()}-${Math.random().toString(36).slice(2,7)}`
                              next = [...next, sanitizePlanned([{ id, active:true, type:'expense', amount: p.changes?.amount||0, account:'personal', label: p.label||'Planned', start: iso(new Date()), recurrence: p.changes?.recurrence || { kind:'none' } }])[0]]
                            }
                          }
                          return next
                        })
                        setApplyPreview(false)
                        fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'recurring_llm_applied' })}).catch(()=>{})
                      }}>Apply</Button>
                    )}
                    {applyPreview && (
                      <Button variant="outline" onClick={()=> setApplyPreview(false)}>Cancel</Button>
                    )}
                  </div>
                  {llmSummary && <div className="text-xs text-gray-600 mt-2">{llmSummary}</div>}
                  {Array.isArray(llmProposals) && llmProposals.length>0 && (
                    <div className="mt-2 border rounded text-xs divide-y">
                      {llmProposals.map((p:any, idx:number)=> (
                        <div key={idx} className="p-2 grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-3 font-medium truncate" title={p.label || p.id}>{p.label || p.id}</div>
                          <div className="col-span-2">{p.action}</div>
                          <div className="col-span-5 text-gray-600 truncate" title={JSON.stringify(p.changes||{})}>{p.reason || '—'}</div>
                          <div className="col-span-2 text-right">{p?.estimatedImpact?.minPersonalDelta ? `Δ min: ${fmtEUR(p.estimatedImpact.minPersonalDelta)}` : ''}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {planPreview && safetyPlan && (
                    <div className="mt-3 p-2 border rounded bg-white">
                      <div className="text-sm font-semibold mb-1">Safety plan (LLM)</div>
                      <div className="text-xs text-gray-700 mb-1">{safetyPlan.summary}</div>
                      <details className="text-xs mb-2"><summary className="cursor-pointer">Why</summary><div className="p-2 text-gray-600 whitespace-pre-wrap">{safetyPlan.rationale}</div></details>
                      <div className="text-xs border rounded divide-y">
                        {safetyPlan.actions.map((a:any, i:number)=> (
                          <div key={i} className="p-2 grid grid-cols-12 gap-2 items-center">
                            <div className="col-span-3 font-medium truncate">{a.kind}</div>
                            <div className="col-span-7 text-gray-600 truncate" title={JSON.stringify(a)}>{a.reason || ''}</div>
                            <div className="col-span-2 text-right">
                              <Button size="sm" variant="outline" onClick={()=>{
                                if (a.kind==='enable_stagger'){
                                  setSettings(s=>ensureSettings({ ...s, stagger: true }))
                                } else if (a.kind==='raise_guardrail' && typeof a.value==='number'){
                                  setSettings(s=>ensureSettings({ ...s, guardrailFloor: a.value }))
                                } else if (a.kind==='buffer_transfer' && typeof a.amount==='number'){
                                  addOneOff({ date: iso(new Date()), type:'transfer', amount: a.amount, from: (a.from as any)||'shared', to:(a.to as any)||'personal', label:'LLM buffer' })
                                } else if (a.kind==='recurring_update' && a.recurring){
                                  setPlanned(curr=> sanitizePlanned(curr).map(x=> x.id===a.recurring.id ? { ...x, amount: (a.recurring?.changes?.amount ?? x.amount), recurrence: { ...x.recurrence, ...(a.recurring?.changes?.recurrence||{}) }, active: typeof a.recurring?.changes?.active==='boolean'? a.recurring.changes.active : x.active } : x))
                                } else if (a.kind==='recurring_remove' && a.recurring?.id){
                                  setPlanned(curr=> sanitizePlanned(curr).filter(x=> x.id!==a.recurring.id))
                                } else if (a.kind==='recurring_add' && a.recurring){
                                  const id = `pl-${Date.now()}-${Math.random().toString(36).slice(2,7)}`
                                  const rec = a.recurring?.changes?.recurrence || { kind:'none' }
                                  setPlanned(curr=> [...sanitizePlanned(curr), sanitizePlanned([{ id, active:true, type:'expense', amount: a.recurring?.changes?.amount||0, account:'personal', label:a.recurring?.label||'Planned', start: iso(new Date()), recurrence: rec }])[0]])
                                } else if (a.kind==='recurring_pause' && a.recurring?.id){
                                  setPlanned(curr=> sanitizePlanned(curr).map(x=> x.id===a.recurring.id ? { ...x, active:false } : x))
                                }
                              }}>Apply</Button>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="flex gap-2 mt-2">
                        <Button size="sm" onClick={()=> setPlanPreview(false)}>Done</Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SETTINGS TAB */}
            {mainTab==='settings' && (
              <div className="space-y-3">
                <h3 className="font-semibold">Settings</h3>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Overdraft limit</Label>
                <Input type="number" value={settings.overdraftLimit} onChange={e=>setSettings(s=>ensureSettings({...s, overdraftLimit: Number(e.target.value)}))} />
              </div>
              <div>
                <Label>Guardrail floor</Label>
                <Input type="number" value={settings.guardrailFloor} onChange={e=>setSettings(s=>ensureSettings({...s, guardrailFloor: Number(e.target.value)}))} />
              </div>
              <div className="col-span-2">
                <Label className="mr-2" title="Automatically moves funds from Shared to Personal to avoid crossing overdraft during the projection">Auto‑protect overdraft</Label>
                <Button size="sm" variant={settings.autoProtectFloor?'secondary':'outline'} onClick={()=>setSettings(s=>ensureSettings({...s, autoProtectFloor: !s.autoProtectFloor}))}>{settings.autoProtectFloor?'On':'Off'}</Button>
              </div>
              <div className="col-span-2">
                <Label className="mr-2" title="Spreads recurring debits across different days to reduce end‑of‑month clustering">Stagger post‑salary debits</Label>
                <Button size="sm" variant={settings.stagger?'secondary':'outline'} onClick={()=>setSettings(s=>ensureSettings({...s, stagger: !s.stagger}))}>{settings.stagger?'On':'Off'}</Button>
                <div className="text-xs text-gray-500 mt-1">Helps avoid many expenses landing on the same day right after income.</div>
              </div>
            </div>
                <details className="mt-3">
              <summary className="cursor-pointer font-semibold">Advanced: portfolio & visibility</summary>
              <div className="mt-2">
                <h4 className="font-semibold">Portfolio split</h4>
                <div className="grid grid-cols-3 gap-2 items-end">
                  <div>
                    <Label>AI %</Label>
                    <Input type="number" value={settings.alloc.ai} onChange={e=>setSettings(s=>ensureSettings({...s, alloc:{...s.alloc, ai: Number(e.target.value)}}))} />
                  </div>
                  <div>
                    <Label>Tech %</Label>
                    <Input type="number" value={settings.alloc.tech} onChange={e=>setSettings(s=>ensureSettings({...s, alloc:{...s.alloc, tech: Number(e.target.value)}}))} />
                  </div>
                  <div>
                    <Label>Global %</Label>
                    <Input type="number" value={settings.alloc.global} onChange={e=>setSettings(s=>ensureSettings({...s, alloc:{...s.alloc, global: Number(e.target.value)}}))} />
                  </div>
                  {allocWarn && <div className="col-span-3 text-xs text-amber-600">{allocWarn} (we'll normalize to 100% automatically)</div>}
                </div>

                <h4 className="font-semibold mt-3">Return assumptions (annual)</h4>
                <div className="grid grid-cols-4 gap-2 text-sm">
                  <div className="font-medium">&nbsp;</div>
                  <div className="font-medium text-center">Bear</div>
                  <div className="font-medium text-center">Base</div>
                  <div className="font-medium text-center">Bull</div>

                  <div>AI</div>
                  <Input type="number" value={settings.returns.ai.bear*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, ai:{...s.returns.ai, bear: Number(e.target.value)/100}}}))} />
                  <Input type="number" value={settings.returns.ai.base*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, ai:{...s.returns.ai, base: Number(e.target.value)/100}}}))} />
                  <Input type="number" value={settings.returns.ai.bull*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, ai:{...s.returns.ai, bull: Number(e.target.value)/100}}}))} />

                  <div>Tech</div>
                  <Input type="number" value={settings.returns.tech.bear*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, tech:{...s.returns.tech, bear: Number(e.target.value)/100}}}))} />
                  <Input type="number" value={settings.returns.tech.base*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, tech:{...s.returns.tech, base: Number(e.target.value)/100}}}))} />
                  <Input type="number" value={settings.returns.tech.bull*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, tech:{...s.returns.tech, bull: Number(e.target.value)/100}}}))} />

                  <div>Global</div>
                  <Input type="number" value={settings.returns.global.bear*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, global:{...s.returns.global, bear: Number(e.target.value)/100}}}))} />
                  <Input type="number" value={settings.returns.global.base*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, global:{...s.returns.global, base: Number(e.target.value)/100}}}))} />
                  <Input type="number" value={settings.returns.global.bull*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, global:{...s.returns.global, bull: Number(e.target.value)/100}}}))} />
                </div>

                <h4 className="font-semibold mt-3">Visibility</h4>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={showCats.ai} onChange={e=>setShowCats(s=>({...s, ai:e.target.checked}))} /> AI
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={showScens.bear} onChange={e=>setShowScens(s=>({...s, bear:e.target.checked}))} /> Bear
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={showCats.tech} onChange={e=>setShowCats(s=>({...s, tech:e.target.checked}))} /> Tech
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={showScens.base} onChange={e=>setShowScens(s=>({...s, base:e.target.checked}))} /> Base
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={showCats.global} onChange={e=>setShowCats(s=>({...s, global:e.target.checked}))} /> Global
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={showScens.bull} onChange={e=>setShowScens(s=>({...s, bull:e.target.checked}))} /> Bull
                  </div>
                </div>
                <div className="text-xs text-gray-500 mt-1">Invest growth overlays are controlled from the chart header.</div>
              </div>
                </details>
                <div className="mt-4 border-t pt-3">
                  <h4 className="font-semibold">Backup & Restore</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center mt-2">
                    <div className="sm:col-span-2 text-sm text-gray-600">Download your plan as JSON or restore from a previous backup.</div>
                    <div className="flex gap-2 sm:justify-end">
                      <Button size="sm" variant="outline" onClick={exportPlanJson}>Download JSON</Button>
                      <Button size="sm" onClick={restorePlanFromFile}>Restore from JSON</Button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* EDITOR TAB */}
            {mainTab==='editor' && (
              <div className="space-y-3">
                <h3 className="font-semibold">Editor</h3>
            <div className="flex gap-2 text-sm">
              <Button size="sm" variant={panel==='balances'?'secondary':'outline'} onClick={()=>{ setPanel('balances'); fetch('/api/telemetry',{ method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'editor_panel_changed', panel:'balances' })}).catch(()=>{}) }}>Balances</Button>
              <Button size="sm" variant={panel==='oneoff'?'secondary':'outline'} onClick={()=>{ setPanel('oneoff'); fetch('/api/telemetry',{ method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'editor_panel_changed', panel:'oneoff' })}).catch(()=>{}) }}>One‑off</Button>
              <Button size="sm" variant={panel==='recurring'?'secondary':'outline'} onClick={()=>{ setPanel('recurring'); fetch('/api/telemetry',{ method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'editor_panel_changed', panel:'recurring' })}).catch(()=>{}) }}>Recurring</Button>
              <Button size="sm" variant={panel==='goals'?'secondary':'outline'} onClick={()=>{ setPanel('goals'); fetch('/api/telemetry',{ method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'editor_panel_changed', panel:'goals' })}).catch(()=>{}) }}>Goals</Button>
            </div>

            {panel==='balances' && (
              <div className="grid grid-cols-2 gap-2">
                {Object.keys(accounts).map((k)=> (
                  <div key={k}>
                    <Label className="capitalize">{k.replace(/_/g,' ')}</Label>
                    <Input type="number" value={(accounts as any)[k]}
                      onChange={e=> setAccounts(a=> ({ ...a, [k]: Number(e.target.value)||0 }))} />
                  </div>
                ))}
              </div>
            )}

            {panel==='oneoff' && (
              <div>
                <AddOneOffForm onAdd={(o)=> addOneOff(o)} />
              </div>
            )}

            {panel==='recurring' && (
              <div>
                <AddPlannedForm onAdd={(p)=> addPlanned(p)} />
              </div>
            )}
            {panel==='goals' && (
              <div>
                <GoalsEditor goals={goals as any[]} onChange={(next)=>{
                  try {
                    localStorage.setItem('tacp.v2.goals', JSON.stringify(next));
                    setGoals(next)
                  } catch {}
                }} accounts={accounts as any} />
              </div>
            )}
              </div>
            )}

            {/* PLANNED TAB */}
            {mainTab==='planned' && (
              <div className="">
                <h3 className="font-semibold mb-2">Planned items overview</h3>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <Input className="w-56" placeholder="Search label/account…" value={plannedQuery} onChange={e=>setPlannedQuery(e.target.value)} />
            <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={plannedActiveOnly} onChange={e=>setPlannedActiveOnly(e.target.checked)} /> Active only</label>
          </div>
          <div className="text-xs border rounded divide-y">
            {planned
              .filter(p=> !plannedActiveOnly || p.active)
              .filter(p=>{
                const q = plannedQuery.trim().toLowerCase()
                if (!q) return true
                const dest = p.account || (p.from && p.to ? `${p.from}→${p.to}` : '')
                return [p.label, p.type, String(p.amount), dest, recurrenceSummary(p)].some(x=> String(x).toLowerCase().includes(q))
              })
              .map((p)=> (
              <div key={p.id} className="p-2 grid grid-cols-12 gap-2 items-center">
                <div className="col-span-3 font-medium truncate" title={p.label}>{p.label}</div>
                <div className="col-span-2">{p.type} · €{p.amount}</div>
                <div className="col-span-3 text-gray-600">{recurrenceSummary(p)}</div>
                <div className="col-span-2 text-gray-600 truncate" title={p.account || (p.from && p.to ? `${p.from}→${p.to}` : '')}>
                  {p.account || (p.from && p.to ? `${p.from}→${p.to}` : '')}
                </div>
                <div className="col-span-2 flex gap-2 justify-end">
                  <Button size="sm" variant="outline" onClick={()=> setEditPlanned(p)}>Edit</Button>
                  <Button size="sm" variant={p.active?'secondary':'outline'} onClick={()=> setPlanned(curr=> curr.map(x=> x.id===p.id ? { ...x, active: !x.active } : x))}>{p.active?'Active':'Off'}</Button>
                  <Button size="sm" variant="outline" onClick={()=> removePlanned(p.id)}>Remove</Button>
                </div>
              </div>
            ))}
            {planned.length===0 && <div className="p-2 text-gray-500">No planned items yet.</div>}
          </div>
          {editPlanned && (
            <EditPlannedDialog
              item={editPlanned}
              onClose={()=> setEditPlanned(null)}
              onDelete={()=>{ removePlanned(editPlanned.id); setEditPlanned(null) }}
              onDuplicate={()=>{
                const base = editPlanned
                const id = `pl-${Date.now()}-${Math.random().toString(36).slice(2,7)}`
                const copy: Planned = { ...base, id, label: base.label + ' (copy)' }
                setPlanned(curr=> [...sanitizePlanned(curr), copy])
                fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'planned_duplicated', id: base.id })}).catch(()=>{})
                setEditPlanned(null)
              }}
              onSave={(updated)=>{
                setPlanned(curr=> sanitizePlanned(curr).map(x=> x.id===updated.id ? sanitizePlanned([updated])[0] : x))
                fetch('/api/telemetry', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ event:'planned_edited', id: updated.id })}).catch(()=>{})
                setEditPlanned(null)
              }}
            />
          )}
              </div>
            )}

            {/* SNAPSHOT TAB */}
            {mainTab==='snapshot' && (
              <div className="p-1">
                <div className="font-semibold mb-2">Weekly snapshot</div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-sm">
                  {weekly.map((w,i)=> (
                    <div key={i} className="border rounded p-2">
                      <div className="font-medium mb-1">{w.week}</div>
                      <div>Personal: {fmtEUR(w.personalStart)} → {fmtEUR(w.personalEnd)}</div>
                      <div>Shared: {fmtEUR(w.sharedStart)} → {fmtEUR(w.sharedEnd)}</div>
                      <div>Invest (end): {fmtEUR(w.investEnd)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            

          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function recurrenceSummary(p: Planned){
  const r = p.recurrence
  if (!r) return 'once'
  if (r.kind==='none') return `once on ${p.start}`
  if (r.kind==='weekly') return `weekly on ${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][r.dayOfWeek ?? 0]}`
  if (r.kind==='monthly_fixed') return `monthly on day ${r.day || 1}`
  if (r.kind==='monthly_eom') return 'monthly end of month'
  if (r.kind==='monthly_lbd') return 'monthly last business day'
  return r.kind
}

function EditPlannedDialog({ item, onSave, onClose, onDelete, onDuplicate }:{ item: Planned; onSave:(p:Planned)=>void; onClose:()=>void; onDelete:()=>void; onDuplicate:()=>void }){
  const [type, setType] = useState<Planned['type']>(item.type)
  const [label, setLabel] = useState<string>(item.label)
  const [amount, setAmount] = useState<number>(item.amount)
  const [start, setStart] = useState<string>(item.start)
  const [active, setActive] = useState<boolean>(item.active)
  const [account, setAccount] = useState<AccountId | undefined>(item.account)
  const [from, setFrom] = useState<AccountId | undefined>(item.from)
  const [to, setTo] = useState<AccountId | undefined>(item.to)
  const [recKind, setRecKind] = useState<Recurrence['kind']>(item.recurrence?.kind || 'none')
  const [dayOfWeek, setDayOfWeek] = useState<number>(item.recurrence?.dayOfWeek ?? 0)
  const [day, setDay] = useState<number>(item.recurrence?.day ?? 1)
  const [until, setUntil] = useState<string>(item.recurrence?.until || '')

  const accountsList: AccountId[] = ['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund']

  const save = () => {
    const rec: Recurrence = recKind==='weekly'
      ? { kind:'weekly', dayOfWeek }
      : recKind==='monthly_fixed' ? { kind:'monthly_fixed', day }
      : recKind==='none' ? { kind:'none' }
      : { kind: recKind }
    if (until) (rec as any).until = until
    const next: Planned = {
      id: item.id,
      active,
      type,
      amount: Number(amount)||0,
      label: label || 'Planned',
      start: start || item.start,
      recurrence: rec,
      // normalize account vs from/to
      account: type!=='transfer' ? (account as any) : undefined,
      from: type==='transfer' ? (from as any) : undefined,
      to: type==='transfer' ? (to as any) : undefined,
    }
    onSave(next)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <Card className="relative z-10 w-full max-w-xl rounded-2xl shadow-lg">
        <CardContent className="p-4 grid gap-3">
          <div className="flex items-center justify-between">
            <div className="font-semibold">Edit planned</div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={onDuplicate}>Duplicate</Button>
              <Button size="sm" variant="outline" onClick={onDelete}>Delete</Button>
              <Button size="sm" variant="outline" onClick={onClose}>Close</Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 items-end">
            <div>
              <Label>Label</Label>
              <Input value={label} onChange={e=>setLabel(e.target.value)} />
            </div>
            <div>
              <Label>Active</Label>
              <div>
                <Button size="sm" variant={active?'secondary':'outline'} onClick={()=> setActive(v=>!v)}>{active? 'On':'Off'}</Button>
              </div>
            </div>
            <div>
              <Label>Type</Label>
              <Select value={type} onValueChange={(v:any)=> setType(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="income">income</SelectItem>
                  <SelectItem value="expense">expense</SelectItem>
                  <SelectItem value="transfer">transfer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Amount</Label>
              <Input type="number" value={amount} onChange={e=>setAmount(Number(e.target.value)||0)} />
            </div>
            <div>
              <Label>Start</Label>
              <Input type="date" value={start} onChange={e=>setStart(e.target.value)} />
            </div>
          </div>
          {type!=='transfer' ? (
            <div>
              <Label>Account</Label>
              <Select value={account as any || 'personal'} onValueChange={(v:any)=> setAccount(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {accountsList.map(a=> (<SelectItem key={a} value={a}>{a}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>From</Label>
                <Select value={from as any || 'personal'} onValueChange={(v:any)=> setFrom(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {accountsList.map(a=> (<SelectItem key={a} value={a}>{a}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>To</Label>
                <Select value={to as any || 'shared'} onValueChange={(v:any)=> setTo(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {accountsList.map(a=> (<SelectItem key={a} value={a}>{a}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <div>
            <Label>Recurrence</Label>
            <Select value={recKind} onValueChange={(v:any)=> setRecKind(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">none</SelectItem>
                <SelectItem value="weekly">weekly</SelectItem>
                <SelectItem value="monthly_fixed">monthly (day)</SelectItem>
                <SelectItem value="monthly_eom">monthly (EOM)</SelectItem>
                <SelectItem value="monthly_lbd">monthly (last business day)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {recKind==='weekly' && (
            <div>
              <Label>Day of week</Label>
              <Select value={String(dayOfWeek)} onValueChange={(v:any)=> setDayOfWeek(Number(v))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {['0 Sun','1 Mon','2 Tue','3 Wed','4 Thu','5 Fri','6 Sat'].map(s=> (
                    <SelectItem key={s} value={s.split(' ')[0]}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {recKind==='monthly_fixed' && (
            <div>
              <Label>Day of month</Label>
              <Input type="number" value={day} onChange={e=>setDay(Number(e.target.value)||1)} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 items-end">
            <div>
              <Label>Until (optional)</Label>
              <Input type="date" value={until} onChange={e=>setUntil(e.target.value)} />
            </div>
            <div className="text-right">
              <Button onClick={save}>Save</Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function AddOneOffForm({ onAdd }:{ onAdd: (o: Partial<OneOff>)=>void }){
  const [date, setDate] = useState<string>(iso(new Date()))
  const [type, setType] = useState<'income'|'expense'|'transfer'>('expense')
  const [amount, setAmount] = useState<number>(0)
  const [label, setLabel] = useState<string>('One‑off')
  const [account, setAccount] = useState<AccountId>('personal')
  const [from, setFrom] = useState<AccountId>('personal')
  const [to, setTo] = useState<AccountId>('shared')
  return (
    <div className="grid gap-2">
      <h4 className="font-semibold mt-2">Add one‑off</h4>
      <div className="grid grid-cols-2 gap-2 items-end">
        <div>
          <Label>Date</Label>
          <Input type="date" value={date} onChange={e=>setDate(e.target.value)} />
        </div>
        <div>
          <Label>Type</Label>
          <Select value={type} onValueChange={(v:any)=> setType(v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="income">income</SelectItem>
              <SelectItem value="expense">expense</SelectItem>
              <SelectItem value="transfer">transfer</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Amount</Label>
          <Input type="number" value={amount} onChange={e=>setAmount(Number(e.target.value)||0)} />
        </div>
        <div>
          <Label>Label</Label>
          <Input value={label} onChange={e=>setLabel(e.target.value)} />
        </div>
        {type!=='transfer' ? (
          <div className="col-span-2">
            <Label>Account</Label>
            <Select value={account} onValueChange={(v:any)=> setAccount(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'] as AccountId[]).map(a=> (
                  <SelectItem key={a} value={a}>{a}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <>
            <div>
              <Label>From</Label>
              <Select value={from} onValueChange={(v:any)=> setFrom(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'] as AccountId[]).map(a=> (
                    <SelectItem key={a} value={a}>{a}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>To</Label>
              <Select value={to} onValueChange={(v:any)=> setTo(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'] as AccountId[]).map(a=> (
                    <SelectItem key={a} value={a}>{a}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        )}
      </div>
      <div>
        <Button onClick={()=>{
          if (!date || !amount) return
          if (type==='transfer') onAdd({ date, type, amount, from, to, label })
          else onAdd({ date, type, amount, account, label })
        }}>Add one‑off</Button>
      </div>
    </div>
  )
}

function AddPlannedForm({ onAdd }:{ onAdd: (p: Partial<Planned>)=>void }){
  const [start, setStart] = useState<string>(iso(new Date()))
  const [type, setType] = useState<'income'|'expense'|'transfer'>('expense')
  const [amount, setAmount] = useState<number>(0)
  const [label, setLabel] = useState<string>('Planned')
  const [account, setAccount] = useState<AccountId>('personal')
  const [from, setFrom] = useState<AccountId>('personal')
  const [to, setTo] = useState<AccountId>('shared')
  const [recKind, setRecKind] = useState<Recurrence['kind']>('monthly_fixed')
  const [dayOfWeek, setDayOfWeek] = useState<number>(0)
  const [day, setDay] = useState<number>(1)
  const [until, setUntil] = useState<string>('')
  return (
    <div className="grid gap-2">
      <h4 className="font-semibold mt-2">Add planned (recurring)</h4>
      <div className="grid grid-cols-2 gap-2 items-end">
        <div>
          <Label>Start</Label>
          <Input type="date" value={start} onChange={e=>setStart(e.target.value)} />
        </div>
        <div>
          <Label>Type</Label>
          <Select value={type} onValueChange={(v:any)=> setType(v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="income">income</SelectItem>
              <SelectItem value="expense">expense</SelectItem>
              <SelectItem value="transfer">transfer</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Amount</Label>
          <Input type="number" value={amount} onChange={e=>setAmount(Number(e.target.value)||0)} />
        </div>
        <div>
          <Label>Label</Label>
          <Input value={label} onChange={e=>setLabel(e.target.value)} />
        </div>
        {type!=='transfer' ? (
          <div className="col-span-2">
            <Label>Account</Label>
            <Select value={account} onValueChange={(v:any)=> setAccount(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'] as AccountId[]).map(a=> (
                  <SelectItem key={a} value={a}>{a}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <>
            <div>
              <Label>From</Label>
              <Select value={from} onValueChange={(v:any)=> setFrom(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'] as AccountId[]).map(a=> (
                    <SelectItem key={a} value={a}>{a}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>To</Label>
              <Select value={to} onValueChange={(v:any)=> setTo(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'] as AccountId[]).map(a=> (
                    <SelectItem key={a} value={a}>{a}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </>
        )}
        <div className="col-span-2">
          <Label>Recurrence</Label>
          <Select value={recKind} onValueChange={(v:any)=> setRecKind(v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">none</SelectItem>
              <SelectItem value="weekly">weekly</SelectItem>
              <SelectItem value="monthly_fixed">monthly (day)</SelectItem>
              <SelectItem value="monthly_eom">monthly (EOM)</SelectItem>
              <SelectItem value="monthly_lbd">monthly (last business day)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {recKind==='weekly' && (
          <div className="col-span-2">
            <Label>Day of week</Label>
            <Select value={String(dayOfWeek)} onValueChange={(v:any)=> setDayOfWeek(Number(v))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {['0 Sun','1 Mon','2 Tue','3 Wed','4 Thu','5 Fri','6 Sat'].map(s=> (
                  <SelectItem key={s} value={s.split(' ')[0]}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {recKind==='monthly_fixed' && (
          <div className="col-span-2">
            <Label>Day of month</Label>
            <Input type="number" value={day} onChange={e=>setDay(Number(e.target.value)||1)} />
          </div>
        )}
        <div className="col-span-2">
          <Label>Until (optional)</Label>
          <Input type="date" value={until} onChange={e=>setUntil(e.target.value)} />
        </div>
      </div>
      <div>
        <Button onClick={()=>{
          if (!start || !amount) return
          const rec: Recurrence = recKind==='weekly' ? { kind:'weekly', dayOfWeek } : recKind==='monthly_fixed' ? { kind:'monthly_fixed', day } : recKind==='none' ? { kind:'none' } : { kind: recKind }
          if (until) (rec as any).until = until
          if (type==='transfer') onAdd({ start, type, amount, from, to, label, recurrence: rec })
          else onAdd({ start, type, amount, account, label, recurrence: rec })
        }}>Add planned</Button>
      </div>
    </div>
  )
}

function ExportCSVButton({ rows }:{ rows:any[] }){
  return (
    <Button variant="outline" onClick={()=>{
      if (!rows || rows.length===0) return
      const csv = '\uFEFF' + buildCsv(rows)
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = 'projection.csv'; a.click()
      URL.revokeObjectURL(url)
  fetch('/api/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event: 'export_csv', rows: rows.length })}).catch(()=>{})
    }}><Download className="w-4 h-4 mr-2"/>Export CSV</Button>
  )
}

function CompactTooltip({ active, payload, label, includeProfits=false }: any){
  if (!active || !payload || payload.length===0) return null
  const rows = payload
    .filter((p:any)=> p && p.value != null && isFinite(p.value))
    .filter((p:any)=> includeProfits ? true : !(String(p.name).toLowerCase().includes('profit')))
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

function Chip({ label, tone }:{ label:string; tone:'risk'|'warn'|'ok'|'calm' }){
  const cls = tone==='risk' ? 'bg-red-50 text-red-700' : tone==='warn' ? 'bg-amber-50 text-amber-700' : tone==='ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-700'
  return <span className={`text-xs px-2 py-1 rounded-full ${cls}`}>{label}</span>
}

// --- Goals Editor Panel ---
type EditableGoal = {
  id: string
  name: string
  accountId: string
  startingBalance: number
  targetAmount: number
  targetDate?: string
  priority: 1|2|3|4|5
  autoContribution?: { amount: number; cadence: 'weekly'|'monthly'; day: number|'LBD' }
  allowBorrowFrom: boolean
  borrowLimitPct?: number
}

function GoalsEditor({ goals, onChange, accounts }:{ goals: EditableGoal[]; onChange: (g: EditableGoal[])=>void; accounts: Record<string, number> }){
  const [list, setList] = useState<EditableGoal[]>(()=> JSON.parse(JSON.stringify(goals||[])))

  useEffect(()=>{ setList(JSON.parse(JSON.stringify(goals||[]))) }, [JSON.stringify(goals)])

  const update = (id: string, patch: Partial<EditableGoal>) => setList(curr=> curr.map(g=> g.id===id ? { ...g, ...patch } : g))
  const remove = (id: string) => setList(curr=> curr.filter(g=> g.id!==id))
  const add = () => setList(curr=> [...curr, { id: 'g-'+Date.now(), name: 'New Goal', accountId: 'dr_flights', startingBalance: 0, targetAmount: 1000, priority: 3, allowBorrowFrom: true, autoContribution: { amount: 0, cadence: 'monthly', day: 27 } }])

  const save = () => {
    onChange(list)
  }

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between">
        <div className="font-semibold">Goals</div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={add}>Add goal</Button>
          <Button size="sm" onClick={save}>Save changes</Button>
        </div>
      </div>
      {list.length===0 && <div className="text-sm text-gray-500">No goals yet. Click Add goal to create one.</div>}
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {list.map((g)=>{
          const bal = typeof accounts[g.accountId]==='number' ? accounts[g.accountId] : g.startingBalance
          return (
            <Card key={g.id} className="rounded-2xl shadow-sm">
              <CardContent className="p-4 grid gap-3">
                <div className="flex items-center justify-between">
                  <div className="font-medium">{g.name || 'Goal'}</div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={()=> remove(g.id)}>Remove</Button>
                  </div>
                </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 items-end">
                  <div>
                    <Label>Name</Label>
          <Input className="w-full" value={g.name} onChange={e=> update(g.id, { name: e.target.value })} />
                  </div>
                  <div>
                    <Label>Account</Label>
          <Input className="w-full" value={g.accountId} onChange={e=> update(g.id, { accountId: e.target.value })} />
                  </div>
                  <div>
                    <Label>Starting balance</Label>
          <Input className="w-full" type="number" value={g.startingBalance} onChange={e=> update(g.id, { startingBalance: Number(e.target.value)||0 })} />
                  </div>
                  <div>
                    <Label>Priority (1-5)</Label>
          <Input className="w-full" type="number" value={g.priority} onChange={e=> update(g.id, { priority: Math.min(5, Math.max(1, Number(e.target.value)||3)) as any })} />
                  </div>
                </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 items-end">
                  <div>
                    <Label>Target amount</Label>
          <Input className="w-full" type="number" value={g.targetAmount} onChange={e=> update(g.id, { targetAmount: Number(e.target.value)||0 })} />
                  </div>
                  <div>
                    <Label>Target date (optional)</Label>
          <Input className="w-full" type="date" value={g.targetDate||''} onChange={e=> update(g.id, { targetDate: e.target.value||undefined })} />
                  </div>
                </div>
                <div>
                  <div className="font-medium text-sm">Auto‑contribution</div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 items-end">
                    <div>
                      <Label>Amount</Label>
            <Input className="w-full" type="number" value={g.autoContribution?.amount||0} onChange={e=> update(g.id, { autoContribution: { ...(g.autoContribution||{ cadence:'monthly', day:27, amount:0 }), amount: Number(e.target.value)||0 } })} />
                    </div>
                    <div>
                      <Label>Cadence</Label>
                      <Select value={g.autoContribution?.cadence||'monthly'} onValueChange={(v:any)=> update(g.id, { autoContribution: { ...(g.autoContribution||{ amount:0, day:27 }), cadence: v } })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="monthly">monthly</SelectItem>
                          <SelectItem value="weekly">weekly</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Day</Label>
            <Input className="w-full" value={String(g.autoContribution?.day ?? 27)} onChange={e=>{
                        const val = e.target.value
                        const day: any = val==='LBD' ? 'LBD' : Number(val)||27
                        update(g.id, { autoContribution: { ...(g.autoContribution||{ amount:0, cadence:'monthly' }), day } })
                      }} />
                    </div>
                  </div>
                </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 items-end">
                  <div className="col-span-2 flex items-center gap-2">
                    <Label className="mr-2">Allow borrow from this goal</Label>
                    <Button size="sm" variant={g.allowBorrowFrom?'secondary':'outline'} onClick={()=> update(g.id, { allowBorrowFrom: !g.allowBorrowFrom })}>{g.allowBorrowFrom? 'On':'Off'}</Button>
                  </div>
                  <div>
                    <Label>Borrow cap (%)</Label>
          <Input className="w-full" type="number" value={Math.round((g.borrowLimitPct ?? 0.3)*100)} onChange={e=> update(g.id, { borrowLimitPct: Math.max(0, Math.min(100, Number(e.target.value)||30))/100 })} />
                  </div>
                </div>
                <div className="text-xs text-gray-500">Live balance: {fmtEUR(bal)} · Editing here updates Goals instantly.</div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
