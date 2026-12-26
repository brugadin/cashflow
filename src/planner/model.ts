// Core planner types, defaults, and utility helpers for reuse across UI and tests.
// Keep this file UI-free and side-effect-free for easy testing.

// Account IDs should be dynamic to support custom goal accounts
export type AccountId = string

// Predefined core account IDs for type safety where needed
export type CoreAccountId =
  | 'personal'
  | 'shared'
  | 'invest'
  | 'dr_flights'
  | 'dr_resort'
  | 'dr_car'
  | 'dr_excursions'
  | 'ski_fund'

export type ScenarioSet = { bear: number; base: number; bull: number }

export type Recurrence = {
  kind: 'none' | 'weekly' | 'monthly_fixed' | 'monthly_eom' | 'monthly_lbd'
  dayOfWeek?: number
  day?: number
  until?: string
}

export type OccurrenceChange = { original: string; date: string; amount: number; matchedBankId?: string }

export type Planned = {
  overrides?: OccurrenceChange[]
  id: string
  active: boolean
  type: 'income' | 'expense' | 'transfer'
  amount: number
  from?: AccountId  // Now supports any dynamic account ID
  to?: AccountId    // Now supports any dynamic account ID
  account?: AccountId // Now supports any dynamic account ID
  label: string
  start: string
  recurrence: Recurrence
  // Optional budget category flag: if set and recurring expense, appears in Budgets tab
  budgetCategory?: string
  // Conscious spending classification (v0.29)
  spendClass?: 'fixed' | 'investments' | 'savings' | 'wants'
}

export type OneOff = {
  matchedBankId?: string
  source?: 'bank' | 'manual' | 'estimate' | 'scheduled'
  treatment?: string
  variableRetail?: boolean
  id: string
  date: string
  type: 'income' | 'expense' | 'transfer'
  amount: number
  from?: AccountId  // Now supports any dynamic account ID
  to?: AccountId    // Now supports any dynamic account ID
  account?: AccountId // Now supports any dynamic account ID
  label: string
  // If this one‑off is an actual spend tracked against a recurring budget category
  budgetCategory?: string
  // Propagated classification from originating planned (if any)
  spendClass?: 'fixed' | 'investments' | 'savings' | 'wants'
}

export type AccountsMap = Record<AccountId, number>

export type SettingsState = {
  overdraftLimit: number
  guardrailFloor: number
  wantsDay: number
  etfDay: number
  travelDay: number
  alloc: { ai: number; tech: number; global: number }
  returns: { ai: ScenarioSet; tech: ScenarioSet; global: ScenarioSet }
}

// Core default accounts that should always be available
export const coreDefaultAccounts: Record<string, number> = {
  personal: 0,
  shared: 0,
  invest: 0,
}

// Legacy default accounts for migration/compatibility
export const defaultAccounts: Record<CoreAccountId, number> = {
  personal: 0,
  shared: 0,
  invest: 0,
  dr_flights: 0,
  dr_resort: 0,
  dr_car: 0,
  dr_excursions: 0,
  ski_fund: 0,
}

// Helper to check if an account is a core (always required) account
export function isCoreRequiredAccount(accountId: string): boolean {
  return ['personal', 'shared', 'invest'].includes(accountId)
}

// Helper to get default accounts for new users
export function getDefaultAccountsForNewUser(): Record<string, number> {
  return { ...coreDefaultAccounts }
}

// Helper to ensure core accounts exist in any accounts object
export function ensureCoreAccounts(accounts: Record<string, number>): Record<string, number> {
  const result = { ...accounts }
  Object.keys(coreDefaultAccounts).forEach(accountId => {
    if (!(accountId in result)) {
      result[accountId] = coreDefaultAccounts[accountId]
    }
  })
  return result
}

export const defaultSettings: SettingsState = {
  overdraftLimit: -2000,
  guardrailFloor: -1200,
  wantsDay: 27,
  etfDay: 27,
  travelDay: 29,
  alloc: { ai: 40, tech: 30, global: 30 },
  returns: {
    ai: { bear: -0.25, base: 0.12, bull: 0.25 },
    tech: { bear: -0.15, base: 0.08, bull: 0.18 },
    global: { bear: -0.1, base: 0.06, bull: 0.12 },
  },
}

export const defaultPlanned: Planned[] = [];

export function ensureSettings(raw: any): SettingsState {
  const d = defaultSettings
  const s = raw ?? {}
  return {
    overdraftLimit: typeof s.overdraftLimit === 'number' ? s.overdraftLimit : d.overdraftLimit,
    guardrailFloor: typeof s.guardrailFloor === 'number' ? s.guardrailFloor : d.guardrailFloor,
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

// Helper function to ensure accounts map contains necessary accounts for goals/planned items
export function ensureAccountsForGoals(
  accounts: Record<string, number>,
  goals: Array<{ accountId?: string }>,
  planned: Planned[] = []
): Record<string, number> {
  const result = { ...accounts }
  
  // Ensure all goal accounts exist
  goals.forEach(goal => {
    if (goal.accountId && !(goal.accountId in result)) {
      // Silently add missing goal accounts with 0 balance
      result[goal.accountId] = 0
    }
  })
  
  // Ensure all planned transfer accounts exist
  planned.forEach(p => {
    if (p.type === 'transfer') {
      if (p.from && !(p.from in result)) {
        console.warn(`Adding missing 'from' account for planned ${p.id}: ${p.from}`)
        result[p.from] = 0
      }
      if (p.to && !(p.to in result)) {
        console.warn(`Adding missing 'to' account for planned ${p.id}: ${p.to}`)
        result[p.to] = 0
      }
    }
    if (p.account && !(p.account in result)) {
      console.warn(`Adding missing account for planned ${p.id}: ${p.account}`)
      result[p.account] = 0
    }
  })
  
  return result
}

// Check if an account ID is a core predefined account
export function isCoreAccount(accountId: string): accountId is CoreAccountId {
  const coreAccounts: CoreAccountId[] = [
    'personal', 'shared', 'invest', 'dr_flights', 'dr_resort', 
    'dr_car', 'dr_excursions', 'ski_fund'
  ]
  return coreAccounts.includes(accountId as CoreAccountId)
}

export function sanitizePlanned(list: any[]): Planned[] {
  const arr = Array.isArray(list) ? list : []
  return arr.map((p: any) => ({
    id: String(p.id ?? `pl-${Date.now()}`),
    overrides: Array.isArray(p.overrides) ? p.overrides.filter((o: any) =>
      o && isIsoDate(o.original) && isIsoDate(o.date) && Number.isFinite(o.amount) && o.amount >= 0
    ).map(({original,date,amount,matchedBankId}: OccurrenceChange) => ({original,date,amount,matchedBankId})) : undefined,
    active: typeof p.active === 'boolean' ? p.active : true,
    type: p.type === 'income' || p.type === 'expense' || p.type === 'transfer' ? p.type : 'expense',
    amount: Number(p.amount ?? 0),
    from: p.from,
    to: p.to,
    account: p.account,
    label: String(p.label ?? 'Planned'),
    start: String(p.start ?? iso(new Date())),
    recurrence: p.recurrence && typeof p.recurrence.kind === 'string' 
      ? {
          kind: p.recurrence.kind,
          dayOfWeek: p.recurrence.dayOfWeek,
          day: p.recurrence.day,
          until: p.recurrence.until || undefined
        }
      : { kind: 'none' },
  budgetCategory: p.budgetCategory ? String(p.budgetCategory) : undefined,
  spendClass: ['fixed','investments','savings','wants'].includes(p.spendClass) ? p.spendClass : undefined,
  }))
}

export function recurrenceSummary(p: Planned): string {
  const r = p.recurrence
  if (!r) return 'once'
  if (r.kind === 'none') return `once on ${p.start}`
  
  let base = ''
  if (r.kind === 'weekly') base = `weekly on ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][r.dayOfWeek ?? 0]}`
  else if (r.kind === 'monthly_fixed') base = `monthly on day ${r.day || 1}`
  else if (r.kind === 'monthly_eom') base = 'monthly end of month'
  else if (r.kind === 'monthly_lbd') base = 'monthly last business day'
  else base = r.kind
  
  if (r.until) base += ` until ${r.until}`
  
  return base
}

// --- date and formatting helpers ---
export function fmtEUR(n: number) {
  return new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 }).format(n)
}
export function iso(d: Date) {
  return d.toISOString().slice(0, 10)
}
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && iso(parsed) === value
}
export function getProjectionStartDate(viewStart: string, balancesStart: string) {
  return viewStart < balancesStart ? viewStart : balancesStart
}
export function addDays(d: Date, n: number) {
  const x = new Date(d)
  x.setUTCDate(x.getUTCDate() + n)
  return x
}
export function addMonths(d: Date, n: number) {
  const x = new Date(d)
  const day = x.getUTCDate()
  x.setUTCMonth(x.getUTCMonth() + n, 1)
  x.setUTCDate(Math.min(day, endOfMonth(x).getUTCDate()))
  return x
}
export function endOfMonth(d: Date) {
  const x = new Date(d)
  x.setUTCMonth(x.getUTCMonth() + 1, 0)
  x.setUTCHours(0, 0, 0, 0)
  return x
}
export function lastBusinessDay(d: Date) {
  const eom = endOfMonth(d)
  const x = new Date(eom)
  while (x.getUTCDay() === 0 || x.getUTCDay() === 6) {
    x.setUTCDate(x.getUTCDate() - 1)
  }
  return x
}
export function monthDate(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month, day))
}

// Returns start/end (YYYY-MM-DD) for the month containing the provided Date (local TZ, no ISO timezone shift)
export function monthDateRange(d: Date): { start: string; end: string } {
  const y = d.getFullYear()
  const m = d.getMonth() + 1 // 1-based
  const mm = String(m).padStart(2, '0')
  const start = `${y}-${mm}-01`
  const last = new Date(y, m, 0) // last day of month (passing next month day 0)
  const dd = String(last.getDate()).padStart(2, '0')
  const end = `${y}-${mm}-${dd}`
  return { start, end }
}

// Basic CSV builder (escaped + robust newlines)
export function buildCsv(rows: any[]): string {
  if (!rows || rows.length === 0) return ''
  const safe = (v: any) => {
    const s = String(v ?? '')
    if (s.includes('"') || s.includes(',') || s.includes('\n')) {
      return '"' + s.replace(/"/g, '""') + '"'
    }
    return s
  }
  const header = Object.keys(rows[0]).join(',')
  const body = rows.map((r) => Object.values(r).map(safe).join(',')).join('\n')
  return header + '\n' + body
}
