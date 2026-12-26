import React, { useMemo, useState, useEffect, useCallback } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectItem } from '@/components/ui/select'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, PieChart, Pie, Cell, BarChart, Bar, Legend } from 'recharts'
import { syncGoalsIntoPlanned, isOnTrack as goalIsOnTrack } from '@/lib/goals'
import type { Planned as GoalPlanned, Goal as GoalModel } from '@/lib/goals'
import { usePersistedState, useSyncStatus } from '@/hooks/usePersistedState'
import {
  AccountId,
  AccountsMap,
  Planned,
  OneOff,
  SettingsState,
  defaultSettings,
  defaultPlanned,
  ensureSettings,
  sanitizePlanned,
  ensureAccountsForGoals,
  addMonths,
  iso,
  isIsoDate,
  getProjectionStartDate,
  fmtEUR,
  recurrenceSummary,
  Recurrence,
  monthDateRange,
  isCoreRequiredAccount,
  getDefaultAccountsForNewUser,
  ensureCoreAccounts,
} from '@/planner/model'
import { BulkReview } from './BulkReview'
import { Accuracy } from './ForecastTracker'
import type { Week } from './accuracy'
import { paydayWindow,localDay } from './payday'
import { Payday } from './PaydayPanel'
import type { Plan } from './changes'
import { RestoreReview } from './RestoreReview'
import { sameJSON } from '@/lib/equality'
import { getDataSync, type Snapshot } from '@/lib/dataSync'
import { CashSummary } from './CashSummary'
import { FundBudgets } from './FundBudgets'
import { Actual, bankHistoryStart, cents, euros, ledger, rangeFlow, status } from './ledger'
import { readBackup } from './backup'
import { simulate, expandPlanned, computeProfitSeries } from '@/planner/sim'
import { extractSimulationData } from '@/planner/simulation-extractor'
import { sendTelemetry, setAdminTelemetry } from '@/planner/telemetry'
import ChatComponent from '@/components/chat/ChatComponent'

// The user's provided Planner code with minimal adjustments to imports and icons.
// Note: Lucide icons Settings, Plus, Trash2 aren't used here to keep footprint small; swap or add as needed.

// --- Utilities ---
// Default filter window: today -> +3 months (previously was ~12 months fixed)
const localNow = new Date()
const today = new Date(Date.UTC(localNow.getFullYear(), localNow.getMonth(), localNow.getDate()))
const startDefault = today
const endDefault = addMonths(today, 3)

const deserializeBalanceStart = (value: unknown) => isIsoDate(value) ? value : iso(startDefault)


const COLORS = {
  ai: { base: '#7e22ce', bull: '#a855f7', bear: '#581c87' },
  tech: { base: '#2563eb', bull: '#60a5fa', bear: '#1e3a8a' },
  global: { base: '#16a34a', bull: '#86efac', bear: '#14532d' },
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

// simulate and computeProfitSeries now imported from '@/planner/sim'

// Helper function to get all dynamic accounts (API accounts + goal accounts)
function getAllDynamicAccounts(accounts: Record<string, number>, goals?: GoalModel[]): string[] {
  const baseAccounts = Object.keys(accounts || {})
  const goalAccounts = goals ? goals.map(g => g.accountId).filter((id): id is string => !!id) : []
  // Use Set to remove duplicates in case goal accounts overlap with base accounts
  return [...new Set([...baseAccounts, ...goalAccounts])]
}

export default function Planner(){
  const [day,setDay]=useState(localDay)
  useEffect(()=>{
    const refresh=()=>setDay(localDay())
    const timer=setInterval(refresh,30000)
    document.addEventListener('visibilitychange',refresh)
    window.addEventListener('focus',refresh)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('focus',refresh)}
  },[])

  // --- User identity (for personalized title) ---
  const [userName, setUserName] = useState<string | null>(null)
  const [userNameLoaded, setUserNameLoaded] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  
  useEffect(()=>{
    let cancelled = false
    async function loadUser(){
      try {
        const res = await fetch('/.auth/me', { credentials: 'include' })
        if (!res.ok) throw new Error('auth me not ok')
        const data = await res.json().catch(()=>null)
        // Support both object and array shapes
        const principal = Array.isArray(data) ? (data[0]?.clientPrincipal || data[0]) : (data?.clientPrincipal || data)
        const raw = principal?.userDetails || principal?.userPrincipalName || principal?.name
        // Roles detection (Azure Static Web Apps provides userRoles array)
        try {
          const roles: any = principal?.userRoles || []
          if (Array.isArray(roles) && roles.includes('authenticated') && roles.includes('administrator')) {
            if (!cancelled) setIsAdmin(true)
          }
        } catch { /* noop */ }
        
        if (raw && typeof raw === 'string') {
          let base = raw.trim()
          // If email, take part before @
            if (base.includes('@')) base = base.split('@')[0]
          // Replace separators with space & take first token for compactness
          base = base.replace(/[._-]+/g, ' ').split(' ')[0]
          // Capitalize
          if (base.length>0) base = base[0].toUpperCase() + base.slice(1)
          if (!cancelled) setUserName(base)
        }
      } catch {
        // Silent fallback (likely local dev or auth disabled)
      } finally {
        if (!cancelled) setUserNameLoaded(true)
      }
    }
    loadUser()
    return ()=>{ cancelled = true }
  }, [])

  const possessiveName = useMemo(()=>{
    if (!userName) return null
    const lower = userName.toLowerCase()
    // Prevent ultra long names from breaking layout
    const short = userName.length > 16 ? userName.slice(0,14) + '…' : userName
    return /s$/.test(lower) ? `${short}'` : `${short}'s`
  }, [userName])

  // Persisted simulation filter window (cross-device)
  // Stable memoized default to avoid re-instantiating the object each render (prevents
  // the persistence hook effect from re-running unnecessarily and causing flicker when
  // backend initially returns null).
  const dateRangeDefault = React.useMemo(()=> ({ start: iso(startDefault), end: iso(endDefault) }), [])
  const { data: dateRange, setData: setDateRange, isLoading: dateRangeLoading, error: dateRangeError, isOffline: dateRangeOffline } = usePersistedState<{ start:string; end:string }>(
    'date_range',
    dateRangeDefault
  )
  const start = isIsoDate(dateRange.start) ? dateRange.start : iso(startDefault)
  const end = isIsoDate(dateRange.end) && dateRange.end >= start ? dateRange.end : start
  const setStart = (v:string)=> isIsoDate(v) && setDateRange(dr=> ({ start: v, end: dr.end < v ? v : dr.end }))
  const setEnd = (v:string)=> isIsoDate(v) && setDateRange(dr=> ({ start: dr.start > v ? v : dr.start, end: v }))
  // Future views retain the balance anchor; earlier views include transactions before it.
  const { data: balancesStart, setData: setBalancesStart, isLoading: balancesStartLoading, error: balancesStartError, isOffline: balancesStartOffline } = usePersistedState<string>(
    'balances_start',
    iso(startDefault),
    deserializeBalanceStart,
    deserializeBalanceStart
  )

  // Stable defaults to prevent infinite loops in usePersistedState
  const emptyOneOffs = useMemo(() => [], [])
  const emptyGoals = useMemo(() => [], [])
  // Stable default accounts object to prevent infinite API calls - using getDefaultAccountsForNewUser() 
  // directly causes a new reference every render, which makes usePersistedState's effect refire repeatedly
  const defaultAccountsForNewUser = useMemo(() => getDefaultAccountsForNewUser(), [])
  
  // Stable empty array for budget actuals – using a raw [] literal causes a new
  // reference every render, which made usePersistedState's effect refire and
  // spam repeated GET /api/userdata/budget_actuals calls. Keep this memoized.
  const emptyBudgetActuals = useMemo(() => [], [])
  const defaultUiPrefs = useMemo(() => ({
    showCats: { ai: true, tech: true, global: true },
    showScens: { bear: false, base: true, bull: true }
  }), [])

  // Stable callbacks to prevent infinite loops in usePersistedState
  const serializePlanned = useCallback((data: any) => sanitizePlanned(data), [])
  const deserializePlanned = useCallback((data: any) => sanitizePlanned(data), [])

  // Use database-backed state instead of localStorage
  const { data: accounts, setData: setAccounts, isLoading: accountsLoading, error: accountsError, isOffline: accountsOffline } = usePersistedState<AccountsMap>(
    'accounts', 
    defaultAccountsForNewUser
  )

  const { data: planned, setData: setPlanned, isLoading: plannedLoading, error: plannedError, isOffline: plannedOffline } = usePersistedState<Planned[]>(
    'planned', 
    defaultPlanned, 
    serializePlanned,
    deserializePlanned
  )

  const { data: oneOffs, setData: setOneOffs, isLoading: oneOffsLoading, error: oneOffsError, isOffline: oneOffsOffline } = usePersistedState<OneOff[]>(
    'oneoffs', 
    emptyOneOffs
  )

  // Manual actuals are separate from imported bank entries.
  type BudgetActual = Actual
  const { data: budgetActuals, setData: setBudgetActuals, isLoading: budgetActualsLoading, error: budgetActualsError, isOffline: budgetActualsOffline } = usePersistedState<BudgetActual[]>(
    'budget_actuals',
    emptyBudgetActuals
  )

  const { data: goals, setData: setGoals, isLoading: goalsLoading, error: goalsError, isOffline: goalsOffline } = usePersistedState<any[]>(
    'goals', 
    emptyGoals
  )

  // UI preferences stored together
  const { data: uiPrefs, setData: setUiPrefs, isLoading: uiPrefsLoading, error: uiPrefsError, isOffline: uiPrefsOffline } = usePersistedState<{
    showCats: { ai: boolean; tech: boolean; global: boolean }
    forecastWeeks?:Week[]
    showScens: { bear: boolean; base: boolean; bull: boolean }
  }>('ui_preferences', defaultUiPrefs)

  // Sync status for UI feedback
  const { pendingCount, hasPendingSync, verified, reload } = useSyncStatus()

  // Ensure we always have core accounts, even if the API doesn't return them yet
  // Also migrate legacy hardcoded accounts for existing users
  const safeAccounts = useMemo(() => {
    let result = ensureCoreAccounts(accounts || {})
    
    // Migration: if user has legacy hardcoded accounts, make sure they're preserved
    // This helps users who had the old system with accounts like dr_flights, ski_fund, etc.
    const legacyAccounts = ['dr_flights', 'dr_resort', 'dr_car', 'dr_excursions', 'ski_fund']
    const hasAnyLegacyAccounts = legacyAccounts.some(id => accounts && id in accounts)
    
    // If this looks like a migrating user (has some legacy accounts), ensure all legacy accounts exist
    if (hasAnyLegacyAccounts && accounts) {
      legacyAccounts.forEach(id => {
        if (!(id in result)) {
          result[id] = 0 // Add missing legacy accounts with 0 balance
        }
      })
    }
    
    return result
  }, [accounts])
  
  // Memoized list of all dynamic accounts to prevent infinite loops
  const dynamicAccounts = useMemo(() => {
    const accountsToUse = accounts || defaultAccountsForNewUser
    return getAllDynamicAccounts(accountsToUse, goals)
  }, [accounts, goals])
  
  const showCats = uiPrefs.showCats || { ai: true, tech: true, global: true }
  const setShowCats = (value: any) => setUiPrefs(prev => ({ ...prev, showCats: typeof value === 'function' ? value(prev.showCats) : value }))
  const showScens = uiPrefs.showScens || { bear: false, base: true, bull: true }
  const setShowScens = (value: any) => setUiPrefs(prev => ({ ...prev, showScens: typeof value === 'function' ? value(prev.showScens) : value }))

  // Determine current preset based on showCats and showScens values
  const getCurrentPreset = (): 'minimal' | 'investing' | 'detailed' | '' => {
    const isMinimal = !showCats.ai && !showCats.tech && !showCats.global && !showScens.bear && !showScens.base && !showScens.bull
    const isInvesting = !showCats.ai && !showCats.tech && !showCats.global && !showScens.bear && showScens.base && showScens.bull
    const isDetailed = showCats.ai && showCats.tech && showCats.global && showScens.bear && showScens.base && showScens.bull
    
    if (isMinimal) return 'minimal'
    if (isInvesting) return 'investing' 
    if (isDetailed) return 'detailed'
    return ''
  }
  const currentPreset = getCurrentPreset()

  const [isInitialLoad, setIsInitialLoad] = useState(true)
  const [serverConfigLoaded, setServerConfigLoaded] = useState(false)
  const [serverConfigWritable, setServerConfigWritable] = useState(false)
  const settingsEdited = React.useRef(false)
  const [settings, setSettings] = useState<SettingsState>(()=> ensureSettings(defaultSettings))
  const exportPlanJson = () => {
    const backup = {
      version: 'tacp.v3',
      dateRange: { start, end }, balancesStart, budgetActuals, uiPrefs,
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
  sendTelemetry({ event:'plan_backup_downloaded' })
  }
  type Backup=ReturnType<typeof readBackup>
  const [incoming,setIncoming]=useState<Backup>()
  const [restoreStatus,setRestoreStatus]=useState('')
  const [rollback,setRollback]=useState<{before:Snapshot;settings:SettingsState;after:Snapshot}>()
  const current:Backup={accounts,planned,goals,oneOffs,settings,extra:{dateRange,balancesStart,budgetActuals,uiPrefs}}
  const stored=(b:Backup):Snapshot=>({
    accounts:b.accounts,planned:b.planned,goals:b.goals,oneoffs:b.oneOffs,
    ...(b.extra?{balances_start:b.extra.balancesStart,date_range:b.extra.dateRange,budget_actuals:b.extra.budgetActuals,ui_preferences:b.extra.uiPrefs}:{})
  })
  const live=stored(current)
  const canRollback=rollback && Object.keys(rollback.after).every(k=>sameJSON(live[k],rollback.after[k]))
  async function restore(){
    if(!incoming||planBlocked) throw Error('Wait for a fully synced plan before restoring.')
    const after=stored(incoming)
    if(sameJSON(after,stored({...current,extra:incoming.extra?current.extra:undefined})) && sameJSON(incoming.settings,settings)){
      setIncoming(undefined)
      setRestoreStatus('This backup already matches your plan.')
      return
    }
    const before=await getDataSync().commit(after)
    setRollback({before,after,settings})
    settingsEdited.current=false
    setSettings(incoming.settings)
    setIncoming(undefined)
    setRestoreStatus('Restore verified. You can undo here until another edit or reload.')
    sendTelemetry({ event:'plan_backup_restored',planned:incoming.planned.length,oneOffs:incoming.oneOffs.length })
  }
  async function undoRestore(){
    if(!rollback||!canRollback||planBlocked) return
    try {
      await getDataSync().commit(rollback.before)
      settingsEdited.current=false
      setSettings(rollback.settings)
      setRollback(undefined)
      setRestoreStatus('Previous plan restored and verified.')
    }catch(e){ setRestoreStatus(e instanceof Error?e.message:'Could not undo this restore.') }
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
          const next = readBackup(String(reader.result))
          next.planned=sanitizePlanned(syncGoalsIntoPlanned(next.planned as unknown as GoalPlanned[],next.goals,next.extra?.balancesStart??balancesStart))
          // Restoring a plan must not rewrite a forecast after its results are known.
          if(next.extra) next.extra.uiPrefs={...next.extra.uiPrefs,forecastWeeks:uiPrefs.forecastWeeks}
          setIncoming(next)
        }catch(err){
          alert('Invalid or conflicting backup. Check the file format and transaction IDs.')
        }
      }
      reader.readAsText(file)
    }
    input.click()
  }

  // UI simplification states
  const [panel, setPanel] = useState<'balances'|'settings'>('balances') // Planned sub-tab removed (handled by main Planned tab)
  const [showAddPlannedInline, setShowAddPlannedInline] = useState(false)
  const [plannedQuery, setPlannedQuery] = useState<string>('')
  const [plannedActiveOnly, setPlannedActiveOnly] = useState<boolean>(false)
  // Reordered main tabs: Budgets → Goals → Planned → Chat → Editor (per request)
  const [mainTab, setMainTab] = useState<'planned'|'budgets'|'goals'|'chat'|'editor'>(()=>{
    const t = sessionStorage.getItem('planner.initialTab') as any
    // Default now Budgets if no stored preference
    return t==='editor' ? 'editor' : t==='planned' ? 'planned' : t==='goals' ? 'goals' : t==='chat' ? 'chat' : 'budgets'
  })
  // Planned subtabs: Flow (analysis) & Edit (existing management UI)
  const [plannedSubTab, setPlannedSubTab] = useState<'flow'|'edit'>('flow')
  const [budgetMonth, setBudgetMonth] = useState(start.slice(0,7))
  useEffect(() => { setBudgetMonth(start.slice(0,7)) }, [start])
  const [chartTab, setChartTab] = useState<'projection'|'balances'|'allocation'>('projection')
  const [editPlanned, setEditPlanned] = useState<Planned|null>(null)

  // derive planned with goals auto-contributions injected
  const stableGoals = useMemo(() => goals, [JSON.stringify(goals)])
  useEffect(()=>{
    try{
      if (goalsLoading || plannedLoading || balancesStartLoading || goalsError || plannedError || balancesStartError) return
      const adaptedPlanned = sanitizePlanned(planned) as unknown as GoalPlanned[]
      const adaptedGoals = (stableGoals||[]) as unknown as GoalModel[]
      const next = syncGoalsIntoPlanned(adaptedPlanned, adaptedGoals, balancesStart) as unknown as Planned[]
       if (!sameJSON(sanitizePlanned(next),planned)){
         setPlanned(next)
       }
     }catch{}
   }, [stableGoals, balancesStart, goalsLoading, plannedLoading, balancesStartLoading, goalsError, plannedError, balancesStartError])

  // Global settings and telemetry belong to the administrator interface.
  useEffect(() => {
    setAdminTelemetry(isAdmin)
    return () => setAdminTelemetry(false)
  }, [isAdmin])

  useEffect(()=>{
    if (!userNameLoaded) return
    if (!isAdmin) {
      setServerConfigLoaded(true)
      return
    }
    fetch('/api/config/planner_settings').then((response)=>{
      if (!response.ok) throw new Error(`Failed to load planner settings (${response.status})`)
      return response.json()
    }).then((res)=>{
      if (res && res.value){
        setSettings((s)=> {
          const currentSettings = s || defaultSettings
          return ensureSettings({ ...currentSettings, ...res.value })
        })
      }
      setServerConfigWritable(true)
      setServerConfigLoaded(true)
    }).catch(()=>{
      setServerConfigLoaded(true)
    })
  }, [userNameLoaded, isAdmin])

  // Mark initial load complete when ALL data sources (including date range) are loaded AND stable
  // This prevents telemetry explosion during startup
  useEffect(() => {
    if (serverConfigLoaded && !dateRangeLoading && !balancesStartLoading && !accountsLoading && !plannedLoading && !oneOffsLoading && !goalsLoading && !uiPrefsLoading && !budgetActualsLoading) {
      const timeoutId = setTimeout(() => setIsInitialLoad(false), 500)
      return () => clearTimeout(timeoutId)
    }
  }, [serverConfigLoaded, dateRangeLoading, balancesStartLoading, accountsLoading, plannedLoading, oneOffsLoading, goalsLoading, uiPrefsLoading, budgetActualsLoading])

  // Persist overdraft settings server-side so they survive devices/sessions
  useEffect(()=>{
    if (!isAdmin || !serverConfigWritable || !settingsEdited.current) return

    const payload = {
      overdraftLimit: settings.overdraftLimit,
      guardrailFloor: settings.guardrailFloor,
    }
    const ctrl = new AbortController()
    const t = setTimeout(()=>{
      try{
        fetch('/api/config/planner_settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ value: payload }),
          signal: ctrl.signal,
        }).catch(()=>{})
      }catch{}
    }, 300)
    return ()=>{ clearTimeout(t); ctrl.abort() }
  }, [isAdmin, serverConfigWritable, settings.overdraftLimit, settings.guardrailFloor])

  const book = useMemo(() => ledger(oneOffs, budgetActuals, planned, balancesStart),
    [oneOffs, budgetActuals, planned, balancesStart])
  const firstPosting = bankHistoryStart(book.coverage, balancesStart)
  const unavailable = firstPosting && end < firstPosting
  const historyNotice = firstPosting && start < firstPosting
    ? unavailable
      ? `No bank history for this period. The first imported transaction is dated ${firstPosting}.`
      : `Bank history starts on ${firstPosting}. The chart and totals exclude earlier dates.`
    : null

  // KPI projection: independent 12-month horizon from balancesStart (decoupled from the view filter)
  const kpiEndDate = useMemo(()=> addMonths(new Date(balancesStart), 12), [balancesStart])
  const kpiProjection = useMemo(()=> {
    if (!accounts || !planned) return { days: [], txs: [], etfInflowsByDate: {} };
    const safeSettings = ensureSettings(settings);
    return simulate(accounts, planned, oneOffs, new Date(balancesStart), new Date(kpiEndDate), safeSettings, budgetActuals);
  }, [accounts, planned, oneOffs, balancesStart, kpiEndDate, settings, budgetActuals])

  // Retain the longer horizon used by Goals. Charts and Flow select the view only.
  const projectionEnd = useMemo(() => addMonths(new Date(end), 6), [end]);
  const projectionStart = useMemo(() => getProjectionStartDate(start, balancesStart), [start, balancesStart])

  // Main projection: larger simulation window for charts and analysis
  const projection = useMemo(()=> {
    if (!accounts || !planned) return { days: [], txs: [], etfInflowsByDate: {} };
    const safeSettings = ensureSettings(settings);
    return simulate(accounts, planned, oneOffs, new Date(projectionStart), projectionEnd, safeSettings, budgetActuals, new Date(balancesStart));
  }, [accounts, planned, oneOffs, projectionStart, projectionEnd, settings, budgetActuals, balancesStart])

  // Extracted simulation data for structured access
  const extractedSimulation = useMemo(() => {
    if (!accounts || !planned) return null;
    return extractSimulationData(
      accounts,
      planned,
      oneOffs,
      start,
      end,
      {
        goals: goals || [],
        budgetActuals,
        settings,
        anchorDate: balancesStart
      }
    );
  }, [accounts, planned, oneOffs, settings, goals, budgetActuals, balancesStart, start, end])

  // Window the view to the selected filter dates for display-only components
  const viewDays = useMemo(()=> projection.days.filter((d:any)=> d.date >= start && d.date <= end), [projection.days, start, end])

  const chartData = useMemo(()=>{
    const safeSettings = ensureSettings(settings)
    const profit = computeProfitSeries(projection.days, projection.etfInflowsByDate, safeSettings.alloc, safeSettings.returns)
    const wnd = viewDays
    return wnd.map(d=> {
      const p = profit[d.date] || {}
      const baseProfitSum = (p.ai_base_profit||0) + (p.tech_base_profit||0) + (p.global_base_profit||0)
      const bullProfitSum = (p.ai_bull_profit||0) + (p.tech_bull_profit||0) + (p.global_bull_profit||0)
      const bearProfitSum = (p.ai_bear_profit||0) + (p.tech_bear_profit||0) + (p.global_bear_profit||0)
      return { ...d, ...p, invest_base: d.invest + baseProfitSum, invest_bull: d.invest + bullProfitSum, invest_bear: d.invest + bearProfitSum }
    })
  }, [projection.days, projection.etfInflowsByDate, settings, viewDays])

  // Removed weekly snapshot logic (weekly sub-tab deprecated in v0.28)

  // Balances at the end date for the pie chart
  const endBalancesData = useMemo(()=>{
    const last = viewDays[viewDays.length - 1] as any
    if (!last) return [] as { key:string; name:string; value:number; color:string }[]
    const keys = dynamicAccounts
    const rows = keys.map((k)=> ({ key: k, name: k.replace(/_/g,' '), value: Math.max(0, Number(last[k]||0)), color: PIE_COLORS[k] || '#94a3b8' }))
    // Hide tiny/zero segments
    return rows.filter(r=> r.value > 0.01)
  }, [viewDays, dynamicAccounts])
  const endTotal = useMemo(()=> endBalancesData.reduce((a,b)=> a + b.value, 0), [endBalancesData])

  // Conscious spending aggregation (Fixed / Investments / Savings / Wants) over current filtered range (pie segments)
  const consciousSpending = useMemo(()=>{
    const sums: Record<string, number> = { unclassified:0, fixed:0, investments:0, savings:0, wants:0 }
    
    // Process all transactions from the simulation (which already includes budget logic)
    for (const t of projection.txs){
      if (t.date < start || t.date > end) continue
      if (t.type !== 'expense' && t.type !== 'transfer') continue // Only count outflows
      
      const absAmount = Math.abs(t.amount)
      if (absAmount < 0.01 || t.treatment) continue
      
      const cls = (t as any).spendClass as keyof typeof sums | undefined
      
      // Handle expenses by spendClass
      if (t.type === 'expense') {
        const key = cls && Object.prototype.hasOwnProperty.call(sums, cls) ? cls : 'unclassified'
        sums[key] += cents(absAmount)
      }
      // Handle transfers by spendClass or destination inference
      else if (t.type === 'transfer') {
        if (cls && sums[cls] != null) {
          // Use explicit spendClass if available
          sums[cls] += cents(absAmount)
        } else {
          // Infer category from destination account
          if (t.to === 'invest') {
            sums.investments += cents(absAmount)
          } else if (['dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'].includes(String(t.to))) {
            sums.savings += cents(absAmount)
          }
          // Note: transfers without explicit classification don't count in conscious spending
        }
      }
    }
    
    const segments = [
      { key:'unclassified', label:'Unclassified', value:sums.unclassified, color:'#94a3b8' },
      { key:'fixed', label:'Fixed', value: sums.fixed, color:'#64748b' },
      { key:'investments', label:'Investments', value: sums.investments, color:'#2563eb' },
      { key:'savings', label:'Savings', value: sums.savings, color:'#16a34a' },
      { key:'wants', label:'Wants', value: sums.wants, color:'#d97706' }
    ]
    return segments.filter(s=> s.value > 0).map(s => ({ ...s, value: euros(s.value) }))
  }, [projection.txs, start, end])
  const consciousTotal = useMemo(()=> consciousSpending.reduce((a,b)=> a + b.value, 0), [consciousSpending])

  // send lightweight telemetry on settings change and one-off additions
  // Use JSON.stringify to compare settings deeply and avoid infinite loops
  // Count successful loads once. Hydration and scenario rendering are not edits.
  const activityStarted=React.useRef(false)
  const lastSettings=React.useRef(settings)
  useEffect(()=>{
    if(isInitialLoad || !isAdmin || dateRangeError || uiPrefsError || accountsError || plannedError ||
      oneOffsError || goalsError || balancesStartError || budgetActualsError) return
    if(!activityStarted.current){
      activityStarted.current=true
      lastSettings.current=settings
      void sendTelemetry({event:'planner_loaded'})
    }
    if(settingsEdited.current && !sameJSON(lastSettings.current,settings)){
      void sendTelemetry({event:'settings_changed',settings})
    }
    lastSettings.current=settings
    let previousPrefs={showCats,showScens}
    return getDataSync().onCommit(saved=>{
      if(saved.date_range) void sendTelemetry({event:'date_range_changed',start:saved.date_range.start,end:saved.date_range.end})
      if(saved.planned) void sendTelemetry({event:'planned_changed',plannedCount:saved.planned.length})
      if(saved.ui_preferences){
        const {showCats,showScens}=saved.ui_preferences
        if(!sameJSON(previousPrefs,{showCats,showScens})) void sendTelemetry({event:'ui_toggle',showCats,showScens})
        previousPrefs={showCats,showScens}
      }
      void sendTelemetry({event:'plan_verified'})
    })
  },[isInitialLoad,isAdmin,settings,dateRangeError,uiPrefsError,accountsError,plannedError,oneOffsError,goalsError,balancesStartError,budgetActualsError])

  function addOneOff(o: Partial<OneOff>){
    const id = `oo-${Date.now()}`
    setOneOffs(curr=>[...curr, { id, date: o.date!, type: o.type!, amount: Number(o.amount)||0, from: o.from as AccountId, to: o.to as AccountId, account: o.account as AccountId, label: o.label||'One‑off' }])
  sendTelemetry({ event:'oneoff_added', o })
  }
  function addPlanned(p: Partial<Planned>){
    const id = `pl-${Date.now()}`
  setPlanned(curr=>[...sanitizePlanned(curr), { id, active: true, type: p.type!, amount: Number(p.amount)||0, from: p.from as AccountId, to: p.to as AccountId, account: p.account as AccountId, label: p.label || 'Planned', start: p.start || start, recurrence: p.recurrence || { kind: 'none' }, budgetCategory: p.budgetCategory, spendClass: p as any && (p as any).spendClass }])
  sendTelemetry({ event:'planned_added', p })
  }
  function removePlanned(id: string){ setPlanned(curr=>curr.filter(x=>x.id!==id)) }
  function removeOneOff(id: string){ setOneOffs(curr=>curr.filter(x=>x.id!==id)) }
  function resetAll(){ setAccounts(getDefaultAccountsForNewUser()); setPlanned(defaultPlanned); setOneOffs([]); setSettings(defaultSettings) }

  // KPI bar and banners — compute from balancesStart→+12m
  const minPersonal = Math.min(...kpiProjection.days.map(d=>d.personal))
  const minDate = kpiProjection.days[kpiProjection.days.findIndex(d=>d.personal===minPersonal)]?.date
  // Find the FIRST dip below guardrail floor, not the minimum
  const firstDipDay = kpiProjection.days.find(d => d.personal < settings.guardrailFloor)
  const nextDip = firstDipDay ? firstDipDay.date : null
  const goalsOnTrack = goals.filter((g:any)=>{
    const safeAccounts = ensureAccountsForGoals(accounts, goals || [], planned);
    try { return goalIsOnTrack(g, start, safeAccounts) !== false } catch { return true }
  }).length
  const minShared = Math.min(...kpiProjection.days.map(d => d.shared))
  const sharedDate = kpiProjection.days.find(d => d.shared === minShared)?.date
  const warnings = [
    nextDip && `Personal crosses the guardrail on ${nextDip}.`,
    minPersonal < 0 && `Personal reaches ${fmtEUR(minPersonal)} on ${minDate}.`,
    minShared < 0 && `Shared reaches ${fmtEUR(minShared)} on ${sharedDate}.`,
  ].filter(Boolean)
  const banner = !kpiProjection.days.length ? null : warnings.length
    ? { kind:'risk', text:`12-month forecast · ${warnings.join(' ')}` }
    : { kind:'ok', text:`Personal and Shared stay nonnegative through ${iso(kpiEndDate)}.` }

  // Ensure settings is never undefined/null and has proper structure
  const safeSettings = settings ? ensureSettings(settings) : ensureSettings(defaultSettings)
  const allocSum = safeSettings.alloc.ai + safeSettings.alloc.tech + safeSettings.alloc.global
  const allocWarn = allocSum !== 100 ? `Allocation totals ${allocSum}%.` : ''

  function applyPreset(name: 'minimal'|'investing'|'detailed'){
    if (name==='minimal'){
      setShowCats({ai:false, tech:false, global:false})
      setShowScens({bear:false, base:false, bull:false})
    } else if (name==='investing'){
      setShowCats({ai:false, tech:false, global:false})
      setShowScens({bear:false, base:true, bull:true})
    } else {
      setShowCats({ai:true, tech:true, global:true})
      setShowScens({bear:true, base:true, bull:true})
    }
  sendTelemetry({ event:'preset_applied', name })
  }

  const plan=useMemo<Plan>(()=>({accounts,planned,oneOffs,budgetActuals,settings:ensureSettings(settings),anchor:balancesStart}),
    [accounts,planned,oneOffs,budgetActuals,settings,balancesStart])
  const [cutoff,setCutoff]=useState('')
  useEffect(()=>{if(cutoff&&cutoff<=day)setCutoff('')},[day,cutoff])
  const pay=useMemo(()=>paydayWindow(plan,day,cutoff),[plan,day,cutoff])
  function openView(tab:'planned'|'editor'|'goals'){
    setMainTab(tab)
    if(tab==='editor')setPanel('balances')
    requestAnimationFrame(()=>{
      const view=document.getElementById('planner-views')
      const review=view?.parentElement?.querySelector('details')
      if(tab==='planned'&&review) review.open=true
      view?.scrollIntoView?.({block:'start'})
      view?.focus({preventScroll:true})
    })
  }
  const loadFailure=!!(accountsError || plannedError || oneOffsError || budgetActualsError || balancesStartError || goalsError)
  const planBlocked = isInitialLoad || hasPendingSync || reload || !!(dateRangeError || uiPrefsError || accountsError || plannedError || oneOffsError || budgetActualsError || balancesStartError || goalsError)
  async function saveReview(next: Plan) {
    if (planBlocked) throw Error('Wait for sync before saving.')
    await getDataSync().commit({planned:sanitizePlanned(next.planned),oneoffs:next.oneOffs,budget_actuals:next.budgetActuals})
  }
  return (
    <div className="cashflow-planner content-start min-h-screen grid-cols-1 bg-white text-gray-900 p-2 sm:p-4 md:p-6 grid gap-3 sm:gap-6">
      {/* Global sync / loading notifier */}
      {incoming && <RestoreReview current={current} incoming={incoming} onApply={restore} onCancel={()=>setIncoming(undefined)}/>}
      {getDataSync().isApplying() && <div role="status" className="fixed inset-0 z-[80] grid place-items-center bg-white/80">Verifying the saved plan…</div>}
      {reload && <div role="alert" className="bg-red-50 p-3">The save could not be verified. Editing is paused. <button className="underline" onClick={()=>window.location.reload()}>Reload from server</button></div>}
      {restoreStatus&&<div role="status" className="rounded border bg-slate-50 p-3">
        {rollback&&!canRollback?'The plan has changed. Undo is unavailable.':restoreStatus}
        {canRollback&&<Button disabled={planBlocked} variant="outline" onClick={undoRestore}>Undo restore</Button>}
      </div>}
      <StatusNotifier verified={verified}
        loading={dateRangeLoading || balancesStartLoading || accountsLoading || plannedLoading || oneOffsLoading || goalsLoading || uiPrefsLoading || budgetActualsLoading}
        syncing={hasPendingSync}
        pendingCount={pendingCount}
        offline={dateRangeOffline || balancesStartOffline || accountsOffline || plannedOffline || oneOffsOffline || goalsOffline || uiPrefsOffline || budgetActualsOffline}
        error={(dateRangeError||balancesStartError||accountsError||plannedError||oneOffsError||goalsError||uiPrefsError||budgetActualsError) as any}
        initial={isInitialLoad}
      />
      <header className="min-w-0 xl:sticky xl:top-0 z-10 bg-white/95 backdrop-blur border-b">
        <div className="flex flex-col gap-2 py-2 px-1 sm:px-0">
          {/* Top row: title, KPIs, date range, quick buttons, preset, export */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            {/* Left cluster: title, KPIs */}
            <div className="min-w-0 flex flex-col gap-2">
              <h1 className="text-xl sm:text-2xl font-semibold leading-tight break-words">
                {possessiveName ? (
                  <>
                    <span className="text-gray-900">{possessiveName}</span>{' '}
                    <span className="text-gray-800">Cashflow Planner</span>
                  </>
                ) : (
                  <span className="flex items-center">
                    Cashflow Planner
                    {!userNameLoaded && <span className="ml-2 h-3 w-10 rounded bg-gray-200 animate-pulse" aria-hidden="true" />}
                  </span>
                )}
              </h1>
            </div>
          </div>
        </div>
      </header>
      {!isInitialLoad && (loadFailure||reload
        ? <p role="alert" className="rounded border bg-amber-50 p-4">The plan is incomplete or unverified. <button className="underline" onClick={()=>window.location.reload()}>Reload your plan</button></p>
        : <Payday plan={plan} today={day} goals={goals} custom={cutoff} onDate={setCutoff}
            onGoals={()=>openView('goals')} onPlanned={()=>openView('planned')} onAccounts={()=>openView('editor')}/>)}
      <section aria-label="Projection controls" className="min-w-0 space-y-3">
        <details className="rounded-lg border p-3 text-sm">
          <summary className="cursor-pointer font-semibold">12-month outlook · {warnings.length?'Review upcoming risks':'Annual balances'}</summary>
              {/* KPI chips - responsive layout */}
              <div className="flex items-center gap-1 sm:gap-2 flex-wrap">
                <span className="text-xs text-gray-600">Personal · 12 months from {balancesStart}</span>
                <Chip label={`Guardrail breach: ${nextDip || '—'}`} tone={nextDip ? 'warn' : 'ok'} />
                <Chip label={`Min: ${fmtEUR(minPersonal)}`} tone={minPersonal < settings.overdraftLimit ? 'risk' : minPersonal < Math.max(0, settings.guardrailFloor) ? 'warn' : 'ok'} />
              </div>
          {banner && <p className={banner.kind==='risk'?'mt-2 text-red-800':'mt-2 text-teal-900'}>{banner.text}</p>}
        </details>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-semibold">Explore the forecast</h2>
            {/* Right cluster: date range, quick buttons, preset, export */}
            <div className="flex min-w-0 flex-col sm:flex-row sm:flex-wrap sm:items-end gap-2 sm:gap-3 text-xs sm:text-sm">
              <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-2">
                  <div className="min-w-0">
                    <label htmlFor="planner-start" className="block text-xs text-gray-600">Start date</label>
                    <input id="planner-start" type="date" value={start} onChange={e=> setStart(e.target.value)} className="border rounded px-2 py-1 text-sm min-w-0 w-full sm:w-auto" />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor="planner-end" className="block text-xs text-gray-600">End date</label>
                    <input id="planner-end" type="date" value={end} onChange={e=> setEnd(e.target.value)} className="border rounded px-2 py-1 text-sm min-w-0 w-full sm:w-auto" />
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1 sm:flex sm:gap-1 mt-1 sm:mt-0 sm:mb-[-2px] sm:ml-1">
                  <Button size="sm" variant="outline" className="col-span-4 text-xs" disabled={planBlocked}
                    onClick={()=>{setDateRange({start:pay.start,end:pay.end});setChartTab('projection')}}>{pay.payday?'Until payday':'Next 30 days'}</Button>
                  <Button size="sm" variant="outline" onClick={()=>{ const s=new Date(start); setEnd(iso(addMonths(s,1))) }} className="text-xs">1m</Button>
                  <Button size="sm" variant="outline" onClick={()=>{ const s=new Date(start); setEnd(iso(addMonths(s,3))) }} className="text-xs">3m</Button>
                  <Button size="sm" variant="outline" onClick={()=>{ const s=new Date(start); setEnd(iso(addMonths(s,6))) }} className="text-xs">6m</Button>
                  <Button size="sm" variant="outline" onClick={()=>{ const s=new Date(start); setEnd(iso(addMonths(s,12))) }} className="text-xs">12m</Button>
                </div>
              </div>
              <div className="flex min-w-0 items-end gap-2">
                <div className="min-w-0 flex-1 sm:flex-none">
                  <label htmlFor="planner-preset" className="block text-xs text-gray-600">Chart preset</label>
                  <Select id="planner-preset" onValueChange={(v:any)=> applyPreset(v)} value={currentPreset} className="h-8 px-2 py-1 text-sm w-full sm:w-[120px]">
                    <option value="" disabled>Apply…</option>
                    <SelectItem value="minimal">Minimal</SelectItem>
                    <SelectItem value="investing">Investing</SelectItem>
                    <SelectItem value="detailed">Detailed</SelectItem>
                  </Select>
                </div>
                {isAdmin && (
                  <div className="shrink-0 sm:ml-2">
                    <Button 
                      size="sm" 
                      variant="outline" 
                      onClick={() => window.location.href='/admin'} 
                      aria-label="Admin dashboard" 
                      className="text-xs"
                      title="Admin Dashboard"
                    >
                      Admin
                    </Button>
                  </div>
                )}
              </div>
            </div>
        </div>
      </section>
      {/* Chart + Balances (responsive with tabs on mobile) */}
      {historyNotice && (
        <div role="status" className="text-sm px-3 py-2 rounded-md bg-amber-50 text-amber-900">{historyNotice}</div>
      )}
      <div className="grid grid-cols-1 gap-4">
        {!unavailable && <Card>
          <CardContent className="p-4 space-y-3">
            {/* Mobile tabs */}
            <div className="md:hidden flex flex-wrap items-center gap-2" role="group" aria-label="Chart view">
              <Button size="sm" variant={chartTab==='projection'?'secondary':'outline'} aria-pressed={chartTab==='projection'} onClick={()=> setChartTab('projection')}>Projection</Button>
              <Button size="sm" variant={chartTab==='balances'?'secondary':'outline'} aria-pressed={chartTab==='balances'} onClick={()=> setChartTab('balances')}>Spending</Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              {/* Projection (left) */}
              <div className={`${chartTab==='projection' ? 'block' : 'hidden'} min-w-0 md:block`}>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-xl font-semibold">Projection</h2>
                  <div className="flex items-center gap-3 flex-wrap" />
                </div>
                <div className="h-56 md:h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ left: 12, right: 12, top: 10, bottom: 10 }}>
                      <XAxis dataKey="date" hide/>
                      <YAxis />
                      <Tooltip content={<CompactTooltip />} />
                      <ReferenceLine y={settings.overdraftLimit} strokeDasharray="3 3" label="Overdraft" />
                      <ReferenceLine y={settings.guardrailFloor} strokeDasharray="3 3" label="Guardrail" />
                      <Line type="monotone" dataKey="personal" name="Personal" stroke="#1d4ed8" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="shared" name="Shared" stroke="#047857" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="invest" name="Invest (contrib only)" stroke="#9333ea" dot={false} strokeWidth={2} />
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

              {/* Conscious Spending (right, replaces previous allocation pie chart) */}
              <div className={`${chartTab==='balances' ? 'block' : 'hidden'} min-w-0 md:block`}>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-xl font-semibold">Conscious Spending</h2>
                </div>
        <div className="h-56 md:h-80 flex flex-col">
                  {consciousTotal > 0 ? (
          <div className="flex-1 relative">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={consciousSpending}
                            dataKey="value"
                            nameKey="label"
                            innerRadius={60}
                            outerRadius={"80%"}
                            paddingAngle={2}
                            stroke="#fff"
                            strokeWidth={2}
                            isAnimationActive={true}
                            labelLine={false}
                            label={(p:any)=>{
                              const pct = (p.value / consciousTotal) * 100
                              if (pct < 6) return null
                              return `${p.name} ${pct.toFixed(pct<10?1:0)}%`
                            }}
                          >
                            {consciousSpending.map(s=> (
                              <Cell key={s.key} fill={s.color} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(v:any,n:any)=> [fmtEUR(Number(v)), n as string]} />
                        </PieChart>
                      </ResponsiveContainer>
                      {/* Center label overlay */}
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-xs sm:text-sm select-none">
                        <div className="font-semibold tracking-wide">Total</div>
                        <div className="font-medium tabular-nums">{fmtEUR(consciousTotal)}</div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex-1 flex items-center justify-center text-xs text-gray-500">No classified spending in range</div>
                  )}
                  {/* Legend (desktop) */}
                  <div className="hidden md:flex flex-wrap justify-center gap-x-6 gap-y-2 mt-4 text-xs">
                    {consciousSpending.map(s=>{
                      const pct = consciousTotal ? (s.value / consciousTotal) * 100 : 0
                      return (
                        <div key={s.key} className="flex items-center gap-2" title={`${s.label} ${fmtEUR(s.value)} (${pct.toFixed(1)}%)`}>
                          <span className="w-3 h-3 rounded-sm" style={{ background:s.color }} />
                          <span className="font-medium">{s.label}</span>
                          <span className="tabular-nums text-gray-600">{pct.toFixed(1)}%</span>
                        </div>
                      )
                    })}
                  </div>
                  {/* Legend (mobile) */}
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2 text-[11px] sm:text-xs md:hidden">
                    {consciousSpending.map(s=>{
                      const pct = consciousTotal ? (s.value / consciousTotal) * 100 : 0
                      return (
                        <div key={s.key} className="flex items-center gap-1 truncate" title={`${s.label} ${fmtEUR(s.value)} (${pct.toFixed(1)}%)`}>
                          <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background:s.color }} />
                          <span className="truncate">{s.label}</span>
                          <span className="ml-auto tabular-nums text-gray-600">{pct.toFixed(1)}%</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
                <div className="mt-2 text-[11px] text-gray-500 leading-snug">
                  Includes unclassified debits. Card settlements and broker movements appear in Flow only.
                </div>
              </div>
            </div>
            <CashSummary days={viewDays} entries={projection.txs} history={book.transactions} coverage={book.coverage}
              anchor={balancesStart} planned={planned} superseded={book.superseded} />
          </CardContent>
        </Card>}

        {!isInitialLoad && <Accuracy plan={plan} today={day} history={uiPrefs.forecastWeeks} disabled={planBlocked}
          onSave={async forecastWeeks=>{await getDataSync().commit({ui_preferences:{...uiPrefs,forecastWeeks}})}}/>}
  {/* Editor Section */}
        {/* Tabs below the chart */}
        <Card>
          <CardContent className="p-4 space-y-3">
            {/* Main tabs */}
            <div className="flex flex-wrap items-center gap-2 pb-1" role="group" tabIndex={-1} id="planner-views" aria-label="Planner views">
        {(['budgets','goals','planned','chat','editor'] as const).map(t => (
                <Button key={t} size="sm" variant={mainTab===t?'secondary':'outline'} aria-pressed={mainTab===t} onClick={()=>{ setMainTab(t); sendTelemetry({ event:'main_tab_changed', tab:t }) }} className="flex-shrink-0">
          {t==='budgets'?'Budgets':t==='goals'?'Goals':t==='planned'?'Planned':t==='chat'?'Chat':'Editor'}
                </Button>
              ))}
            </div>

            {/* EDITOR TAB */}
            {mainTab==='editor' && (
              <div className="space-y-3">
                <h3 className="font-semibold">Editor</h3>
                <div className="flex flex-wrap gap-1 sm:gap-2 text-sm">
                  {(['balances','settings'] as const).map(p => (
                    <Button key={p} size="sm" variant={panel===p?'secondary':'outline'} onClick={()=>{ setPanel(p); sendTelemetry({ event:'editor_panel_changed', panel:p }) }} className="flex-shrink-0 text-xs sm:text-sm">
                      {p==='balances'?'Accounts':'Settings'}
                    </Button>
                  ))}
                </div>

                {panel==='settings' && (
                  <div className="space-y-3">
                    <h4 className="font-semibold">Settings</h4>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label>Overdraft limit</Label>
                        <Input type="number" value={settings.overdraftLimit} onChange={e=>{settingsEdited.current = true; setSettings(s=>ensureSettings({...s, overdraftLimit: Number(e.target.value)}))}} />
                      </div>
                      <div>
                        <Label>Guardrail floor</Label>
                        <Input type="number" value={settings.guardrailFloor} onChange={e=>{settingsEdited.current = true; setSettings(s=>ensureSettings({...s, guardrailFloor: Number(e.target.value)}))}} />
                      </div>

                    </div>
                    <details className="mt-3">
                      <summary className="cursor-pointer font-semibold">Advanced: portfolio & visibility</summary>
                      <div className="mt-2">
                        <h5 className="font-semibold">Portfolio split</h5>
                        <div className="grid grid-cols-3 gap-2 items-end">
                          <div><Label>AI %</Label><Input type="number" value={safeSettings.alloc.ai} onChange={e=>setSettings(s=>ensureSettings({...s, alloc:{...s.alloc, ai: Number(e.target.value)}}))} /></div>
                          <div><Label>Tech %</Label><Input type="number" value={safeSettings.alloc.tech} onChange={e=>setSettings(s=>ensureSettings({...s, alloc:{...s.alloc, tech: Number(e.target.value)}}))} /></div>
                          <div><Label>Global %</Label><Input type="number" value={safeSettings.alloc.global} onChange={e=>setSettings(s=>ensureSettings({...s, alloc:{...s.alloc, global: Number(e.target.value)}}))} /></div>
                          {allocWarn && <div className="col-span-3 text-xs text-amber-600">{allocWarn} (we'll normalize to 100% automatically)</div>}
                        </div>
                        <h5 className="font-semibold mt-3">Return assumptions (annual)</h5>
                        <div className="grid grid-cols-4 gap-2 text-sm">
                          <div className="font-medium">&nbsp;</div>
                          <div className="font-medium text-center">Bear</div>
                          <div className="font-medium text-center">Base</div>
                          <div className="font-medium text-center">Bull</div>
                          <div>AI</div>
                          <Input type="number" value={safeSettings.returns.ai.bear*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, ai:{...s.returns.ai, bear: Number(e.target.value)/100}}}))} />
                          <Input type="number" value={safeSettings.returns.ai.base*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, ai:{...s.returns.ai, base: Number(e.target.value)/100}}}))} />
                          <Input type="number" value={safeSettings.returns.ai.bull*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, ai:{...s.returns.ai, bull: Number(e.target.value)/100}}}))} />
                          <div>Tech</div>
                          <Input type="number" value={safeSettings.returns.tech.bear*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, tech:{...s.returns.tech, bear: Number(e.target.value)/100}}}))} />
                          <Input type="number" value={safeSettings.returns.tech.base*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, tech:{...s.returns.tech, base: Number(e.target.value)/100}}}))} />
                          <Input type="number" value={safeSettings.returns.tech.bull*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, tech:{...s.returns.tech, bull: Number(e.target.value)/100}}}))} />
                          <div>Global</div>
                          <Input type="number" value={safeSettings.returns.global.bear*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, global:{...s.returns.global, bear: Number(e.target.value)/100}}}))} />
                          <Input type="number" value={safeSettings.returns.global.base*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, global:{...s.returns.global, base: Number(e.target.value)/100}}}))} />
                          <Input type="number" value={safeSettings.returns.global.bull*100} onChange={e=>setSettings(s=>ensureSettings({...s, returns:{...s.returns, global:{...s.returns.global, bull: Number(e.target.value)/100}}}))} />
                        </div>
                        <h5 className="font-semibold mt-3">Visibility</h5>
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <label className="flex items-center gap-2"><input type="checkbox" checked={showCats.ai} onChange={e=>setShowCats(s=>({...s, ai:e.target.checked}))} /> AI</label>
                          <label className="flex items-center gap-2"><input type="checkbox" checked={showScens.bear} onChange={e=>setShowScens(s=>({...s, bear:e.target.checked}))} /> Bear</label>
                          <label className="flex items-center gap-2"><input type="checkbox" checked={showCats.tech} onChange={e=>setShowCats(s=>({...s, tech:e.target.checked}))} /> Tech</label>
                          <label className="flex items-center gap-2"><input type="checkbox" checked={showScens.base} onChange={e=>setShowScens(s=>({...s, base:e.target.checked}))} /> Base</label>
                          <label className="flex items-center gap-2"><input type="checkbox" checked={showCats.global} onChange={e=>setShowCats(s=>({...s, global:e.target.checked}))} /> Global</label>
                          <label className="flex items-center gap-2"><input type="checkbox" checked={showScens.bull} onChange={e=>setShowScens(s=>({...s, bull:e.target.checked}))} /> Bull</label>
                        </div>
                      </div>
                    </details>
                    <div className="mt-4 border-t pt-3">
                      <h5 className="font-semibold">Backup & Restore</h5>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center mt-2">
                        <div className="sm:col-span-2 text-sm text-gray-600">Download your plan as JSON or restore from a previous backup.</div>
                        <div className="flex gap-2 sm:justify-end">
                          <Button size="sm" variant="outline" onClick={exportPlanJson}>Download JSON</Button>
                          <Button size="sm" disabled={planBlocked} onClick={restorePlanFromFile}>Restore from JSON</Button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {panel==='balances' && (
                  <BalancesManagementPanel
                    accounts={safeAccounts}
                    balancesStart={balancesStart}
                    onUpdateBalance={(accountId, balance) => setAccounts(a => ({ ...a, [accountId]: balance }))}
                    onAddAccount={(accountId, balance) => setAccounts(a => ({ ...a, [accountId]: balance }))}
                    onRemoveAccount={(accountId) => {
                      if (!isCoreRequiredAccount(accountId)) {
                        const { [accountId]: removed, ...rest } = safeAccounts
                        setAccounts(rest)
                      }
                    }}
                    onUpdateBalancesStart={(value) => {
                      if (isIsoDate(value)) setBalancesStart(value)
                    }}
                  />
                )}

                {/* Removed Planned quick-add sub-tab; all planned management lives in main Planned tab */}

                {/* Goals editor moved to its own main tab (v0.28) */}
              </div>
            )}

            {/* PLANNED TAB */}
            {mainTab==='planned' && (
              <div className="flex flex-col gap-4">
                <BulkReview plan={plan} today={day} onSave={saveReview} disabled={planBlocked} />
                {/* Subtab switcher */}
                <div className="flex items-center gap-2 flex-wrap">
                  {(['flow','edit'] as const).map(st => (
                    <Button
                      key={st}
                      size="sm"
                      variant={plannedSubTab===st? 'secondary':'outline'} aria-pressed={plannedSubTab===st}
                      onClick={()=>{ setPlannedSubTab(st); sendTelemetry({ event:'planned_subtab_changed', subtab: st }) }}
                    >
                      {st==='flow' ? 'Flow' : 'Edit'}
                    </Button>
                  ))}
                </div>
                {plannedSubTab==='flow' && (unavailable ? <p className="text-sm">{historyNotice}</p> :
                  <FlowAnalysisPanel
                    start={viewDays[0]?.date ?? start}
                    end={end}
                    projection={projection}
                    dynamicAccounts={dynamicAccounts}
                    accounts={safeAccounts}
                  />
                )}
                {plannedSubTab==='edit' && (
                  <div className="flex flex-col gap-2">
                    <div className="-mx-4 px-4 pt-1 pb-2 border-b">
                      <div className="flex flex-wrap items-center gap-2 w-full">
                        <Input className="flex-1 min-w-[160px] w-full sm:w-56" aria-label="Search planned items by label or account" placeholder="Search label/account…" value={plannedQuery} onChange={e=>setPlannedQuery(e.target.value)} />
                        <label className="text-xs sm:text-sm flex items-center gap-1 w-auto"><input type="checkbox" className="scale-90" checked={plannedActiveOnly} onChange={e=>setPlannedActiveOnly(e.target.checked)} /> Active only</label>
                        <Button size="sm" onClick={()=> setShowAddPlannedInline(s=>!s)} variant={showAddPlannedInline? 'secondary':'outline'} className="ml-auto order-3 sm:order-none">{showAddPlannedInline? 'Close form':'Add planned'}</Button>
                      </div>
                      {showAddPlannedInline && (
                        <div className="mt-2 border rounded p-3 bg-white/70 overflow-x-auto">
                          <AddPlannedForm onAdd={(p)=> { addPlanned(p); setShowAddPlannedInline(false) }} goals={goals || []} accounts={safeAccounts} dynamicAccounts={dynamicAccounts} />
                        </div>
                      )}
                    </div>
                    <div className="text-xs border rounded divide-y max-h-[420px] sm:max-h-[560px] overflow-auto">
                      {planned
                        .filter(p=> !plannedActiveOnly || p.active)
                        .filter(p=>{
                          const q = plannedQuery.trim().toLowerCase()
                          if (!q) return true
                          const dest = p.account || (p.from && p.to ? `${p.from}→${p.to}` : '')
                          return [p.label, p.type, String(p.amount), dest, recurrenceSummary(p)].some(x=> String(x).toLowerCase().includes(q))
                        })
                        .map((p)=> (
                        <div key={p.id} className="p-2 flex flex-col gap-1 sm:grid sm:grid-cols-12 sm:gap-2 sm:items-center">
                          <div className="font-medium truncate sm:col-span-3" title={p.label}>{p.label}</div>
                          <div className="text-gray-700 text-sm sm:col-span-2">{p.type} · €{p.amount}</div>
                          <div className="text-gray-600 text-xs sm:text-sm sm:col-span-3 lg:col-span-2 xl:col-span-3">{recurrenceSummary(p)}</div>
                          <div className="text-gray-600 truncate text-xs sm:text-sm sm:col-span-2" title={p.account || (p.from && p.to ? `${p.from}→${p.to}` : '')}>
                            {p.account || (p.from && p.to ? `${p.from}→${p.to}` : '')}
                            {p.spendClass && <span className="ml-1 text-[10px] uppercase text-gray-400">({p.spendClass[0]})</span>}
                          </div>
                          <div className="flex flex-nowrap gap-2 pt-1 sm:pt-0 sm:col-span-2 lg:col-span-3 xl:col-span-2 sm:justify-end">
                            <Button size="sm" variant="outline" className="min-w-[64px]" onClick={()=> setEditPlanned(p)}>Edit</Button>
                            <Button size="sm" variant={p.active?'secondary':'outline'} className="min-w-[64px]" onClick={()=> setPlanned(curr=> curr.map(x=> x.id===p.id ? { ...x, active: !x.active } : x))}>{p.active?'Active':'Off'}</Button>
                            <Button size="sm" variant="outline" className="min-w-[64px]" onClick={()=> removePlanned(p.id)}>Remove</Button>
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
                          const copy: Planned = { ...base, overrides: undefined, id, label: base.label + ' (copy)' }
                          setPlanned(curr=> [...sanitizePlanned(curr), copy])
                          sendTelemetry({ event:'planned_duplicated', id: base.id })
                          setEditPlanned(null)
                        }}
                        onSave={(updated)=>{
                          if(editPlanned.overrides?.length && (editPlanned.start!==updated.start ||
                            !sameJSON(editPlanned.recurrence,updated.recurrence))){
                            window.alert('This schedule has individual changes or matched entries. Keep its original dates and frequency to avoid duplicate payments.')
                            return
                          }
                          setPlanned(curr=> sanitizePlanned(curr).map(x=> x.id===updated.id ? sanitizePlanned([updated])[0] : x))
                          sendTelemetry({ event:'planned_edited', id: updated.id })
                          setEditPlanned(null)
                        }}
                        goals={goals || []}
                        accounts={safeAccounts}
                        dynamicAccounts={dynamicAccounts}
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {/* CHAT TAB */}
            {mainTab==='chat' && (
              <div className="space-y-4">
                <div className="flex items-baseline gap-4 flex-wrap">
                  <h3 className="font-semibold text-base">Financial Chat</h3>
                  <div className="text-[11px] text-gray-500 tracking-wide uppercase">Ask questions about your finances</div>
                </div>
                {unavailable ? <p className="text-sm">{historyNotice}</p> : <ChatComponent
                  simulationData={extractedSimulation}
                  dateRange={{ from: viewDays[0]?.date ?? start, to: end }}
                />}
              </div>
            )}

            {/* BUDGETS TAB */}
            {mainTab==='budgets' && (
              <div className="min-w-0 space-y-4">
                <h3 className="font-semibold">Budgets</h3>
                <div className="text-xs text-gray-600 max-w-prose">Posted purchases appear automatically. Manual entries inside imported history are held for review. Card and broker movements remain in Flow.</div>
                <div className="flex flex-wrap gap-3 items-end">
                  <div className="min-w-0 w-full sm:w-auto">
                    <Label htmlFor="planner-budget-month">Month</Label>
                    <Input id="planner-budget-month" type="month" className="block min-w-0 w-full max-w-full sm:w-48" value={budgetMonth} onChange={e=> setBudgetMonth(e.target.value)} />
                  </div>
                </div>
                <FundBudgets goals={goals} accounts={accounts} forecast={kpiProjection} />
                {(()=>{
                  const ym = budgetMonth
                  const [y,m] = ym.split('-').map(Number)
                  if (!y||!m) return <div className="text-sm text-gray-500">Invalid month.</div>
                  const first = new Date(y, m-1, 1)
                  const last = new Date(y, m, 0)
                  // Stable month boundaries (avoids timezone ISO shifts)
                  const { start: rangeStart, end: rangeEnd } = monthDateRange(first)

                  // Progress within the selected month (used for ideal consumption)
                  const today = new Date()
                  const isCurrentMonth = today.getFullYear()===y && (today.getMonth()+1)===m
                  const daysInMonth = last.getDate()
                  const dayProgress = isCurrentMonth ? Math.min(1, today.getDate()/daysInMonth) : 1
                  const categoryMap: Record<string, { planned:number; items:string[]; actuals: BudgetActual[] }> = Object.create(null)
                  for (const p of planned) {
                    if (!p.active || p.type !== 'expense' || !p.budgetCategory) continue
                    const occurrences = expandPlanned(p, new Date(rangeStart), new Date(rangeEnd), safeSettings)
                    if (!occurrences.length) continue
                    const row = categoryMap[p.budgetCategory] ??= { planned:0, items:[], actuals:[] }
                    row.planned = euros(cents(row.planned) + occurrences.reduce((sum,t) => sum + cents(t.amount), 0))
                    row.items.push(p.label)
                  }
                  for (const a of book.actuals){
                    if (a.date < rangeStart || a.date > rangeEnd) continue
                    if (!categoryMap[a.category]) categoryMap[a.category] = { planned:0, items:[], actuals:[] }
                    categoryMap[a.category].actuals.push(a)
                  }
                  const rows = Object.entries(categoryMap).map(([cat,v])=>{
                    const spent = euros(v.actuals.reduce((s,a)=> s+cents(a.amount), 0))
                    const overspend = v.planned ? Math.max(0, spent - v.planned) : 0
                    const pct = v.planned>0 ? spent / v.planned : 0
                    const ideal = v.planned * dayProgress
                    const idealPct = v.planned>0 ? ideal / v.planned : 0
                    return { cat, planned: v.planned, items: v.items, actuals: v.actuals, spent, overspend, pct, ideal, idealPct }
                  }).sort((a,b)=> a.cat.localeCompare(b.cat))
                  return (
                    <div className="grid grid-cols-1 gap-4">
                      {!rows.length && <p className="text-sm text-gray-500">No budget categories or posted spending this month.</p>}
                      {rows.map(r=>{
                        const pct = Math.min(1.3, r.pct)
                        const over = r.spent > r.planned && r.planned>0
                        const idealLeft = `${Math.min(100, Math.round(r.idealPct*100))}%`
                        return (
                          <div key={r.cat} className="min-w-0 border rounded p-3 space-y-2 bg-white/60">
                            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                              <div className="min-w-0 font-medium [overflow-wrap:anywhere]">{r.cat}{over && <span className="ml-2 text-xs text-red-600 font-normal">Over by {fmtEUR(r.overspend)}</span>}</div>
                              <div className={`min-w-0 text-sm tabular-nums [overflow-wrap:anywhere] ${over? 'text-red-600':'text-gray-700'}`}>{fmtEUR(r.spent)} / {r.planned ? fmtEUR(r.planned) : 'No target'}</div>
                            </div>
                            <div className="relative h-3 bg-gray-100 rounded overflow-hidden">
                              {/* Actual spend fill */}
                              <div className={`absolute inset-y-0 left-0 ${over? 'bg-red-500':'bg-emerald-500'} transition-all`} style={{ width: `${Math.min(100, Math.round(pct*100))}%` }} />
                              {/* Ideal consumption marker (only meaningful for current month & non-zero planned) */}
                              {r.planned>0 && dayProgress>0 && (
                                <div className="absolute inset-y-0" style={{ left: idealLeft }}>
                                  <div className="w-0.5 h-full bg-amber-500/80" />
                                </div>
                              )}
                            </div>
                            {isCurrentMonth && r.planned>0 && (
                              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-medium text-amber-800">
                                <span>Ideal by today: {fmtEUR(r.ideal)}</span>
                                <span className="text-gray-500">Spent: {fmtEUR(r.spent)}</span>
                              </div>
                            )}
                            {r.actuals.length>0 && (
                              <ul role="list" aria-label={`${r.cat} transactions`} className="m-0 max-h-80 list-none divide-y overflow-y-auto rounded border bg-white p-0 text-xs sm:max-h-60">
                                {r.actuals.map(a=> (
                                  <li key={a.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1 px-2 py-2 sm:grid-cols-[3rem_minmax(0,1fr)_auto_auto] sm:items-center">
                                    <span className="col-start-1 row-start-1 text-gray-600 tabular-nums">{a.date.slice(5)}</span>
                                    <span className="col-start-1 row-start-2 min-w-0 [overflow-wrap:anywhere] sm:col-start-2 sm:row-start-1">{a.label||'Expense'}</span>
                                    <span className="col-start-2 row-start-1 text-right font-medium tabular-nums sm:col-start-3">{fmtEUR(a.amount)}</span>
                                    <span className="col-start-2 row-start-2 justify-self-end sm:col-start-4 sm:row-start-1">
                                      {a.posted ? <span className="text-gray-500">Posted</span> : <Button size="sm" variant="outline" onClick={()=>{ setBudgetActuals(curr=> curr.filter(x=> x.id!==a.id)); sendTelemetry({ event:'budget_actual_removed', category: r.cat, amount: a.amount }) }}>Remove</Button>}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            <AddBudgetActualInline category={r.cat} defaultAccount={(planned.find(p=> p.budgetCategory===r.cat && p.account)?.account as AccountId)||'personal'} onAdd={(amt,label,date,acct)=>{
                              setBudgetActuals(curr=> [...curr, { id:'ba-'+Date.now()+'-'+Math.random().toString(36).slice(2,6), category:r.cat, amount: amt, label, date, account: acct }])
                              sendTelemetry({ event:'budget_actual_added', category: r.cat, amount: amt })
                            }} monthRange={{ start: rangeStart, end: rangeEnd }} />
                            {r.overspend>0 && <div className="text-xs text-red-600">Actuals are included once on their transaction dates.</div>}
                          </div>
                        )
                      })}
                    </div>
                  )
                })()}
              </div>
            )}

            {/* GOALS TAB */}
            {mainTab==='goals' && (
              <div className="space-y-6">
                <div className="space-y-4">
                  <div className="flex items-baseline gap-4 flex-wrap">
                    <h3 className="font-semibold text-base">Goals Overview</h3>
                    {goals.length>0 && (
                      <div className="text-[11px] text-gray-500 tracking-wide uppercase">{goals.length} goal{goals.length>1?'s':''}</div>
                    )}
                  </div>
                  <div className="text-xs text-gray-600 max-w-prose">Track progress toward each savings goal. Bars show projected balance by the selected end date or goal target date (whichever is earlier). ETA uses current auto‑contribution cadence.</div>
                  <div className="space-y-3">
                    {goals.length===0 && <div className="text-sm text-gray-500">No goals yet. Use Add goal below.</div>}
                    {(() => {
                      // Ensure accounts include goal accounts for proper validation
                      const safeAccounts = ensureAccountsForGoals(accounts, goals || [], planned);
                      
                      return goals.map((g:any, idx:number)=>{
                        const safeTarget = Number(g.targetAmount||0)
                      const hasTarget = safeTarget > 0
                      const evalISO = (g.targetDate && new Date(g.targetDate) < new Date(end)) ? g.targetDate : end
                      const dayExact = projection.days.find((d:any)=> d.date === evalISO)
                      if (!dayExact) {
                        return <div key={g.id} className="text-sm text-gray-600">{g.name} · Balance unavailable for {evalISO}</div>
                      }
                      // For goal-specific accounts, prefer simulation data if available, otherwise use goal's starting balance
                      const accountBalance = g.accountId in safeAccounts ? safeAccounts[g.accountId] : (g.startingBalance || 0)
                      // Only use a balance on the actual evaluation date.
                      const dayValue = dayExact[g.accountId]
                      const predicted = dayValue != null && !isNaN(Number(dayValue)) ? Number(dayValue) : Number(accountBalance || 0)
                      
                      // Check if account exists in simulation data - now supports dynamic accounts
                      const accountExists = g.accountId in safeAccounts;
                      
                      // Handle missing accounts gracefully - show configuration error instead of broken progress
                      if (!accountExists) {
                        return (
                          <div key={g.id} className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
                            <div className="flex items-start justify-between gap-4 mb-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="font-medium text-sm text-amber-800" title={g.name}>{idx+1}. {g.name}</div>
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-200 text-amber-700">⚠️ CONFIG</span>
                              </div>
                            </div>
                            <div className="text-xs text-amber-700">
                              Account "{g.accountId}" not found in simulation data.<br/>
                              Available accounts: {Object.keys(safeAccounts).join(', ')}
                            </div>
                          </div>
                        )
                      }
                      
                      const pctNum = hasTarget ? Math.min(100, Math.max(0, Math.round((predicted/Math.max(1, safeTarget))*100))) : 0
                      const pct = `${pctNum}%`
                      // color scale tiers
                      const reached = hasTarget && predicted >= safeTarget
                      const tierColor = reached ? 'bg-emerald-600' : pctNum >= 75 ? 'bg-emerald-500' : pctNum >= 50 ? 'bg-blue-600' : pctNum >= 25 ? 'bg-amber-500' : 'bg-gray-300'
                      const rightPrimary = hasTarget ? `${fmtEUR(predicted)} / ${fmtEUR(safeTarget)}` : fmtEUR(predicted)
                      const rightSecondary = evalISO >= balancesStart ? `Forecast for ${evalISO}` : `As of ${evalISO}`
                      // removed status chip (reached/on track) per request; keeping internal reached logic for color only
                      return (
                        <div key={g.id} className="rounded-md border border-gray-200/70 bg-white/50 backdrop-blur-sm shadow-sm px-3 py-2 transition hover:border-gray-300">
                          <div className="flex items-start justify-between gap-4 mb-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="font-medium text-sm truncate max-w-[14rem]" title={g.name}>{idx+1}. {g.name}</div>
                              {hasTarget && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600 tracking-wide">{pct}</span>}
                            </div>
                            <div className="text-[11px] leading-snug text-right text-gray-500">
                              <div className="font-medium tabular-nums text-gray-700">{rightPrimary}</div>
                              <div className="opacity-70">{rightSecondary}</div>
                            </div>
                          </div>
                          <div className="h-3 relative bg-gray-100 rounded-full overflow-hidden" title={hasTarget?`${pct} (${fmtEUR(predicted)} of ${fmtEUR(safeTarget)})`:fmtEUR(predicted)}>
                            <div className={`absolute left-0 top-0 h-full ${tierColor} transition-all`} style={{ width: pct }} />
                            {/* subtle grid tick markers at 25/50/75 if target */}
                            {hasTarget && [25,50,75].map(t=> (
                              <div key={t} className="absolute top-0 bottom-0 w-px bg-white/50" style={{ left: t+'%' }} />
                            ))}
                          </div>
                        </div>
                      )
                      })
                    })()} 
                  </div>
                </div>
                <div className="space-y-3">
                  <h3 className="font-semibold">Edit Goals</h3>
                  <GoalsEditor goals={goals as any[]} onChange={(next)=>{ setGoals(next) }} accounts={accounts as any} dynamicAccounts={dynamicAccounts} />
                </div>
              </div>
            )}

            

          </CardContent>
        </Card>
      </div>
    </div>
  )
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

function Chip({ label, tone }:{ label:string; tone:'risk'|'warn'|'ok'|'calm' }){
  const cls = tone==='risk' ? 'bg-red-50 text-red-700' : tone==='warn' ? 'bg-amber-50 text-amber-700' : tone==='ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-700'
  return <span className={`text-xs sm:text-xs px-1.5 sm:px-2 py-1 rounded-full whitespace-nowrap ${cls}`}>{label}</span>
}

// --- Goals Editor Panel ---
type EditableGoal = {
  id: string
  name: string
  accountId: string
  targetAmount: number
  targetDate?: string
}

function GoalsEditor({ goals, onChange, accounts, dynamicAccounts }:{ goals: EditableGoal[]; onChange: (g: EditableGoal[])=>void; accounts: Record<string, number>; dynamicAccounts: string[] }){
  const update = (id: string, patch: Partial<EditableGoal>) => {
    const updated = goals.map(g=> g.id===id ? { ...g, ...patch } : g)
    onChange(updated)
  }
  const remove = (id: string) => {
    const updated = goals.filter(g=> g.id!==id)
    onChange(updated)
  }
  const add = () => {
    const newGoal = { id: 'g-'+Date.now(), name: 'New Goal', accountId: 'dr_flights', targetAmount: 1000 }
    const updated = [...goals, newGoal]
    onChange(updated)
  }

  return (
    <div className="grid gap-4">
      {/* Header */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="font-semibold tracking-wide text-sm">Goals <span className="opacity-60 font-normal">({goals.length})</span></div>
        <Button size="sm" variant="outline" onClick={add}>Add goal</Button>
      </div>
      {goals.length===0 && (
        <div className="text-sm text-gray-500 bg-gray-50 border border-dashed rounded p-4">
          No goals yet. Click <span className="font-medium">Add goal</span> to create your first savings target.
        </div>
      )}
      <div className="grid gap-3 sm:gap-4 grid-cols-1 lg:grid-cols-2">
        {goals.map(g => {
          const bal = typeof accounts[g.accountId]==='number' ? accounts[g.accountId] : 0
          const pct = g.targetAmount > 0 ? Math.min(100, (bal / g.targetAmount) * 100) : 0
          return (
            <Card key={g.id} className="rounded-xl shadow-sm border-gray-200 bg-white/70 backdrop-blur-sm">
              <CardContent className="p-4 space-y-3">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={()=> remove(g.id)}
                    className="text-[11px] px-2 py-1 rounded border bg-white hover:bg-gray-50"
                  >Remove</button>
                </div>
                {/* Unified grid for aligned fields */}
                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex flex-col gap-1 sm:col-span-2 lg:col-span-1">
                    <label className="text-[10px] font-medium tracking-wide uppercase opacity-60">Name</label>
                    <Input value={g.name} onChange={e=> update(g.id, { name: e.target.value })} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-medium tracking-wide uppercase opacity-60">Account</label>
                    <Select value={g.accountId} onValueChange={(v:any)=> update(g.id, { accountId: v })}>
                      {dynamicAccounts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-medium tracking-wide uppercase opacity-60">Target amount</label>
                    <Input type="number" value={g.targetAmount} onChange={e=> update(g.id, { targetAmount: Number(e.target.value)||0 })} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-medium tracking-wide uppercase opacity-60">Target date (optional)</label>
                    <Input type="date" value={g.targetDate||''} onChange={e=> update(g.id, { targetDate: e.target.value||undefined })} />
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}

// --- One-off creator ---
// --- Planned creator ---
function AddPlannedForm({ onAdd, goals, accounts, dynamicAccounts }:{ onAdd:(p: Partial<Planned>)=>void; goals: EditableGoal[]; accounts: Record<string, number>; dynamicAccounts: string[] }){
  const [type, setType] = useState<'income'|'expense'|'transfer'>('expense')
  const [amount, setAmount] = useState<number>(0)
  const [label, setLabel] = useState<string>('')
  const [startDate, setStartDate] = useState<string>(iso(new Date()))
  const [account, setAccount] = useState<AccountId>('personal')
  const [from, setFrom] = useState<AccountId>('personal')
  const [to, setTo] = useState<AccountId>('shared')
  const [recurrenceKind, setRecurrenceKind] = useState<Recurrence['kind']>('none')
  const [dayOfWeek, setDayOfWeek] = useState<number>(0)
  const [day, setDay] = useState<number>(27)
  const [untilDate, setUntilDate] = useState<string>('')
  const [includeBudget, setIncludeBudget] = useState<boolean>(false)
  const [budgetCategory, setBudgetCategory] = useState<string>('')
  const [spendClass, setSpendClass] = useState<string>('')
  
  // Create dynamic account list combining default accounts + goal accounts
  const acctOpts = dynamicAccounts
  
  return (
    <form onSubmit={e=>{ e.preventDefault(); const rec: Recurrence = recurrenceKind==='weekly' ? { kind:'weekly', dayOfWeek } : recurrenceKind==='monthly_fixed' ? { kind:'monthly_fixed', day } : { kind: recurrenceKind }; if (untilDate && recurrenceKind!=='none') (rec as any).until = untilDate; const payload: Partial<Planned> = { type, amount, label: label||'Planned', start: startDate, recurrence: rec }; if (type==='transfer'){ (payload as any).from = from; (payload as any).to = to } else { (payload as any).account = account }; if (includeBudget && budgetCategory.trim()) (payload as any).budgetCategory = budgetCategory.trim(); if (spendClass) (payload as any).spendClass = spendClass as any; onAdd(payload); setAmount(0); setLabel(''); setUntilDate('') }} className="space-y-2 text-xs sm:text-[13px]">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1 w-[92px]">
          <label className="text-[10px] font-medium tracking-wide opacity-70" title="Income adds money, Expense removes, Transfer moves between accounts">Type</label>
          <Select value={type} onValueChange={(v:any)=> setType(v)}>
            <SelectItem value="income">income</SelectItem>
            <SelectItem value="expense">expense</SelectItem>
            <SelectItem value="transfer">transfer</SelectItem>
          </Select>
        </div>
        <div className="flex flex-col gap-1 w-[110px]">
          <label className="text-[10px] font-medium tracking-wide opacity-70">Amount</label>
          <Input type="number" inputMode="decimal" value={amount} onChange={e=> setAmount(Number(e.target.value)||0)} />
        </div>
        <div className="flex flex-col gap-1 grow min-w-[140px] max-w-[260px]">
          <label className="text-[10px] font-medium tracking-wide opacity-70">Label</label>
          <Input value={label} onChange={e=> setLabel(e.target.value)} placeholder="e.g. Rent, Salary" />
        </div>
        <div className="flex flex-col gap-1 w-[130px]">
          <label className="text-[10px] font-medium tracking-wide opacity-70">Start</label>
          <Input type="date" value={startDate} onChange={e=> setStartDate(e.target.value)} />
        </div>
        {type!=='transfer' ? (
          <div className="flex flex-col gap-1 w-[130px]">
            <label className="text-[10px] font-medium tracking-wide opacity-70">Account</label>
            <Select value={account} onValueChange={(v:any)=> setAccount(v)}>
              {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
            </Select>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1 w-[120px]">
              <label className="text-[10px] font-medium tracking-wide opacity-70">From</label>
              <Select value={from} onValueChange={(v:any)=> setFrom(v)}>
                {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </Select>
            </div>
            <div className="flex flex-col gap-1 w-[120px]">
              <label className="text-[10px] font-medium tracking-wide opacity-70">To</label>
              <Select value={to} onValueChange={(v:any)=> setTo(v)}>
                {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </Select>
            </div>
          </>
        )}
        <div className="flex flex-col gap-1 w-[150px]">
          <label className="text-[10px] font-medium tracking-wide opacity-70" title="How often this repeats">Repeat</label>
          <Select value={recurrenceKind} onValueChange={(v:any)=> setRecurrenceKind(v)}>
            <SelectItem value="none">doesn't repeat</SelectItem>
            <SelectItem value="weekly">weekly</SelectItem>
            <SelectItem value="monthly_fixed">monthly (fixed day)</SelectItem>
            <SelectItem value="monthly_eom">monthly (end of month)</SelectItem>
            <SelectItem value="monthly_lbd">monthly (last business day)</SelectItem>
          </Select>
        </div>
        {recurrenceKind==='weekly' && (
          <div className="flex flex-col gap-1 w-[90px]">
            <label className="text-[10px] font-medium tracking-wide opacity-70">DOW</label>
            <Input type="number" value={dayOfWeek} onChange={e=> setDayOfWeek(Math.min(6, Math.max(0, Number(e.target.value)||0)))} />
          </div>
        )}
        {recurrenceKind==='monthly_fixed' && (
          <div className="flex flex-col gap-1 w-[80px]">
            <label className="text-[10px] font-medium tracking-wide opacity-70">Day</label>
            <Input type="number" value={day} onChange={e=> setDay(Math.min(31, Math.max(1, Number(e.target.value)||1)))} />
          </div>
        )}
        {recurrenceKind!=='none' && (
          <div className="flex flex-col gap-1 w-[140px]">
            <label className="text-[10px] font-medium tracking-wide opacity-70">Until (opt)</label>
            <Input type="date" value={untilDate} onChange={e=> setUntilDate(e.target.value)} />
          </div>
        )}
        {/* Budget + Category (fixed width so Spend class doesn't shift) */}
        <div className="flex flex-col gap-1 w-[190px]">
          <label className="text-[10px] font-medium tracking-wide opacity-70 flex items-center gap-2">
            <input type="checkbox" className="scale-90" checked={includeBudget} onChange={e=> setIncludeBudget(e.target.checked)} aria-label="Include in budgets" />
            <span>Budget</span>
          </label>
          <Input
            value={budgetCategory}
            onChange={e=> setBudgetCategory(e.target.value)}
            placeholder={includeBudget? 'Category':'(optional)'}
            disabled={!includeBudget}
            className={!includeBudget? 'opacity-40 cursor-not-allowed':''}
          />
        </div>
        <div className="flex flex-col gap-1 w-[150px]">
          <label className="text-[10px] font-medium tracking-wide opacity-70" title="Classification for conscious spending view">Spending class</label>
          <Select value={spendClass} onValueChange={(v:any)=> setSpendClass(v)}>
            <SelectItem value="">(none)</SelectItem>
            <SelectItem value="fixed">fixed</SelectItem>
            <SelectItem value="investments">investments</SelectItem>
            <SelectItem value="savings">savings</SelectItem>
            <SelectItem value="wants">wants</SelectItem>
          </Select>
        </div>
        <div className="ml-auto pb-0 pt-4">
          <Button type="submit" disabled={amount<=0} className="min-w-[70px]">Add</Button>
        </div>
      </div>
      {includeBudget && <div className="text-[10px] sm:text-[11px] text-amber-600">Tracked in Budgets tab.</div>}
    </form>
  )
}

// --- Planned editor dialog ---
function EditPlannedDialog({ item, onClose, onDelete, onDuplicate, onSave, goals, accounts, dynamicAccounts }:{ item: Planned; onClose:()=>void; onDelete:()=>void; onDuplicate:()=>void; onSave:(p:Planned)=>void; goals: EditableGoal[]; accounts: Record<string, number>; dynamicAccounts: string[] }){
  const [draft, setDraft] = useState<Planned>(()=> JSON.parse(JSON.stringify(item)))
  useEffect(()=>{ setDraft(JSON.parse(JSON.stringify(item))) }, [item?.id])
  
  // Create dynamic account list combining default accounts + goal accounts
  const acctOpts = dynamicAccounts
  
  const update = (patch: Partial<Planned>) => setDraft(d=> ({ ...d, ...patch }))
  const toggleBudget = () => {
    if (draft.budgetCategory){
      update({ budgetCategory: undefined })
    } else {
      update({ budgetCategory: draft.label.split(' ')[0] || 'Budget' })
    }
  }
  const setRecurrenceKind = (k: Recurrence['kind']) => update({ recurrence: { kind: k } as any })
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
      <div className="bg-white rounded-lg shadow-lg w-[720px] max-w-full p-4">
        <div className="flex items-center justify-between mb-2">
          <div className="font-semibold">Edit planned</div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={onDuplicate}>Duplicate</Button>
            <Button size="sm" variant="outline" onClick={onDelete}>Delete</Button>
            <Button size="sm" onClick={()=> onSave(sanitizePlanned([draft])[0])}>Save</Button>
            <Button size="sm" variant="outline" onClick={onClose}>Close</Button>
          </div>
        </div>
  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="grid grid-cols-2 gap-2 items-end">
            <div>
              <Label title="Income adds funds, Expense subtracts, Transfer moves between accounts">Type</Label>
              <Select value={draft.type} onValueChange={(v:any)=> update({ type: v })}>
                <SelectItem value="income">income</SelectItem>
                <SelectItem value="expense">expense</SelectItem>
                <SelectItem value="transfer">transfer</SelectItem>
              </Select>
            </div>
            <div>
              <Label>Amount</Label>
              <Input type="number" value={draft.amount} onChange={e=> update({ amount: Number(e.target.value)||0 })} />
            </div>
            <div className="col-span-2">
              <Label>Label</Label>
              <Input value={draft.label} onChange={e=> update({ label: e.target.value })} />
            </div>
            <div>
              <Label>Start</Label>
              <Input type="date" value={draft.start} onChange={e=> update({ start: e.target.value })} />
            </div>
            <div>
              <Label>Active</Label>
              <Button size="sm" variant={draft.active?'secondary':'outline'} onClick={()=> update({ active: !draft.active })}>{draft.active?'On':'Off'}</Button>
            </div>
            <div className="col-span-2">
              <Label title="Classification for conscious spending pie">Spending class</Label>
              <Select value={draft.spendClass||''} onValueChange={(v:any)=> update({ spendClass: v || undefined })}>
                <SelectItem value="">(none)</SelectItem>
                <SelectItem value="fixed">fixed</SelectItem>
                <SelectItem value="investments">investments</SelectItem>
                <SelectItem value="savings">savings</SelectItem>
                <SelectItem value="wants">wants</SelectItem>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 items-end">
            {draft.type!=='transfer' ? (
              <div>
                <Label>Account</Label>
                <Select value={draft.account as any} onValueChange={(v:any)=> update({ account: v, from: undefined, to: undefined })}>
                  {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
                </Select>
              </div>
            ) : (
              <>
                <div>
                  <Label>From</Label>
                  <Select value={draft.from as any} onValueChange={(v:any)=> update({ from: v, account: undefined })}>
                    {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
                  </Select>
                </div>
                <div>
                  <Label>To</Label>
                  <Select value={draft.to as any} onValueChange={(v:any)=> update({ to: v, account: undefined })}>
                    {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
                  </Select>
                </div>
              </>
            )}
            <div className="col-span-2">
              <Label title="How often this repeats">Repeat</Label>
              <Select value={draft.recurrence?.kind||'none'} onValueChange={(v:any)=> setRecurrenceKind(v)}>
                <SelectItem value="none">doesn't repeat</SelectItem>
                <SelectItem value="weekly">weekly</SelectItem>
                <SelectItem value="monthly_fixed">monthly (fixed day)</SelectItem>
                <SelectItem value="monthly_eom">monthly (end of month)</SelectItem>
                <SelectItem value="monthly_lbd">monthly (last business day)</SelectItem>
              </Select>
            </div>
            <div className="col-span-2 flex items-center gap-2 mt-2">
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={!!draft.budgetCategory} onChange={toggleBudget} /> Include in Budgets
              </label>
              {draft.budgetCategory && (
                <Input value={draft.budgetCategory} onChange={e=> update({ budgetCategory: e.target.value })} />
              )}
            </div>
            {draft.recurrence?.kind==='weekly' && (
              <div className="col-span-2">
                <Label>Day of week</Label>
                <Input type="number" value={draft.recurrence.dayOfWeek||0} onChange={e=> update({ recurrence: { ...draft.recurrence, kind:'weekly', dayOfWeek: Math.min(6, Math.max(0, Number(e.target.value)||0)) } })} />
              </div>
            )}
            {draft.recurrence?.kind==='monthly_fixed' && (
              <div className="col-span-2">
                <Label>Day</Label>
                <Input type="number" value={draft.recurrence.day||1} onChange={e=> update({ recurrence: { ...draft.recurrence, kind:'monthly_fixed', day: Math.min(31, Math.max(1, Number(e.target.value)||1)) } })} />
              </div>
            )}
            {draft.recurrence?.kind && draft.recurrence.kind !== 'none' && (
              <div className="col-span-2">
                <Label>Until date (optional)</Label>
                <Input type="date" value={draft.recurrence.until || ''} onChange={e=> update({ recurrence: { ...draft.recurrence, until: e.target.value || undefined } })} placeholder="Leave empty for no end date" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// Inline component for adding a budget actual row
const AddBudgetActualInline: React.FC<{ category:string; defaultAccount: AccountId; onAdd:(amount:number,label:string,date:string,account:AccountId)=>void; monthRange:{start:string; end:string} }> = ({ category, defaultAccount, onAdd, monthRange }) => {
  const fieldId = React.useId()
  const [amount,setAmount] = React.useState('')
  const [label,setLabel] = React.useState('')
  const [date,setDate] = React.useState(()=>{
    const today = iso(new Date())
    if (today < monthRange.start) return monthRange.start
    if (today > monthRange.end) return monthRange.end
    return today
  })
  const [account,setAccount] = React.useState<AccountId>(defaultAccount)
  // Keep date clamped if the selected budget month changes
  React.useEffect(()=>{
    setDate(d=>{
      if (d < monthRange.start) return monthRange.start
      if (d > monthRange.end) return monthRange.end
      return d
    })
  }, [monthRange.start, monthRange.end])
  function submit(){
    const v = parseFloat(amount)
    if (!v || v<=0) return
    onAdd(v, label.trim(), date, account)
    setAmount(''); setLabel('')
  }
  return (
    <form aria-label={`Add expense to ${category}`} onSubmit={e=> { e.preventDefault(); submit() }}
      className="grid min-w-0 grid-cols-1 gap-2 rounded border bg-gray-50 p-2 text-xs min-[360px]:grid-cols-2 sm:flex sm:flex-wrap sm:items-end">
      <div className="col-span-full font-medium text-gray-700 sm:basis-full">Add expense</div>
      <div className="min-w-0 sm:w-24">
        <label htmlFor={fieldId+'-amount'} className="block text-gray-700">Amount</label>
        <input id={fieldId+'-amount'} value={amount} onChange={e=> setAmount(e.target.value)} type="number" min="0.01" step="0.01" className="block w-full min-w-0 rounded border px-2 py-1" placeholder="0.00" />
      </div>
      <div className="min-w-0 sm:w-36">
        <label htmlFor={fieldId+'-label'} className="block text-gray-700">Label</label>
        <input id={fieldId+'-label'} value={label} onChange={e=> setLabel(e.target.value)} type="text" className="block w-full min-w-0 rounded border px-2 py-1" placeholder="Optional" />
      </div>
      <div className="min-w-0 sm:w-40">
        <label htmlFor={fieldId+'-date'} className="block text-gray-700">Date</label>
        <input id={fieldId+'-date'} value={date} min={monthRange.start} max={monthRange.end} onChange={e=> {
          const v = e.target.value
          if (v < monthRange.start) setDate(monthRange.start)
          else if (v > monthRange.end) setDate(monthRange.end)
          else setDate(v)
        }} type="date" className="block w-full min-w-0 max-w-full rounded border px-2 py-1" />
      </div>
      <div className="min-w-0 sm:w-28">
        <label htmlFor={fieldId+'-account'} className="block text-gray-700">Account</label>
        <select id={fieldId+'-account'} value={account} onChange={e=> setAccount(e.target.value as AccountId)} className="block w-full min-w-0 rounded border px-2 py-1">
          <option value="personal">Personal</option>
          <option value="shared">Shared</option>
          <option value="invest">Invest</option>
        </select>
      </div>
      <button type="submit" className="col-span-full w-full rounded bg-emerald-700 px-3 py-1 font-medium text-white disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto" disabled={!amount}>Add</button>
    </form>
  )
}

// --- Global status notifier (toast / modal hybrid) ---
function StatusNotifier({ loading, syncing, pendingCount, offline, error, initial, verified }:{ verified:number; loading:boolean; syncing:boolean; pendingCount:number; offline:boolean; error?: any; initial:boolean }){
  const [recentlyDone, setRecentlyDone] = useState(false)
  const shown=React.useRef(0)
  useEffect(()=>{
    if(verified<=shown.current || loading || syncing || error || offline) { setRecentlyDone(false); return }
    shown.current=verified
    setRecentlyDone(true)
    const t=setTimeout(()=>setRecentlyDone(false),2200)
    return ()=>clearTimeout(t)
  }, [verified,loading,syncing,error,offline])

  // Full-screen modal during very first load for clearer feedback
  if (initial && loading){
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
  let tone: 'info'|'warn'|'error'|'ok' = 'info'
  let msg = ''
  if (error){ tone='error'; msg='Could not verify the plan. Check your connection or reload to review changes.' }
  else if (offline){ tone='warn'; msg='Offline – working locally. Sync will resume automatically.' }
  else if (loading){ tone='info'; msg='Loading…' }
  else if (syncing){ tone='info'; msg = pendingCount>1 ? `Syncing ${pendingCount} changes…` : 'Syncing change…' }
  else if (recentlyDone){ tone='ok'; msg='Plan save verified' }
  else return null

  const baseCls = 'flex max-w-full items-center gap-3 rounded-full shadow-lg px-4 py-2 text-sm border'
  const toneCls = tone==='error' ? 'bg-red-600 text-white border-red-700' : tone==='warn' ? 'bg-amber-500 text-black border-amber-600' : tone==='ok' ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-gray-900 text-white border-gray-800'

  return (
    <div aria-live="polite" className="pointer-events-none fixed z-[55] inset-x-0 bottom-3 flex justify-center px-3 md:inset-x-auto md:right-4 md:bottom-4 md:justify-end md:px-0">
      <div className={`${baseCls} ${toneCls} backdrop-blur-md`}> 
        {(loading || syncing) && <Spinner small />}
        {tone==='ok' && <span className="inline-block w-2 h-2 rounded-full bg-emerald-300" />}
        {tone==='warn' && <span className="inline-block w-2 h-2 rounded-full bg-black/40" />}
        {tone==='error' && <span className="inline-block w-2 h-2 rounded-full bg-white/70" />}
        <span>{msg}</span>
      </div>
    </div>
  )
}

function Spinner({ small, className='' }:{ small?:boolean; className?:string }){
  const size = small ? 'h-4 w-4' : 'h-8 w-8'
  return (
    <div className={`relative ${size} ${className}`} role="progressbar" aria-label="Loading">
      <div className="absolute inset-0 rounded-full border-2 border-gray-200" aria-hidden="true" />
      <div className="absolute inset-0 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" aria-hidden="true" />
    </div>
  )
}

// --- Balances Management Panel ---
function BalancesManagementPanel({
  accounts,
  balancesStart,
  onUpdateBalance,
  onAddAccount,
  onRemoveAccount,
  onUpdateBalancesStart
}: {
  accounts: Record<string, number>
  balancesStart: string
  onUpdateBalance: (accountId: string, balance: number) => void
  onAddAccount: (accountId: string, balance: number) => void
  onRemoveAccount: (accountId: string) => void
  onUpdateBalancesStart: (date: string) => void
}) {
  const [newAccountName, setNewAccountName] = useState<string>('')
  const [newAccountBalance, setNewAccountBalance] = useState<number>(0)
  const [showAddForm, setShowAddForm] = useState<boolean>(false)

  const handleAddAccount = () => {
    if (newAccountName.trim() && !accounts.hasOwnProperty(newAccountName.trim())) {
      const accountId = newAccountName.trim().toLowerCase().replace(/\s+/g, '_')
      onAddAccount(accountId, newAccountBalance)
      setNewAccountName('')
      setNewAccountBalance(0)
      setShowAddForm(false)
    }
  }

  const sortedAccountEntries = Object.entries(accounts).sort(([a], [b]) => {
    // Sort core accounts first, then alphabetically
    const aCoreRequired = isCoreRequiredAccount(a)
    const bCoreRequired = isCoreRequiredAccount(b)
    if (aCoreRequired && !bCoreRequired) return -1
    if (!aCoreRequired && bCoreRequired) return 1
    return a.localeCompare(b)
  })

  const totalBalanceEUR = useMemo(() => Object.values(accounts).reduce((a, b) => a + (Number(b) || 0), 0), [accounts])

  return (
    <div className="space-y-4">
      {/* Header / controls */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1">
          <label className="text-[10px] font-medium tracking-wide uppercase opacity-60">Balances as of</label>
          <input type="date" value={balancesStart} onChange={e => onUpdateBalancesStart(e.target.value)} className="border rounded px-2 py-1 text-sm" />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-[10px] font-medium tracking-wide uppercase opacity-60">Total</label>
          {/* Styled like an input, but read-only & not focusable to avoid implying manual edit */}
          <Input
            readOnly
            tabIndex={-1}
            aria-readonly="true"
            value={totalBalanceEUR.toLocaleString(undefined,{style:'currency',currency:'EUR'})}
            className="text-sm font-semibold tabular-nums pointer-events-none bg-gray-50"
          />
        </div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowAddForm(s=>!s)}>{showAddForm? 'Cancel':'Add Account'}</Button>
        </div>
        {showAddForm && (
          <div className="basis-full bg-white/70 border border-gray-200 rounded-md p-3 flex flex-wrap items-end gap-3 shadow-sm">
            <div className="flex flex-col gap-1 grow min-w-[160px]">
              <label className="text-[10px] font-medium tracking-wide uppercase opacity-60">Account name</label>
              <Input placeholder="e.g. Trip Fund" value={newAccountName} onChange={e=> setNewAccountName(e.target.value)} onKeyDown={e=> e.key==='Enter' && handleAddAccount()} />
            </div>
            <div className="flex flex-col gap-1 w-[140px]">
              <label className="text-[10px] font-medium tracking-wide uppercase opacity-60">Starting balance</label>
              <Input type="number" value={newAccountBalance} onChange={e=> setNewAccountBalance(Number(e.target.value)||0)} onKeyDown={e=> e.key==='Enter' && handleAddAccount()} />
            </div>
            <div className="pt-4 flex gap-2">
              <Button size="sm" disabled={!newAccountName.trim()} onClick={handleAddAccount}>Add</Button>
              <Button size="sm" variant="outline" onClick={()=> { setShowAddForm(false); setNewAccountName(''); }}>Close</Button>
            </div>
          </div>
        )}
      </div>

      {/* Accounts grid */}
      <div className="grid gap-2 sm:gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
        {sortedAccountEntries.map(([accountId, balance]) => {
          const isCore = isCoreRequiredAccount(accountId)
          const displayName = accountId.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())
          return (
            <div key={accountId} className={`group relative rounded-md border bg-white/60 backdrop-blur-sm px-3 py-2 flex flex-col gap-1 shadow-sm ${isCore? 'border-blue-200':'border-gray-200 hover:border-gray-300'}`}>
              <div className="flex items-center gap-2">
                <div className="font-medium text-sm truncate" title={displayName}>{displayName}</div>
                {isCore && <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 tracking-wide">Required</span>}
                {!isCore && (
                  <button
                    onClick={()=> onRemoveAccount(accountId)}
                    className="ml-auto text-[11px] text-red-500 opacity-0 group-hover:opacity-100 transition px-1 py-0.5 rounded hover:bg-red-50"
                    aria-label={`Remove ${displayName}`}
                  >×</button>
                )}
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-medium tracking-wide uppercase opacity-60">Balance</label>
                <Input
                  type="number"
                  value={balance}
                  onChange={e=> onUpdateBalance(accountId, Number(e.target.value)||0)}
                  className="w-full tabular-nums"
                />
              </div>
            </div>
          )
        })}
      </div>
      <div className="text-[11px] text-gray-500 pt-1">Edit balances inline; required accounts cannot be removed. Totals update instantly.</div>
    </div>
  )
}

// --- Flow Analysis Panel (In / Out breakdown for filtered period) ---
function FlowAnalysisPanel({ start, end, projection, dynamicAccounts, accounts }:{ start:string; end:string; projection:any; dynamicAccounts:string[]; accounts:Record<string,number> }){
  const [selectedAccount, setSelectedAccount] = useState<string>('all')
  const [expandedAccounts, setExpandedAccounts] = useState<Set<string>>(new Set())

  // Filter transactions within the window
  const windowTxs = useMemo(()=> (projection.txs||[]).filter((t:any)=> t.date>=start && t.date<=end), [projection.txs, start, end])

  // Get transactions for a specific account
  const getTransactionsForAccount = useCallback((accountId: string) => {
    return windowTxs.filter((tx: any) => {
      if (tx.type === 'income' || tx.type === 'expense') {
        return (tx.account || 'personal') === accountId
      } else if (tx.type === 'transfer') {
        return tx.from === accountId || tx.to === accountId
      }
      return false
    }).sort((a: any, b: any) => b.date.localeCompare(a.date))
  }, [windowTxs])

  const flow = useMemo(() => {
    const closing = projection.days.find((d: any) => d.date === end) || accounts
    return rangeFlow(windowTxs, closing, dynamicAccounts)
  }, [windowTxs, dynamicAccounts, projection.days, end, accounts])
  const perAccount = flow.rows

  // Filter accounts based on selection
  const filteredAccounts = useMemo(() => {
    if (selectedAccount === 'all') return perAccount
    return perAccount.filter(acc => acc.id === selectedAccount)
  }, [perAccount, selectedAccount])

  const toggleAccountExpansion = (accountId: string) => {
    setExpandedAccounts(prev => {
      const next = new Set(prev)
      if (next.has(accountId)) {
        next.delete(accountId)
      } else {
        next.add(accountId)
      }
      return next
    })
  }

  const totalIn = selectedAccount === 'all' ? flow.in : filteredAccounts.reduce((a,b)=> a+b.in, 0)
  const totalOut = selectedAccount === 'all' ? flow.out : filteredAccounts.reduce((a,b)=> a+b.out, 0)
  const net = totalIn - totalOut

  return (
    <div className="space-y-5">
      <div className="text-xs text-gray-600">All-account totals exclude internal transfers. Expand a row to see both cash movements and transfers.</div>
      {/* KPI strip & filter (mobile-first stacking) */}
      <div className="flex flex-col lg:flex-row gap-4 lg:items-end">
        <div className="flex-1 grid grid-cols-3 gap-2 sm:gap-3 text-center">
          <FlowStat label="In" value={totalIn} tone="in" />
          <FlowStat label="Out" value={totalOut} tone="out" />
          <FlowStat label="Net" value={net} tone={net>=0?'net':'risk'} />
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="min-w-[160px]">
            <label className="block text-[10px] font-medium tracking-wide uppercase opacity-60 mb-1">Account</label>
            <Select value={selectedAccount} onValueChange={(value) => {
              setSelectedAccount(value)
              sendTelemetry({ event: 'flow_account_filter_changed', account: value })
            }} className="w-full">
              <SelectItem value="all">All accounts</SelectItem>
              {dynamicAccounts.map(accountId => (
                <SelectItem key={accountId} value={accountId}>
                  {accountId.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                </SelectItem>
              ))}
            </Select>
          </div>
          <div className="text-[11px] text-gray-500 max-w-xs leading-snug sm:mt-0">Planned + one‑offs over range. Transfers: Out → source, In ← destination.</div>
        </div>
      </div>
      {/* Table / card hybrid for responsiveness */}
      <div className="border rounded-lg overflow-x-auto max-w-full" role="region" aria-label="Cash flow by account" tabIndex={0}>
        <table className="w-full min-w-[22rem] text-xs md:text-sm">
          <thead className="bg-gray-50 text-gray-600 sticky top-0 z-10">
            <tr>
              <th className="text-left font-medium px-3 py-2 w-[46%] sm:w-auto">Account</th>
              <th className="text-right font-medium px-3 py-2">In</th>
              <th className="text-right font-medium px-3 py-2">Out</th>
              <th className="text-right font-medium px-3 py-2">Net</th>
              <th className="text-right font-medium px-3 py-2 hidden md:table-cell">Open / Close</th>
            </tr>
          </thead>
          <tbody className="divide-y relative">
            {filteredAccounts.map(r=>{
              const netTone = r.net>0 ? 'text-emerald-600' : r.net<0 ? 'text-red-600' : 'text-gray-600'
              const isExpanded = expandedAccounts.has(r.id)
              const accountTxs = getTransactionsForAccount(r.id)
              const hasTransactions = accountTxs.length > 0
              
              return (
                <React.Fragment key={r.id}>
                  <tr className="hover:bg-gray-50/60">
                    <td className="px-2 sm:px-3 py-2 font-medium capitalize">
                      <div className="flex items-start sm:items-center gap-2">
                        {hasTransactions && (
                          <button
                            onClick={() => toggleAccountExpansion(r.id)}
                            className={`group shrink-0 h-6 w-6 inline-flex items-center justify-center rounded-md transition bg-transparent border-0 text-gray-600 hover:text-black hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-1 ${isExpanded ? 'rotate-90' : ''}`}
                            style={{ color: 'rgb(75 85 99)', backgroundColor: 'transparent' }}
                            aria-expanded={isExpanded}
                            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${r.id} transactions`}
                          >
                            <span className="transition-transform" aria-hidden>▶</span>
                          </button>
                        )}
                        <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2 min-w-0 flex-1">
                          <span className="truncate" title={r.id.replace(/_/g,' ')}>{r.id.replace(/_/g,' ')}</span>
                          {hasTransactions && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600 mt-0.5 sm:mt-0">{accountTxs.length}</span>
                          )}
                          <span className="md:hidden text-[10px] text-gray-500">{fmtEUR(r.opening)} → {fmtEUR(r.closing)}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 sm:px-3 py-2 text-right tabular-nums text-emerald-600">{fmtEUR(r.in)}</td>
                    <td className="px-2 sm:px-3 py-2 text-right tabular-nums text-red-600">{fmtEUR(r.out)}</td>
                    <td className={`px-2 sm:px-3 py-2 text-right tabular-nums font-semibold ${netTone}`}>{fmtEUR(r.net)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-gray-500 hidden md:table-cell">{fmtEUR(r.opening)} / {fmtEUR(r.closing)}</td>
                  </tr>
                  {isExpanded && hasTransactions && (
                    <tr>
                      <td colSpan={5} className="px-0 py-0 bg-gray-50/40">
                        <div className="mx-1 sm:mx-3 mb-2 border-l-2 border-gray-200 bg-gray-50/70 rounded-r-md">
                          <div className="max-h-56 overflow-y-auto overscroll-contain scroll-smooth">
                            <div className="divide-y divide-gray-200">
                              {accountTxs.map((tx: any, idx: number) => {
                                const isInflow = (tx.type === 'income') || 
                                                (tx.type === 'transfer' && tx.to === r.id)
                                const isOutflow = (tx.type === 'expense') || 
                                                 (tx.type === 'transfer' && tx.from === r.id)
                                const flowType = isInflow ? 'in' : isOutflow ? 'out' : 'neutral'
                                const flowSymbol = isInflow ? '+' : isOutflow ? '−' : '='
                                const flowColor = isInflow ? 'text-emerald-600' : isOutflow ? 'text-red-600' : 'text-gray-500'
                                
                                let description = tx.label || 'Transaction'
                                if (tx.type === 'transfer') {
                                  if (tx.from === r.id) {
                                    description = `${description} → ${tx.to?.replace(/_/g, ' ')}`
                                  } else {
                                    description = `${description} ← ${tx.from?.replace(/_/g, ' ')}`
                                  }
                                }
                                
                                return (
                                  <div key={idx} className="px-3 sm:px-4 py-1.5 flex items-center justify-between text-[11px] sm:text-xs hover:bg-white/70 transition-colors">
                                    <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                                      <span className="opacity-60 text-[10px] tabular-nums font-mono w-11 flex-shrink-0">{tx.date.slice(5).replace('-', '/')}</span>
                                      <span className="truncate" title={description}>{description}</span>
                                      <span className={`text-[9px] px-1.5 py-0.5 rounded-full ${
                                        tx.type === 'income' ? 'bg-emerald-100 text-emerald-700' :
                                        tx.type === 'expense' ? 'bg-red-100 text-red-700' :
                                        'bg-gray-200 text-gray-700'
                                      }`}>{status(tx)} · {tx.treatment || tx.budgetCategory || tx.type}</span>
                                    </div>
                                    <div className={`font-semibold tabular-nums flex items-center gap-1 ${flowColor}`}>
                                      <span className="text-[10px]">{flowSymbol}</span>
                                      <span>{fmtEUR(tx.amount)}</span>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              )
            })}
            {filteredAccounts.length===0 && (
              <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-500">No activity in this range.</td></tr>
            )}
          </tbody>
          <tfoot>
            <tr className="bg-gray-50 font-medium">
              <td className="px-3 py-2 text-right">{selectedAccount === 'all' ? 'External' : 'Totals'}</td>
              <td className="px-3 py-2 text-right tabular-nums text-emerald-600">{fmtEUR(totalIn)}</td>
              <td className="px-3 py-2 text-right tabular-nums text-red-600">{fmtEUR(totalOut)}</td>
              <td className={`px-3 py-2 text-right tabular-nums font-semibold ${net>=0?'text-emerald-600':'text-red-600'}`}>{fmtEUR(net)}</td>
              <td className="px-3 py-2 hidden md:table-cell" />
            </tr>
          </tfoot>
        </table>
      </div>
  {/* Sparkline removed per UI refinement request */}
    </div>
  )
}

function FlowStat({ label, value, tone }:{ label:string; value:number; tone:'in'|'out'|'net'|'risk' }){
  const toneCls = tone==='in' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : tone==='out' ? 'bg-red-50 text-red-700 border-red-200' : tone==='risk' ? 'bg-red-100 text-red-700 border-red-300' : value>=0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-100 text-gray-700 border-gray-300'
  return (
    <div className={`rounded-lg border px-3 py-2 flex flex-col items-center justify-center shadow-sm ${toneCls}`}>
      <div className="text-[10px] tracking-wide uppercase font-medium opacity-70">{label}</div>
      <div className="text-sm sm:text-base font-semibold tabular-nums">{fmtEUR(value)}</div>
    </div>
  )
}
