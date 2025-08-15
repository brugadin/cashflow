import React, { useMemo, useState, useEffect, useCallback } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectItem } from '@/components/ui/select'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, PieChart, Pie, Cell, BarChart, Bar, Legend } from 'recharts'
import { syncGoalsIntoPlanned, isOnTrack as goalIsOnTrack, requiredMonthly as goalRequiredMonthly, estimateEta as goalEstimateEta, clampBorrowAmount } from '@/lib/goals'
import type { Planned as GoalPlanned, Goal as GoalModel } from '@/lib/goals'
import { usePersistedState, useUserData, useSyncStatus } from '@/hooks/usePersistedState'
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
  fmtEUR,
  recurrenceSummary,
  Recurrence,
  monthDateRange,
  isCoreRequiredAccount,
  getDefaultAccountsForNewUser,
  ensureCoreAccounts,
} from '@/planner/model'
import { simulate, computeProfitSeries } from '@/planner/sim'
import { sendTelemetry } from '@/planner/telemetry'

// The user's provided Planner code with minimal adjustments to imports and icons.
// Note: Lucide icons Settings, Plus, Trash2 aren't used here to keep footprint small; swap or add as needed.

// --- Utilities ---
// Default filter window: today -> +3 months (previously was ~12 months fixed)
const today = new Date()
const startDefault = today
const endDefault = new Date(today.getFullYear(), today.getMonth() + 3, today.getDate())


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
  // Persisted simulation filter window (cross-device)
  // Stable memoized default to avoid re-instantiating the object each render (prevents
  // the persistence hook effect from re-running unnecessarily and causing flicker when
  // backend initially returns null).
  const dateRangeDefault = React.useMemo(()=> ({ start: iso(startDefault), end: iso(endDefault) }), [])
  const { data: dateRange, setData: setDateRange, isLoading: dateRangeLoading, error: dateRangeError, isOffline: dateRangeOffline } = usePersistedState<{ start:string; end:string }>(
    'date_range',
    dateRangeDefault
  )
  const start = dateRange.start || iso(startDefault)
  const end = dateRange.end || iso(endDefault)
  const setStart = (v:string)=> setDateRange(dr=> ({ ...dr, start: v }))
  const setEnd = (v:string)=> setDateRange(dr=> ({ ...dr, end: v }))
  // Balances have their own effective start date, independent from the filter
  const [balancesStart, setBalancesStart] = useState<string>(()=>{
    try{ return localStorage.getItem('planner_balances_start') || iso(startDefault) }catch{ return iso(startDefault) }
  })
  
  // Persist balancesStart to localStorage when it changes
  useEffect(() => {
    try {
      localStorage.setItem('planner_balances_start', balancesStart)
    } catch (error) {
      console.warn('Failed to persist balancesStart to localStorage:', error)
    }
  }, [balancesStart])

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
    showScens: { bear: false, base: true, bull: true },
    priorities: { reduceWants: true, smoothEOM: true, keepETF: true }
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

  // Budget actual expense entries (do NOT directly affect cashflow unless overspend)
  type BudgetActual = { id: string; date: string; category: string; amount: number; account?: AccountId; label?: string }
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
    showScens: { bear: boolean; base: boolean; bull: boolean }
    priorities: { reduceWants: boolean; smoothEOM: boolean; keepETF: boolean }
  }>('ui_preferences', defaultUiPrefs)

  // Sync status for UI feedback
  const { pendingCount, hasPendingSync } = useSyncStatus()
  const { migrateFromLocalStorage } = useUserData()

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
  const setShowCats = (value: any) => setUiPrefs(prev => ({ ...prev, showCats: value }))
  const showScens = uiPrefs.showScens || { bear: false, base: true, bull: true }
  const setShowScens = (value: any) => setUiPrefs(prev => ({ ...prev, showScens: value }))
  const priorities = uiPrefs.priorities || { reduceWants: true, smoothEOM: true, keepETF: true }
  const setPriorities = (value: any) => setUiPrefs(prev => ({ ...prev, priorities: value }))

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
  const [settings, setSettings] = useState<SettingsState>(()=>{
    const saved = localStorage.getItem('planner_settings')
    try{ return ensureSettings(saved ? JSON.parse(saved) : defaultSettings) } catch{ return ensureSettings(defaultSettings) }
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
  sendTelemetry({ event:'plan_backup_downloaded' })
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
          sendTelemetry({ event:'plan_backup_restored', planned: nextPlanned.length, oneOffs: nextOneOffs.length })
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
  const [panel, setPanel] = useState<'safety'|'balances'|'oneoff'|'recurring'|'settings'>('safety')
  const [plannedQuery, setPlannedQuery] = useState<string>('')
  const [plannedActiveOnly, setPlannedActiveOnly] = useState<boolean>(false)
  // Reordered main tabs: Budgets → Goals → Planned → Editor (per request)
  const [mainTab, setMainTab] = useState<'planned'|'budgets'|'goals'|'editor'>(()=>{
    const t = sessionStorage.getItem('planner.initialTab') as any
    // Default now Budgets if no stored preference
    return t==='editor' ? 'editor' : t==='planned' ? 'planned' : t==='goals' ? 'goals' : 'budgets'
  })
  const [budgetMonth, setBudgetMonth] = useState<string>(()=>{
    const d = new Date(); return d.toISOString().slice(0,7)
  })
  const [chartTab, setChartTab] = useState<'projection'|'balances'|'allocation'>('projection')
  const [editPlanned, setEditPlanned] = useState<Planned|null>(null)

  // Migration effect - run once to migrate localStorage data to database
  useEffect(() => {
    const performMigration = async () => {
      try {
        const migrationKey = 'tacp.v2.migratedToDatabase'
        if (!localStorage.getItem(migrationKey)) {
          console.log('Performing one-time migration from localStorage to database...')
          await migrateFromLocalStorage()
          localStorage.setItem(migrationKey, new Date().toISOString())
          console.log('Migration completed successfully')
        }
      } catch (error) {
        console.error('Migration failed:', error)
      }
    }

    performMigration()
  }, [migrateFromLocalStorage])

  // derive planned with goals auto-contributions injected
  const stableGoals = useMemo(() => goals, [JSON.stringify(goals)])
  useEffect(()=>{
    try{
      const adaptedPlanned = sanitizePlanned(planned) as unknown as GoalPlanned[]
      const adaptedGoals = (stableGoals||[]) as unknown as GoalModel[]
      const next = syncGoalsIntoPlanned(adaptedPlanned, adaptedGoals, start) as unknown as Planned[]
       if (JSON.stringify(next) !== JSON.stringify(planned)){
         setPlanned(next)
       }
     }catch{}
   }, [stableGoals, start])

  // Load server-side config override if present
  useEffect(()=>{
    fetch('/api/config/planner_settings').then(r=>r.json()).then((res)=>{
      if (res && res.value){
        setSettings((s)=> {
          const currentSettings = s || defaultSettings
          return ensureSettings({ ...currentSettings, ...res.value })
        })
      }
      setServerConfigLoaded(true)
    }).catch(()=>{
      setServerConfigLoaded(true)
    })
  fetch('/api/config/planner_ui_defaults').then(r=>r.json()).then((res)=>{
      if (res && res.value){
        const v = res.value || {}
        if (v.showCats) setShowCats((s)=> ({ ...s, ...v.showCats }))
        if (v.showScens) setShowScens((s)=> ({ ...s, ...v.showScens }))
      }
    }).catch(()=>{})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Mark initial load complete when ALL data sources (including date range) are loaded AND stable
  // This prevents telemetry explosion during startup
  useEffect(() => {
    if (serverConfigLoaded && !dateRangeLoading && !accountsLoading && !plannedLoading && !oneOffsLoading && !goalsLoading && !uiPrefsLoading && !budgetActualsLoading) {
      const timeoutId = setTimeout(() => setIsInitialLoad(false), 500)
      return () => clearTimeout(timeoutId)
    }
  }, [serverConfigLoaded, dateRangeLoading, accountsLoading, plannedLoading, oneOffsLoading, goalsLoading, uiPrefsLoading, budgetActualsLoading])

  // Keep balances start in localStorage for now (session-specific)
  useEffect(()=>{ try{ localStorage.setItem('planner_balances_start', balancesStart) }catch{} }, [balancesStart])
  
  // Persist overdraft settings server-side so they survive devices/sessions
  useEffect(()=>{
    const payload = {
      overdraftLimit: settings.overdraftLimit,
      guardrailFloor: settings.guardrailFloor,
      autoProtectFloor: settings.autoProtectFloor,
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
  }, [settings.overdraftLimit, settings.guardrailFloor, settings.autoProtectFloor])

  // Budget integration is now handled directly in simulation via expandPlanned
  // This replaces the previous overspend synthetic one-offs approach
  // Convert all budget actuals to one-off transactions
  // The simulation reduces recurring expenses by these amounts, and also adds the actuals as discrete transactions
  const budgetActualOneOffs = useMemo(() => {
    const result: OneOff[] = []
    
    // Convert each budget actual to a one-off transaction
    for (const actual of budgetActuals) {
      // Find the planned expense that matches this budget category to get the account and spendClass
      const matchingPlanned = planned.find(p => p.budgetCategory === actual.category && p.account)
      const account: AccountId = actual.account || (matchingPlanned as any)?.account || 'personal'
      
      const oneOff: OneOff = {
        id: `budgetactual-${actual.id}`,
        date: actual.date,
        type: 'expense',
        amount: actual.amount,
        account: account,
        label: actual.label || `${actual.category} expense`,
        budgetCategory: actual.category,
        // Copy spendClass from the matching planned item so conscious spending calculation works correctly
        spendClass: (matchingPlanned as any)?.spendClass
      }
      result.push(oneOff)
    }
    
    return result
  }, [budgetActuals, planned])

  const projection = useMemo(() => {
    // Ensure simulation starts early enough to capture all transactions in the view window
    const viewStartDate = new Date(start);
    const balancesStartDate = new Date(balancesStart);
    
    // Ensure accounts include all accounts needed for goals and planned items
    const safeAccounts = ensureAccountsForGoals(accounts, goals || [], planned);
    
    // Find the earliest planned transaction that might affect the view window
    const earliestRelevantDate = planned.reduce((earliest, p) => {
      if (!p.active) return earliest;
      const pStart = new Date(p.start);
      
      // For recurring transactions, we need to check if they could generate events in the view window
      if (p.recurrence && p.recurrence.kind !== 'none') {
        // For weekly/monthly recurring, they might have started before the view but generate events within it
        // Use the earlier of the planned start or one period before the view start
        if (p.recurrence.kind === 'weekly') {
          const weekBefore = new Date(viewStartDate);
          weekBefore.setDate(weekBefore.getDate() - 7);
          return new Date(Math.min(earliest.getTime(), pStart.getTime(), weekBefore.getTime()));
        } else if (p.recurrence.kind.startsWith('monthly')) {
          const monthBefore = new Date(viewStartDate);
          monthBefore.setMonth(monthBefore.getMonth() - 1);
          return new Date(Math.min(earliest.getTime(), pStart.getTime(), monthBefore.getTime()));
        }
      }
      
      // For one-time transactions, just use their start date
      return new Date(Math.min(earliest.getTime(), pStart.getTime()));
    }, balancesStartDate);
    
    // Use the earliest of: balancesStart, view start, or earliest relevant transaction
    const effectiveStart = new Date(Math.min(balancesStartDate.getTime(), viewStartDate.getTime(), earliestRelevantDate.getTime()));
    
    // Pass budget actuals to simulation for integrated budget handling
    // Also include any overspend one-offs from budget actuals
    const mergedOneOffs = [...oneOffs, ...budgetActualOneOffs]
    return simulate(safeAccounts, planned, mergedOneOffs, effectiveStart, new Date(end), settings, budgetActuals);
  }, [accounts, planned, oneOffs, balancesStart, start, end, settings, goals, budgetActuals, budgetActualOneOffs])
  
  // KPI projection: independent 12-month horizon from balancesStart (decoupled from the view filter)
  const kpiEndDate = useMemo(()=> addMonths(new Date(balancesStart), 12), [balancesStart])
  const kpiProjection = useMemo(()=> {
    // Ensure accounts include all accounts needed for goals and planned items
    const safeAccounts = ensureAccountsForGoals(accounts, goals || [], planned);
    // Pass budget actuals to KPI simulation for consistent budget handling
    const kpiMergedOneOffs = [...oneOffs, ...budgetActualOneOffs]
    return simulate(safeAccounts, planned, kpiMergedOneOffs, new Date(balancesStart), kpiEndDate, settings, budgetActuals)
  }, [accounts, planned, oneOffs, balancesStart, kpiEndDate, settings, goals, budgetActuals, budgetActualOneOffs])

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
    const windowLast = viewDays[viewDays.length - 1] as any
    const last = (windowLast || projection.days[projection.days.length - 1]) as any
    if (!last) return [] as { key:string; name:string; value:number; color:string }[]
    const keys = dynamicAccounts
    const rows = keys.map((k)=> ({ key: k, name: k.replace(/_/g,' '), value: Math.max(0, Number(last[k]||0)), color: PIE_COLORS[k] || '#94a3b8' }))
    // Hide tiny/zero segments
    return rows.filter(r=> r.value > 0.01)
  }, [viewDays, projection.days, dynamicAccounts])
  const endTotal = useMemo(()=> endBalancesData.reduce((a,b)=> a + b.value, 0), [endBalancesData])

  // Conscious spending aggregation (Fixed / Investments / Savings / Wants) over current filtered range (pie segments)
  const consciousSpending = useMemo(()=>{
    const sums: Record<'fixed'|'investments'|'savings'|'wants', number> = { fixed:0, investments:0, savings:0, wants:0 }
    
    // Helper to get full planned budget for category for a month (ignoring budget reductions)
    function getFullPlannedFor(cat: string, year: number, month: number) {
      let total = 0
      for (const p of planned) {
        if (!p.active || p.type !== 'expense' || p.budgetCategory !== cat) continue
        if (p.recurrence?.kind === 'weekly') {
          const daysInMonth = new Date(year, month, 0).getDate()
          const weeksInMonth = Math.round(daysInMonth / 7)
          total += p.amount * weeksInMonth
        } else {
          total += p.amount
        }
      }
      return total
    }
    
    // Helper to determine if a transaction belongs to a budget category
    function getBudgetCategoryForTransaction(transaction: any) {
      // Check if the transaction ID matches a planned item with a budget category
      for (const p of planned) {
        if (p.budgetCategory && transaction.id?.startsWith(p.id + '-')) {
          return p.budgetCategory
        }
      }
      return null
    }
    
    // First pass: collect all budget actuals to calculate overspend
    const monthlyBudgetActuals: Record<string, Record<string, number>> = {}
    for (const a of budgetActuals) {
      const aDate = new Date(a.date)
      if (aDate < new Date(start) || aDate > new Date(end)) continue
      
      const ym = a.date.slice(0, 7)
      monthlyBudgetActuals[ym] = monthlyBudgetActuals[ym] || {}
      monthlyBudgetActuals[ym][a.category] = (monthlyBudgetActuals[ym][a.category] || 0) + a.amount
    }

    // First, identify all budget categories in the date range and process them once
    const budgetCategoriesInRange = new Set<string>()
    for (const t of projection.txs) {
      if (t.date < start || t.date > end) continue
      if ((t as any).budgetCategory) {
        budgetCategoriesInRange.add((t as any).budgetCategory)
      }
    }
    
    // Process each budget category exactly once to add full planned amount + overspend
    const processedBudgetCategories = new Set<string>()
    for (const category of budgetCategoriesInRange) {
      // Skip if we've already processed this category in this calculation
      if (processedBudgetCategories.has(category)) {
        continue
      }
      processedBudgetCategories.add(category)
      
      // Find a transaction with this budget category to get the spendClass
      const sampleTransaction = projection.txs.find(t => 
        t.date >= start && t.date <= end && (t as any).budgetCategory === category
      )
      
      if (!sampleTransaction) continue
      
      const cls = (sampleTransaction as any).spendClass as keyof typeof sums | undefined
      if (!cls || sums[cls] == null) continue
      
      // Get the date for this category (use first transaction's date)
      const tDate = new Date(sampleTransaction.date)
      const fullPlanned = getFullPlannedFor(category, tDate.getFullYear(), tDate.getMonth() + 1)
      
      // Calculate overspend
      const ym = `${tDate.getFullYear()}-${(tDate.getMonth() + 1).toString().padStart(2, '0')}`
      const actualAmount = monthlyBudgetActuals[ym]?.[category] || 0
      const overspend = Math.max(0, actualAmount - fullPlanned)
      
      // Add the full planned amount
      sums[cls] += fullPlanned
      
      // Check for overspend and add that too
      if (overspend > 0) {
        sums[cls] += overspend
      }
    }

    // Process all other transactions (skip budget-related ones since we handled them above)
    for (const t of projection.txs){
      if (t.date < start || t.date > end) continue
      
      // Skip all transactions with budget categories (we processed them above)
      if ((t as any).budgetCategory) {
        continue
      }
      
      // Also skip regular planned transactions if they belong to a budget category we already processed
      const transactionBudgetCategory = getBudgetCategoryForTransaction(t)
      if (transactionBudgetCategory && budgetCategoriesInRange.has(transactionBudgetCategory)) {
        continue
      }
      
      const cls = (t as any).spendClass as keyof typeof sums | undefined
      
      // Handle all other transactions normally
      if (t.type==='expense'){
        // Directly classified expense
        if (cls && sums[cls] != null) {
          sums[cls] += t.amount
        }
      } else if (t.type==='transfer'){
        // If user explicitly classified the transfer, respect that (e.g., personal->shared marked Fixed)
        if (cls && sums[cls] != null) {
          sums[cls] += t.amount
        } else {
          // Otherwise infer Investments / Savings from destination accounts
          if (t.to==='invest') {
            sums.investments += t.amount
          } else if (['dr_flights','dr_resort','dr_car','dr_excursions','ski_fund'].includes(String(t.to))) {
            sums.savings += t.amount
          }
        }
      }
    }
    
    const segments = [
      { key:'fixed', label:'Fixed', value: sums.fixed, color:'#64748b' },
      { key:'investments', label:'Investments', value: sums.investments, color:'#2563eb' },
      { key:'savings', label:'Savings', value: sums.savings, color:'#16a34a' },
      { key:'wants', label:'Wants', value: sums.wants, color:'#d97706' }
    ]
    return segments.filter(s=> s.value > 0.01)
  }, [projection.txs, start, end, budgetActuals, planned])
  const consciousTotal = useMemo(()=> consciousSpending.reduce((a,b)=> a + b.value, 0), [consciousSpending])

  // send lightweight telemetry on settings change and one-off additions
  // Use JSON.stringify to compare settings deeply and avoid infinite loops
  // Skip telemetry during initial load to prevent spam
  const settingsJson = JSON.stringify(settings)
  useEffect(()=> { 
    if (!isInitialLoad) {
      sendTelemetry({ event:'settings_changed', settings })
    }
  }, [settingsJson, isInitialLoad])
  
  useEffect(()=>{
    if (!isInitialLoad) {
      sendTelemetry({ event:'planned_changed', plannedCount: planned.length })
    }
  }, [planned.length, isInitialLoad])
  
  useEffect(()=>{
    if (!isInitialLoad) {
      sendTelemetry({ event:'date_range_changed', start, end })
    }
  }, [start, end, isInitialLoad])
  
  useEffect(()=>{
    if (!isInitialLoad) {
      sendTelemetry({ event:'ui_toggle', showCats, showScens })
    }
  }, [showCats, showScens, isInitialLoad])

  // Post current risk zone for analysis (use KPI horizon)
  // Skip telemetry during initial load to prevent spam
  useEffect(()=>{
    if (!isInitialLoad) {
      const kpiMinPersonal = Math.min(...kpiProjection.days.map((d:any)=>d.personal))
      const riskZone = kpiMinPersonal < settings.overdraftLimit ? 'overdraft' : kpiMinPersonal < settings.guardrailFloor ? 'guardrail' : 'ok'
      sendTelemetry({ event:'risk_status', minPersonal: kpiMinPersonal, overdraftLimit: settings.overdraftLimit, guardrailFloor: settings.guardrailFloor, riskZone })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kpiProjection.days, isInitialLoad])

  function addOneOff(o: Partial<OneOff>){
    const id = `oo-${Date.now()}`
    setOneOffs(curr=>[...curr, { id, date: o.date!, type: o.type!, amount: Number(o.amount)||0, from: o.from as AccountId, to: o.to as AccountId, account: o.account as AccountId, label: o.label||'One‑off' }])
  sendTelemetry({ event:'oneoff_added', o })
  }
  function addPlanned(p: Partial<Planned>){
    const id = `pl-${Date.now()}`
  setPlanned(curr=>[...sanitizePlanned(curr), { id, active: true, type: p.type!, amount: Number(p.amount)||0, from: p.from as AccountId, to: p.to as AccountId, account: p.account as AccountId, label: p.label || 'Planned', start: p.start || start, recurrence: p.recurrence || { kind: 'none' }, spendClass: p as any && (p as any).spendClass }])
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
  const banner: { kind:'risk'|'ok'; text:string } | null = nextDip ? { kind:'risk', text:`Risk: projected dip on ${nextDip}` } : { kind:'ok', text:'All clear next 60 days' }
  const showSafety = minPersonal < settings.overdraftLimit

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

  return (
    <div className="min-h-screen bg-white text-gray-900 p-2 sm:p-4 md:p-6 grid gap-3 sm:gap-6">
      {/* Global sync / loading notifier */}
      <StatusNotifier
        loading={dateRangeLoading || accountsLoading || plannedLoading || oneOffsLoading || goalsLoading || uiPrefsLoading || budgetActualsLoading}
        syncing={hasPendingSync}
        pendingCount={pendingCount}
        offline={dateRangeOffline || accountsOffline || plannedOffline || oneOffsOffline || goalsOffline || uiPrefsOffline || budgetActualsOffline}
        error={(dateRangeError||accountsError||plannedError||oneOffsError||goalsError||uiPrefsError||budgetActualsError) as any}
        initial={isInitialLoad}
      />
      <div className="sticky top-0 z-10 bg-white/90 backdrop-blur border-b">
        <div className="flex flex-col gap-2 py-2 px-1 sm:px-0">
          {/* Top row: title, KPIs, date range, quick buttons, preset, export */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Left cluster: title, KPIs */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-semibold">Cashflow Planner</h1>
              {/* KPI chips - responsive layout */}
              <div className="flex items-center gap-1 sm:gap-2 flex-wrap">
                <Chip label={`Next dip: ${nextDip || '—'}`} tone={nextDip ? 'warn' : 'ok'} />
                <Chip label={`Min: ${fmtEUR(minPersonal)}`} tone={minPersonal < settings.overdraftLimit ? 'risk' : minPersonal < settings.guardrailFloor ? 'warn' : 'ok'} />
              </div>
            </div>
            {/* Right cluster: date range, quick buttons, preset, export */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-2 sm:gap-3 text-xs sm:text-sm">
              <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-2">
                  <div>
                    <label className="block text-[10px] uppercase opacity-60">Start</label>
                    <input type="date" value={start} onChange={e=> setStart(e.target.value)} className="border rounded px-2 py-1 text-sm w-full sm:w-auto" />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase opacity-60">End</label>
                    <input type="date" value={end} onChange={e=> setEnd(e.target.value)} className="border rounded px-2 py-1 text-sm w-full sm:w-auto" />
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1 sm:flex sm:gap-1 mt-1 sm:mt-0 sm:mb-[-2px] sm:ml-1">
                  <Button size="sm" variant="outline" onClick={()=>{ const s=new Date(start); setEnd(iso(addMonths(s,1))) }} className="text-xs">1m</Button>
                  <Button size="sm" variant="outline" onClick={()=>{ const s=new Date(start); setEnd(iso(addMonths(s,3))) }} className="text-xs">3m</Button>
                  <Button size="sm" variant="outline" onClick={()=>{ const s=new Date(start); setEnd(iso(addMonths(s,6))) }} className="text-xs">6m</Button>
                  <Button size="sm" variant="outline" onClick={()=>{ const s=new Date(start); setEnd(iso(addMonths(s,12))) }} className="text-xs">12m</Button>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
                <div>
                  <label className="block text-[10px] uppercase opacity-60">Preset</label>
                  <Select onValueChange={(v:any)=> applyPreset(v)} value={currentPreset} className="h-8 px-2 py-1 text-sm w-full sm:w-[120px]">
                    <option value="" disabled>Apply…</option>
                    <SelectItem value="minimal">Minimal</SelectItem>
                    <SelectItem value="investing">Investing</SelectItem>
                    <SelectItem value="detailed">Detailed</SelectItem>
                  </Select>
                </div>
              </div>
            </div>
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
                      <Tooltip content={<CompactTooltip />} />
                      <ReferenceLine y={settings.overdraftLimit} strokeDasharray="3 3" label="Overdraft" />
                      <ReferenceLine y={settings.guardrailFloor} strokeDasharray="3 3" label="Guardrail" />
                      <Line type="monotone" dataKey="personal" name="Personal" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="shared" name="Shared" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="invest" name="Invest (contrib only)" dot={false} strokeWidth={2} />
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
              <div className={`${chartTab==='balances' ? 'block' : 'hidden'} md:block`}>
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
                  Recurring & one‑off expenses classified as Fixed / Investments / Savings / Wants within range. Transfers to Invest counted as Investments; transfers to travel/ski accounts as Savings.
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

  {/* Safety Advisor */}
        {/* Tabs below the chart */}
        <Card>
          <CardContent className="p-4 space-y-3">
            {/* Main tabs */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {(['budgets','goals','planned','editor'] as const).map(t => (
                <Button key={t} size="sm" variant={mainTab===t?'secondary':'outline'} onClick={()=>{ setMainTab(t); sendTelemetry({ event:'main_tab_changed', tab:t }) }} className="flex-shrink-0">
          {t==='budgets'?'Budgets':t==='goals'?'Goals':t==='planned'?'Planned':'Editor'}
                </Button>
              ))}
            </div>

            {/* EDITOR TAB */}
            {mainTab==='editor' && (
              <div className="space-y-3">
                <h3 className="font-semibold">Editor</h3>
                <div className="flex flex-wrap gap-1 sm:gap-2 text-sm">
          {(['safety','settings','balances','oneoff','recurring'] as const).map(p => (
                    <Button key={p} size="sm" variant={panel===p?'secondary':'outline'} onClick={()=>{ setPanel(p); sendTelemetry({ event:'editor_panel_changed', panel:p }) }} className="flex-shrink-0 text-xs sm:text-sm">
            {p==='safety'?'Safety':p==='settings'?'Settings':p==='balances'?'Balances':p==='oneoff'?'One‑off':'Recurring'}
                    </Button>
                  ))}
                </div>

                {panel==='safety' && (
                  <div className="space-y-2">
                    <h4 className="font-semibold">Safety advisor</h4>
                    {showSafety ? (
                      <>
                        <div className="text-sm text-red-700">Forecast dips below overdraft by {fmtEUR(settings.overdraftLimit - minPersonal)}.</div>
                        <div className="grid grid-cols-1 gap-2">
                          {!settings.stagger && (
                            <Button variant="outline" onClick={()=>{ setSettings(s=>ensureSettings({ ...s, stagger: true })); sendTelemetry({ event:'safety_fix_applied', fix:'enable_stagger' }) }}>Enable staggered debits</Button>
                          )}
                          <Button variant="outline" onClick={()=>{
                            const newGuard = Math.min(-500, settings.overdraftLimit + 500)
                            setSettings(s=>ensureSettings({ ...s, guardrailFloor: newGuard }))
                            sendTelemetry({ event:'safety_fix_applied', fix:'raise_guardrail', value:newGuard })
                          }}>Raise guardrail to {fmtEUR(Math.min(-500, settings.overdraftLimit + 500))}</Button>
                          <Button onClick={()=>{
                            const deficit = (settings.overdraftLimit - minPersonal) + 200
                            const today = iso(new Date())
                            addOneOff({ date: today, type:'transfer', amount: Math.max(50, Math.round(deficit)), from:'shared', to:'personal', label:'Buffer top‑up' })
                            sendTelemetry({ event:'safety_fix_applied', fix:'buffer_transfer', amount: Math.max(50, Math.round(deficit)) })
                          }}>Add buffer transfer from Shared → Personal</Button>
                          <div className="mt-2 border-t pt-2">
                            <div className="font-medium text-sm mb-1">Goal-aware options</div>
                            <div className="grid gap-2">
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
                                      sendTelemetry({ event:'safety_fix_applied', fix:'borrow_goal', goalId:g.id, amount: amt })
                                    }}>Borrow</Button>
                                  </div>
                                )
                              })}
                              {planned.some(p=> String(p.id).startsWith('goal-auto-')) && (
                                <div className="flex items-center gap-2 text-xs">
                                  <div className="flex-1">Pause goal auto‑contributions</div>
                                  <Button size="sm" variant="outline" onClick={()=>{
                                    setPlanned(curr=> curr.map(p=> String(p.id).startsWith('goal-auto-') ? { ...p, active: false } : p))
                                    sendTelemetry({ event:'safety_fix_applied', fix:'pause_goal_auto' })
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
                    {/* AI recurring adjustments & safety plan */}
                    <div className="mt-2 border-t pt-2">
                      <div className="font-semibold mb-1">Recurring adjustments (AI)</div>
                      <div className="grid grid-cols-3 gap-2 text-xs mb-2">
                        <label className="flex items-center gap-2"><input type="checkbox" checked={priorities.reduceWants} onChange={e=> setPriorities(p=>({ ...p, reduceWants: e.target.checked }))} /> Reduce Wants</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={priorities.smoothEOM} onChange={e=> setPriorities(p=>({ ...p, smoothEOM: e.target.checked }))} /> Smooth EOM</label>
                        <label className="flex items-center gap-2"><input type="checkbox" checked={priorities.keepETF} onChange={e=> setPriorities(p=>({ ...p, keepETF: e.target.checked }))} /> Keep ETF</label>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={async ()=>{
                          const risk = { minPersonal, overdraftLimit: settings.overdraftLimit, guardrailFloor: settings.guardrailFloor }
                          const resp = await fetch('/api/optimizer/recurring-adjustments', { method:'POST', headers:{ 'Content-Type': 'application/json' }, body: JSON.stringify({ planned, settings, priorities, riskSummary: risk }) })
                          const js = await resp.json().catch(()=>null)
                          setLlmProposals(js?.proposals || [])
                          setLlmSummary(js?.summary || '')
                          setApplyPreview(true)
                          sendTelemetry({ event:'recurring_llm_proposed', count: (js?.proposals||[]).length })
                        }}>Get proposals</Button>
                        <Button size="sm" onClick={async ()=>{
                          const resp = await fetch('/api/optimizer/safety-plan', { method:'POST', headers:{ 'Content-Type': 'application/json' }, body: JSON.stringify({ days: kpiProjection.days.map((d:any)=> ({ date: d.date, personal: d.personal, shared: d.shared, invest: d.invest })), planned, settings, priorities }) })
                          const js = await resp.json().catch(()=>null)
                          setSafetyPlan(js || null)
                          setPlanPreview(true)
                          sendTelemetry({ event:'safety_plan_generated', actions: js?.actions?.length||0 })
                        }}>Get safety plan</Button>
                        {applyPreview && <Button size="sm" onClick={()=>{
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
                          sendTelemetry({ event:'recurring_llm_applied' })
                        }}>Apply</Button>}
                        {applyPreview && <Button size="sm" variant="outline" onClick={()=> setApplyPreview(false)}>Cancel</Button>}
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
                          <div className="flex gap-2 mt-2"><Button size="sm" onClick={()=> setPlanPreview(false)}>Done</Button></div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {panel==='settings' && (
                  <div className="space-y-3">
                    <h4 className="font-semibold">Settings</h4>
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
                          <Button size="sm" onClick={restorePlanFromFile}>Restore from JSON</Button>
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
                    onUpdateBalancesStart={setBalancesStart}
                  />
                )}

                {panel==='oneoff' && (
                  <div><AddOneOffForm onAdd={(o)=> addOneOff(o)} goals={goals || []} accounts={safeAccounts} dynamicAccounts={dynamicAccounts} /></div>
                )}

                {panel==='recurring' && (
                  <div><AddPlannedForm onAdd={(p)=> addPlanned(p)} goals={goals || []} accounts={safeAccounts} dynamicAccounts={dynamicAccounts} /></div>
                )}

                {/* Goals editor moved to its own main tab (v0.28) */}
              </div>
            )}

            {/* PLANNED TAB */}
            {mainTab==='planned' && (
              <div className="">
                <h3 className="font-semibold mb-2">Planned items overview</h3>
          <div className="flex flex-wrap items-center gap-2 mb-2 w-full">
            <Input className="flex-1 min-w-[180px] w-full sm:w-56" placeholder="Search label/account…" value={plannedQuery} onChange={e=>setPlannedQuery(e.target.value)} />
            <label className="text-sm flex items-center gap-2 w-auto"><input type="checkbox" checked={plannedActiveOnly} onChange={e=>setPlannedActiveOnly(e.target.checked)} /> Active only</label>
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
              <div key={p.id} className="p-2 flex flex-col gap-1 sm:grid sm:grid-cols-12 sm:gap-2 sm:items-center">
                <div className="font-medium truncate sm:col-span-3" title={p.label}>{p.label}</div>
                <div className="text-gray-700 text-sm sm:col-span-2">{p.type} · €{p.amount}</div>
                <div className="text-gray-600 text-xs sm:text-sm sm:col-span-3">{recurrenceSummary(p)}</div>
                <div className="text-gray-600 truncate text-xs sm:text-sm sm:col-span-2" title={p.account || (p.from && p.to ? `${p.from}→${p.to}` : '')}>
                  {p.account || (p.from && p.to ? `${p.from}→${p.to}` : '')}
                  {p.spendClass && <span className="ml-1 text-[10px] uppercase text-gray-400">({p.spendClass[0]})</span>}
                </div>
                <div className="flex flex-wrap gap-2 pt-1 sm:pt-0 sm:col-span-2 sm:justify-end">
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
                sendTelemetry({ event:'planned_duplicated', id: base.id })
                setEditPlanned(null)
              }}
              onSave={(updated)=>{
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

            {/* BUDGETS TAB */}
            {mainTab==='budgets' && (
              <div className="space-y-4">
                <h3 className="font-semibold">Budgets</h3>
                <div className="flex flex-wrap gap-3 items-end">
                  <div>
                    <Label>Month</Label>
                    <Input type="month" value={budgetMonth} onChange={e=> setBudgetMonth(e.target.value)} />
                  </div>
                  <div className="text-xs text-gray-600 max-w-sm">Enter actual expenses per category. The simulation automatically reduces planned recurring expenses by the amounts you enter. All entered expenses also appear as discrete transactions on their specific dates in the projection.</div>
                </div>
                {(()=>{
                  const ym = budgetMonth
                  const [y,m] = ym.split('-').map(Number)
                  if (!y||!m) return <div className="text-sm text-gray-500">Invalid month.</div>
                  const first = new Date(y, m-1, 1)
                  const last = new Date(y, m, 0)
                  // Stable month boundaries (avoids timezone ISO shifts)
                  const { start: rangeStart, end: rangeEnd } = monthDateRange(first)
                  const weeksInMonth = Math.round(last.getDate()/7)
                  // Progress within the selected month (used for ideal consumption)
                  const today = new Date()
                  const isCurrentMonth = today.getFullYear()===y && (today.getMonth()+1)===m
                  const daysInMonth = last.getDate()
                  const dayProgress = isCurrentMonth ? Math.min(1, today.getDate()/daysInMonth) : 1
                  // Build map from planned recurring expenses marked as budgetCategory
                  // Note: The simulation now automatically reduces recurring amounts by budget actuals
                  const budgetPlanned = planned.filter(p=> p.active && p.type==='expense' && p.budgetCategory)
                  if (budgetPlanned.length===0 && budgetActuals.length===0) return <div className="text-sm text-gray-500">No budget categories yet. Edit a recurring expense and enable "Include in Budgets".</div>
                  const categoryMap: Record<string, { planned:number; items:string[]; actuals: BudgetActual[] }> = {}
                  for (const p of budgetPlanned){
                    const cat = p.budgetCategory as string
                    if (!categoryMap[cat]) categoryMap[cat] = { planned:0, items:[], actuals:[] }
                    let plannedAmt = 0
                    if (p.recurrence.kind==='weekly') plannedAmt = p.amount * weeksInMonth
                    else plannedAmt = p.amount
                    categoryMap[cat].planned += plannedAmt
                    categoryMap[cat].items.push(p.label)
                  }
                  // Attach actuals for the month
                  for (const a of budgetActuals){
                    if (a.date < rangeStart || a.date > rangeEnd) continue
                    if (!categoryMap[a.category]) categoryMap[a.category] = { planned:0, items:[], actuals:[] }
                    categoryMap[a.category].actuals.push(a)
                  }
                  const rows = Object.entries(categoryMap).map(([cat,v])=>{
                    const spent = v.actuals.reduce((s,a)=> s+a.amount, 0)
                    const overspend = Math.max(0, spent - v.planned)
                    const pct = v.planned>0 ? spent / v.planned : 0
                    const ideal = v.planned * dayProgress
                    const idealPct = v.planned>0 ? ideal / v.planned : 0
                    return { cat, planned: v.planned, items: v.items, actuals: v.actuals, spent, overspend, pct, ideal, idealPct }
                  }).sort((a,b)=> a.cat.localeCompare(b.cat))
                  return (
                    <div className="grid gap-4">
                      {rows.map(r=>{
                        const pct = Math.min(1.3, r.pct)
                        const over = r.spent > r.planned && r.planned>0
                        const idealLeft = `${Math.min(100, Math.round(r.idealPct*100))}%`
                        return (
                          <div key={r.cat} className="border rounded p-3 space-y-2 bg-white/60">
                            <div className="flex items-center justify-between gap-4">
                              <div className="font-medium flex items-center gap-2">{r.cat}{over && <span className="text-xs text-red-600 font-normal">Over by {fmtEUR(r.overspend)}</span>}</div>
                              <div className={`text-sm ${over? 'text-red-600':'text-gray-700'}`}>{fmtEUR(r.spent)} / {fmtEUR(r.planned)}</div>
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
                              <div className="flex items-center justify-between text-[10px] font-medium text-amber-600">
                                <span>Ideal by today: {fmtEUR(r.ideal)}</span>
                                <span className="text-gray-500">Spent: {fmtEUR(r.spent)}</span>
                              </div>
                            )}
                            {r.actuals.length>0 && (
                              <div className="text-xs divide-y border rounded bg-white">
                                {r.actuals.map(a=> (
                                  <div key={a.id} className="px-2 py-1 flex items-center gap-2">
                                    <span className="opacity-60 w-12 tabular-nums">{a.date.slice(5)}</span>
                                    <span className="flex-1 truncate" title={a.label}>{a.label||'Expense'}</span>
                                    <span className="font-medium">{fmtEUR(a.amount)}</span>
                                    <Button size="sm" variant="outline" onClick={()=>{ setBudgetActuals(curr=> curr.filter(x=> x.id!==a.id)); sendTelemetry({ event:'budget_actual_removed', category: r.cat, amount: a.amount }) }}>✕</Button>
                                  </div>
                                ))}
                              </div>
                            )}
                            <AddBudgetActualInline category={r.cat} defaultAccount={(planned.find(p=> p.budgetCategory===r.cat && p.account)?.account as AccountId)||'personal'} onAdd={(amt,label,date,acct)=>{
                              setBudgetActuals(curr=> [...curr, { id:'ba-'+Date.now()+'-'+Math.random().toString(36).slice(2,6), category:r.cat, amount: amt, label, date, account: acct }])
                              sendTelemetry({ event:'budget_actual_added', category: r.cat, amount: amt })
                            }} monthRange={{ start: rangeStart, end: rangeEnd }} />
                            {r.overspend>0 && <div className="text-xs text-red-600">Overspend amount added to projection as additional expenses on actual dates. Planned recurring expenses already reduced by your entered amounts.</div>}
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
                      const dayNear = dayExact || [...projection.days].reverse().find((d:any)=> d.date <= evalISO) || projection.days[projection.days.length-1]
                      // For goal-specific accounts, prefer simulation data if available, otherwise use goal's starting balance
                      const accountBalance = g.accountId in safeAccounts ? safeAccounts[g.accountId] : (g.startingBalance || 0)
                      // Ensure we get a valid number - check if dayNear value exists and is valid before using it
                      const dayNearValue = dayNear?.[g.accountId]
                      const predicted = dayNearValue != null && !isNaN(Number(dayNearValue)) ? Number(dayNearValue) : Number(accountBalance || 0)
                      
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
                      const eta = (()=>{ try{ return goalEstimateEta(g, start, accounts) }catch{return null} })()
                      const rightPrimary = hasTarget ? `${fmtEUR(predicted)} / ${fmtEUR(safeTarget)}` : fmtEUR(predicted)
                      const rightSecondary = reached ? 'Target reached' : (g.targetDate ? `By ${evalISO}` : (eta ? `ETA ${eta}` : ''))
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
                              {/* removed 'Target reached' wording; keep only date/ETA */}
                              {rightSecondary && <div className="opacity-70">{rightSecondary === 'Target reached' ? '' : rightSecondary}</div>}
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
                  <GoalsEditor goals={goals as any[]} onChange={(next)=>{ setGoals(next) }} accounts={accounts as any} />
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
  // Stable key to detect goal list changes
  const goalsKey = useMemo(() => JSON.stringify(goals||[]), [goals])
  useEffect(()=>{ 
    setList(JSON.parse(JSON.stringify(goals||[]))) 
  }, [goalsKey])
  const update = (id: string, patch: Partial<EditableGoal>) => setList(curr=> curr.map(g=> g.id===id ? { ...g, ...patch } : g))
  const remove = (id: string) => setList(curr=> curr.filter(g=> g.id!==id))
  const add = () => setList(curr=> [...curr, { id: 'g-'+Date.now(), name: 'New Goal', accountId: 'dr_flights', startingBalance: 0, targetAmount: 1000, priority: 3, allowBorrowFrom: true, autoContribution: { amount: 0, cadence: 'monthly', day: 27 } }])
  const save = () => { onChange(list) }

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
                        <SelectItem value="monthly">monthly</SelectItem>
                        <SelectItem value="weekly">weekly</SelectItem>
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

// --- One-off creator ---
function AddOneOffForm({ onAdd, goals, accounts, dynamicAccounts }:{ onAdd:(o: Partial<OneOff>)=>void; goals: EditableGoal[]; accounts: Record<string, number>; dynamicAccounts: string[] }){
  const [type, setType] = useState<'income'|'expense'|'transfer'>('expense')
  const [amount, setAmount] = useState<number>(0)
  const [label, setLabel] = useState<string>('')
  const [date, setDate] = useState<string>(iso(new Date()))
  const [account, setAccount] = useState<AccountId>('personal')
  const [from, setFrom] = useState<AccountId>('personal')
  const [to, setTo] = useState<AccountId>('shared')
  const [budgetCategory, setBudgetCategory] = useState<string>('')
  const acctOpts = dynamicAccounts
  return (
    <div className="grid grid-cols-1 md:grid-cols-6 gap-2 items-end">
      <div>
        <Label>Type</Label>
        <Select value={type} onValueChange={(v:any)=> setType(v)}>
          <SelectItem value="income">income</SelectItem>
          <SelectItem value="expense">expense</SelectItem>
          <SelectItem value="transfer">transfer</SelectItem>
        </Select>
      </div>
      <div>
        <Label>Amount</Label>
        <Input type="number" value={amount} onChange={e=> setAmount(Number(e.target.value)||0)} />
      </div>
      <div>
        <Label>Label</Label>
        <Input value={label} onChange={e=> setLabel(e.target.value)} />
      </div>
      <div>
        <Label>Date</Label>
        <Input type="date" value={date} onChange={e=> setDate(e.target.value)} />
      </div>
      <div>
        <Label>Budget cat (optional)</Label>
        <Input value={budgetCategory} onChange={e=> setBudgetCategory(e.target.value)} placeholder="e.g. Groceries" />
      </div>
      {type!== 'transfer' ? (
        <div>
          <Label>Account</Label>
          <Select value={account} onValueChange={(v:any)=> setAccount(v)}>
            {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
          </Select>
        </div>
      ) : (
        <>
          <div>
            <Label>From</Label>
            <Select value={from} onValueChange={(v:any)=> setFrom(v)}>
              {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
            </Select>
          </div>
          <div>
            <Label>To</Label>
            <Select value={to} onValueChange={(v:any)=> setTo(v)}>
              {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
            </Select>
          </div>
        </>
      )}
      <div className="md:ml-auto">
        <Button onClick={()=>{
          const payload: Partial<OneOff> = { type, amount, label: label||'One‑off', date }
          if (type==='transfer'){ (payload as any).from = from; (payload as any).to = to } else { (payload as any).account = account }
          if (budgetCategory.trim()) (payload as any).budgetCategory = budgetCategory.trim()
          onAdd(payload)
          setAmount(0); setLabel('')
        }}>Add</Button>
      </div>
    </div>
  )
}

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
    <div className="grid grid-cols-1 md:grid-cols-8 gap-2 items-end">
      <div>
        <Label>Type</Label>
        <Select value={type} onValueChange={(v:any)=> setType(v)}>
          <SelectItem value="income">income</SelectItem>
          <SelectItem value="expense">expense</SelectItem>
          <SelectItem value="transfer">transfer</SelectItem>
        </Select>
      </div>
      <div>
        <Label>Amount</Label>
        <Input type="number" value={amount} onChange={e=> setAmount(Number(e.target.value)||0)} />
      </div>
      <div>
        <Label>Label</Label>
        <Input value={label} onChange={e=> setLabel(e.target.value)} />
      </div>
      <div>
        <Label>Start</Label>
        <Input type="date" value={startDate} onChange={e=> setStartDate(e.target.value)} />
      </div>
      {type!== 'transfer' ? (
        <div>
          <Label>Account</Label>
          <Select value={account} onValueChange={(v:any)=> setAccount(v)}>
            {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
          </Select>
        </div>
      ) : (
        <>
          <div>
            <Label>From</Label>
            <Select value={from} onValueChange={(v:any)=> setFrom(v)}>
              {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
            </Select>
          </div>
          <div>
            <Label>To</Label>
            <Select value={to} onValueChange={(v:any)=> setTo(v)}>
              {acctOpts.map(a=> <SelectItem key={a} value={a}>{a}</SelectItem>)}
            </Select>
          </div>
        </>
      )}
      <div>
        <Label>Recurrence</Label>
        <Select value={recurrenceKind} onValueChange={(v:any)=> setRecurrenceKind(v)}>
          <SelectItem value="none">none</SelectItem>
          <SelectItem value="weekly">weekly</SelectItem>
          <SelectItem value="monthly_fixed">monthly_fixed</SelectItem>
          <SelectItem value="monthly_eom">monthly_eom</SelectItem>
          <SelectItem value="monthly_lbd">monthly_lbd</SelectItem>
        </Select>
      </div>
      <div className="flex items-center gap-2 col-span-1 md:col-span-2">
        <label className="flex items-center gap-2 text-xs mt-4">
          <input type="checkbox" checked={includeBudget} onChange={e=> setIncludeBudget(e.target.checked)} /> Include in Budgets
        </label>
        {includeBudget && (
          <Input placeholder="Category" value={budgetCategory} onChange={e=> setBudgetCategory(e.target.value)} />
        )}
      </div>
      <div>
        <Label>Spend class</Label>
        <Select value={spendClass} onValueChange={(v:any)=> setSpendClass(v)}>
          <SelectItem value="">(none)</SelectItem>
          <SelectItem value="fixed">fixed</SelectItem>
          <SelectItem value="investments">investments</SelectItem>
          <SelectItem value="savings">savings</SelectItem>
          <SelectItem value="wants">wants</SelectItem>
        </Select>
      </div>
      {recurrenceKind==='weekly' && (
        <div>
          <Label>Day of week</Label>
          <Input type="number" value={dayOfWeek} onChange={e=> setDayOfWeek(Math.min(6, Math.max(0, Number(e.target.value)||0)))} />
        </div>
      )}
      {recurrenceKind==='monthly_fixed' && (
        <div>
          <Label>Day</Label>
          <Input type="number" value={day} onChange={e=> setDay(Math.min(31, Math.max(1, Number(e.target.value)||1)))} />
        </div>
      )}
      {recurrenceKind !== 'none' && (
        <div>
          <Label>Until date (optional)</Label>
          <Input type="date" value={untilDate} onChange={e=> setUntilDate(e.target.value)} placeholder="Leave empty for no end date" />
        </div>
      )}
    <div className="md:ml-auto">
        <Button onClick={()=>{
          const rec: Recurrence = recurrenceKind==='weekly' ? { kind:'weekly', dayOfWeek } : recurrenceKind==='monthly_fixed' ? { kind:'monthly_fixed', day } : { kind: recurrenceKind }
          if (untilDate && recurrenceKind !== 'none') rec.until = untilDate
          const payload: Partial<Planned> = { type, amount, label: label||'Planned', start: startDate, recurrence: rec }
          if (type==='transfer'){ (payload as any).from = from; (payload as any).to = to } else { (payload as any).account = account }
          if (includeBudget && budgetCategory.trim()) (payload as any).budgetCategory = budgetCategory.trim()
      if (spendClass) (payload as any).spendClass = spendClass as any
          onAdd(payload)
          setAmount(0); setLabel(''); setUntilDate('')
        }}>Add</Button>
      </div>
    </div>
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
              <Label>Type</Label>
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
              <Label>Spend class</Label>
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
              <Label>Recurrence</Label>
              <Select value={draft.recurrence?.kind||'none'} onValueChange={(v:any)=> setRecurrenceKind(v)}>
                <SelectItem value="none">none</SelectItem>
                <SelectItem value="weekly">weekly</SelectItem>
                <SelectItem value="monthly_fixed">monthly_fixed</SelectItem>
                <SelectItem value="monthly_eom">monthly_eom</SelectItem>
                <SelectItem value="monthly_lbd">monthly_lbd</SelectItem>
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
    <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-end gap-2 text-xs border rounded p-2 bg-gray-50">
      <div className="font-medium text-gray-700 col-span-2 sm:col-span-1 sm:mr-2">Add</div>
      <div className="col-span-1 sm:col-span-auto">
        <label className="block text-[10px] uppercase opacity-60">Amount</label>
        <input value={amount} onChange={e=> setAmount(e.target.value)} type="number" step="0.01" className="border rounded px-1 py-1 w-full sm:w-24" placeholder="0.00" />
      </div>
      <div className="col-span-2 sm:col-span-auto sm:w-auto">
        <label className="block text-[10px] uppercase opacity-60">Label</label>
        <input value={label} onChange={e=> setLabel(e.target.value)} type="text" className="border rounded px-1 py-1 w-full sm:w-36" placeholder="Optional" />
      </div>
      <div className="col-span-1 sm:col-span-auto">
        <label className="block text-[10px] uppercase opacity-60">Date</label>
        <input value={date} min={monthRange.start} max={monthRange.end} onChange={e=> {
          const v = e.target.value
          if (v < monthRange.start) setDate(monthRange.start)
          else if (v > monthRange.end) setDate(monthRange.end)
          else setDate(v)
        }} type="date" className="border rounded px-1 py-1 w-full" />
      </div>
      <div className="col-span-1 sm:col-span-auto">
        <label className="block text-[10px] uppercase opacity-60">Account</label>
        <select value={account} onChange={e=> setAccount(e.target.value as AccountId)} className="border rounded px-1 py-1 w-full">
          <option value="personal">Personal</option>
          <option value="shared">Shared</option>
          <option value="invest">Invest</option>
        </select>
      </div>
      <div className="col-span-2 sm:ml-auto flex gap-2 items-end justify-end">
        <button onClick={submit} className="bg-emerald-600 text-white px-3 py-1 rounded font-medium disabled:opacity-40 disabled:cursor-not-allowed" disabled={!amount}>Add</button>
      </div>
    </div>
  )
}

// --- Global status notifier (toast / modal hybrid) ---
function StatusNotifier({ loading, syncing, pendingCount, offline, error, initial }:{ loading:boolean; syncing:boolean; pendingCount:number; offline:boolean; error?: any; initial:boolean }){
  const [recentlyDone, setRecentlyDone] = useState(false)
  // Track transitions to show a brief "Saved" state
  useEffect(()=>{
    if (!loading && !syncing){
      setRecentlyDone(true)
      const t = setTimeout(()=> setRecentlyDone(false), 2000)
      return ()=> clearTimeout(t)
    }
  }, [loading, syncing])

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
  if (error){ tone='error'; msg='Error syncing data. Some changes may not be saved.' }
  else if (offline){ tone='warn'; msg='Offline – working locally. Sync will resume automatically.' }
  else if (loading){ tone='info'; msg='Loading…' }
  else if (syncing){ tone='info'; msg = pendingCount>1 ? `Syncing ${pendingCount} changes…` : 'Syncing change…' }
  else if (recentlyDone){ tone='ok'; msg='All changes saved' }
  else return null

  const baseCls = 'pointer-events-auto flex items-center gap-3 rounded-full shadow-lg px-4 py-2 text-sm border'
  const toneCls = tone==='error' ? 'bg-red-600 text-white border-red-700' : tone==='warn' ? 'bg-amber-500 text-black border-amber-600' : tone==='ok' ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-gray-900 text-white border-gray-800'

  return (
    <div aria-live="polite" className="fixed z-[55] inset-x-0 bottom-3 flex justify-center md:justify-end md:bottom-auto md:top-4 md:right-4 md:left-auto px-3 md:px-0">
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

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-2">
        <div>
          <Label>Balances as of</Label>
          <Input type="date" value={balancesStart} onChange={e => onUpdateBalancesStart(e.target.value)} />
        </div>
        <Button 
          variant="outline" 
          size="sm"
          onClick={() => setShowAddForm(!showAddForm)}
        >
          + Add Account
        </Button>
      </div>

      {showAddForm && (
        <Card className="p-4 bg-blue-50 border-blue-200">
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <Label>Account Name</Label>
              <Input
                placeholder="e.g., vacation_fund"
                value={newAccountName}
                onChange={e => setNewAccountName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleAddAccount()}
              />
            </div>
            <div>
              <Label>Starting Balance</Label>
              <Input
                type="number"
                value={newAccountBalance}
                onChange={e => setNewAccountBalance(Number(e.target.value) || 0)}
                onKeyDown={e => e.key === 'Enter' && handleAddAccount()}
              />
            </div>
            <Button onClick={handleAddAccount} size="sm">
              Add
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShowAddForm(false)}>
              Cancel
            </Button>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {sortedAccountEntries.map(([accountId, balance]) => {
          const isCore = isCoreRequiredAccount(accountId)
          const displayName = accountId.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())
          
          return (
            <Card key={accountId} className={isCore ? "border-blue-200 bg-blue-50" : ""}>
              <CardContent className="p-3">
                <div className="flex items-center justify-between mb-2">
                  <Label className="font-medium flex items-center gap-2">
                    {displayName}
                    {isCore && <span className="text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded">Required</span>}
                  </Label>
                  {!isCore && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onRemoveAccount(accountId)}
                      className="text-red-600 hover:text-red-800 hover:bg-red-50 p-1 h-6 w-6"
                    >
                      ×
                    </Button>
                  )}
                </div>
                <Input
                  type="number"
                  value={balance}
                  onChange={e => onUpdateBalance(accountId, Number(e.target.value) || 0)}
                  className="w-full"
                />
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
