// Goals domain: types and helpers for progress/requirements/ETA and on-track calc

export type Cadence = 'weekly' | 'monthly'
export type DayToken = number | 'LBD'

export interface Goal {
  id: string
  name: string
  icon?: string
  color?: string
  targetAmount: number
  targetDate?: string // ISO optional
  startingBalance: number
  priority: 1 | 2 | 3 | 4 | 5
  autoContribution?: { amount: number; cadence: Cadence; day: DayToken }
  accountId: string // Now supports any dynamic account ID including custom goal accounts
  allowBorrowFrom: boolean
  borrowLimitPct?: number // default 0.3
  notes?: string
}

export function monthsUntil(fromISO: string, toISO?: string): number {
  if (!toISO) return Infinity
  const from = new Date(fromISO)
  const to = new Date(toISO)
  const years = to.getFullYear() - from.getFullYear()
  const months = to.getMonth() - from.getMonth()
  const total = years * 12 + months + (to.getDate() >= from.getDate() ? 0 : -1)
  return Math.max(0, total)
}

export function computeCurrentBalance(goal: Goal, accounts: Record<string, number>): number {
  const startingBalance = Number(goal.startingBalance || 0)
  
  // Check if the account exists in the simulation accounts
  if (goal.accountId in accounts) {
    const accVal = Number(accounts[goal.accountId] || 0) // Handle undefined/null values
    // If account is tracked in simulation, use the larger of starting balance or current simulation value
    return Math.max(startingBalance, accVal)
  }
  
  // For goal-specific accounts not in simulation (e.g., "emergency_funds"), use starting balance
  return startingBalance
}

export function requiredMonthly(goal: Goal, todayISO: string, accounts: Record<string, number>): number | null {
  if (!goal.targetDate) return null
  const bal = computeCurrentBalance(goal, accounts)
  const remaining = Math.max(0, goal.targetAmount - bal)
  const m = monthsUntil(todayISO, goal.targetDate)
  if (m <= 0) return remaining // past due or due this month
  return remaining / m
}

export function estimateEta(goal: Goal, todayISO: string, accounts: Record<string, number>): string | null {
  const amt = goal.autoContribution?.amount || 0
  if (!amt) return null
  const bal = computeCurrentBalance(goal, accounts)
  const remaining = Math.max(0, goal.targetAmount - bal)
  if (remaining <= 0) return todayISO
  const months = Math.ceil(remaining / Math.max(1, amt))
  const d = new Date(todayISO)
  d.setMonth(d.getMonth() + months)
  return d.toISOString().slice(0, 10)
}

export function isOnTrack(goal: Goal, todayISO: string, accounts: Record<string, number>, tolerancePct = 0.05): boolean | null {
  const req = requiredMonthly(goal, todayISO, accounts)
  if (req == null) return null
  const planned = goal.autoContribution?.amount || 0
  if (req === 0) return true
  const delta = Math.abs(planned - req) / req
  return delta <= tolerancePct
}

export function clampBorrowAmount(goal: Goal, accounts: Record<string, number>, requested: number): number {
  const bal = computeCurrentBalance(goal, accounts)
  const capPct = goal.borrowLimitPct ?? 0.3
  const cap = Math.max(0, bal * capPct)
  return Math.max(0, Math.min(cap, requested))
}

// Utilities to sync goals with Planned rows for contributions
export type Recurrence = { kind: 'weekly' | 'monthly_fixed' | 'monthly_lbd'; dayOfWeek?: number; day?: number }
export type Planned = {
  overrides?: import('../planner/model').OccurrenceChange[]
  id: string
  active: boolean
  type: 'income' | 'expense' | 'transfer'
  amount: number
  from?: string
  to?: string
  account?: string
  label: string
  start: string
  recurrence: Recurrence
}

export function goalContributionPlannedId(goalId: string) { return `goal-auto-${goalId}` }

export function plannedFromGoal(goal: Goal, todayISO: string): Planned | null {
  if (!goal.autoContribution || !goal.autoContribution.amount) return null
  const id = goalContributionPlannedId(goal.id)
  const label = `Goal: ${goal.name}`
  const amount = Math.max(0, goal.autoContribution.amount)
  const start = todayISO
  const rec: Recurrence = goal.autoContribution.cadence === 'weekly'
    ? { kind: 'weekly', dayOfWeek: (typeof goal.autoContribution.day === 'number' ? goal.autoContribution.day : 1) as number }
    : (goal.autoContribution.day === 'LBD'
      ? { kind: 'monthly_lbd' }
      : { kind: 'monthly_fixed', day: (goal.autoContribution.day as number) || 1 })
  return { id, active: true, type: 'transfer', amount, from: 'personal', to: goal.accountId, label, start, recurrence: rec }
}

export function syncGoalsIntoPlanned(planned: Planned[], goals: Goal[], todayISO: string): Planned[] {
  const keep = planned.filter(p => !String(p.id).startsWith('goal-auto-'))
  const adds = goals.map(g => plannedFromGoal(g, todayISO)).filter(Boolean) as Planned[]
  for (const p of adds) {
    const prior = planned.find(item => item.id === p.id)
    if (prior?.overrides) p.overrides = prior.overrides
  }
  return [...keep, ...adds]
}
