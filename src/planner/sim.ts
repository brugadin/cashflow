// Pure simulation and projection helpers.
// No UI imports. Designed for reuse and unit testing.

import { AccountId, AccountsMap, OneOff, Planned, Recurrence, ScenarioSet, SettingsState, addDays, endOfMonth, iso, lastBusinessDay, monthDate } from './model'

export function dailyFactor(annual: number) {
  return Math.pow(1 + annual, 1 / 365)
}

export function classifyPlanned(pl: Planned) {
  return {
    isETF: pl.type === 'transfer' && pl.to === 'invest',
    isTravel:
      pl.type === 'transfer' && ['dr_flights', 'dr_resort', 'dr_car', 'dr_excursions', 'ski_fund'].includes(pl.to as string),
    isWants: /^Wants/.test(pl.label),
  }
}

export function applyStaggerDate(d: Date, p: Planned, settings: SettingsState) {
  // Stagger feature permanently disabled
  return d
  const { isETF, isTravel, isWants } = classifyPlanned(p)
  const mm = d.getMonth()
  const yy = d.getFullYear()
  if (isETF) return monthDate(yy, mm, settings.etfDay)
  if (isTravel) return monthDate(yy, mm, settings.travelDay)
  if (isWants) return monthDate(yy, mm, settings.wantsDay)
  return d
}

export function expandPlanned(p: Planned, start: Date, end: Date, settings: SettingsState, budgetActuals?: any[]): OneOff[] {
  if (!p.active) return []
  const out: OneOff[] = []
  const rec = p.recurrence ?? { kind: 'none' as const }
  const until = rec.until ? new Date(rec.until) : end
  const startOfWindow = new Date(start)
  startOfWindow.setHours(0, 0, 0, 0)

  // Helper function to get budget actuals for a specific month/year and category
  const getBudgetActualsForMonth = (date: Date, category: string) => {
    if (!budgetActuals || !category) return []
    const year = date.getFullYear()
    const month = date.getMonth() + 1
    const monthKey = `${year}-${month.toString().padStart(2, '0')}`
    
    return budgetActuals.filter(actual => 
      actual.category === category && 
      actual.date.startsWith(monthKey)
    )
  }

  // Helper function to calculate remaining budget amount for the month
  const getRemainingBudgetAmount = (date: Date, originalAmount: number) => {
    if (!p.budgetCategory) return originalAmount
    
    const actuals = getBudgetActualsForMonth(date, p.budgetCategory)
    const totalActuals = actuals.reduce((sum, actual) => sum + actual.amount, 0)
    
    // For recurring expenses, reduce the planned amount by actual expenses
    // This ensures that when users enter actual expenses, the recurring amount decreases
    let adjustedAmount = originalAmount - totalActuals
    
    // For monthly recurring expenses, we need to consider the full month's budget
    if (rec.kind === 'monthly_fixed' || rec.kind === 'monthly_eom' || rec.kind === 'monthly_lbd') {
      // The adjustment should be the total actuals for the month
      adjustedAmount = Math.max(0, originalAmount - totalActuals)
    } else if (rec.kind === 'weekly') {
      // For weekly expenses, distribute the adjustment across all weeks in the month
      const year = date.getFullYear()
      const month = date.getMonth() + 1
      const daysInMonth = new Date(year, month, 0).getDate()
      const weeksInMonth = Math.ceil(daysInMonth / 7)
      const weeklyAdjustment = totalActuals / weeksInMonth
      adjustedAmount = Math.max(0, originalAmount - weeklyAdjustment)
    }
    
    return Math.max(0, adjustedAmount)
  }

  const push = (d: Date, customAmount?: number) => {
    if (d < start || d > end) return
    
    // Use custom amount if provided, otherwise calculate remaining budget amount
    const finalAmount = customAmount !== undefined ? customAmount : getRemainingBudgetAmount(d, p.amount)
    
    // Only add the transaction if there's a remaining amount
    if (finalAmount > 0.01) {
      out.push({
        id: `${p.id}-${iso(d)}`,
        date: iso(d),
        type: p.type,
        amount: finalAmount,
        from: p.from,
        to: p.to,
        account: p.account,
        label: p.label,
        // propagate conscious spending classification if present
        spendClass: (p as any).spendClass,
      })
    }
  }

  switch (rec.kind) {
    case 'none': {
      let d = new Date(p.start)
      d = applyStaggerDate(d, p, settings)
      push(d)
      return out
    }
    case 'weekly': {
      // Start from the original planned start date to ensure past recurrences are included
      let d = new Date(p.start)
      const wantDow = rec.dayOfWeek ?? 0
      while (d.getDay() !== wantDow) d = addDays(d, 1)
      
      // Generate all occurrences from the original start date, not just from simulation start
      while (d <= until) {
        push(d)
        d = addDays(d, 7)
      }
      return out
    }
    case 'monthly_fixed': {
      // Start from the planned start date to include past months if necessary
      const planStart = new Date(p.start)
      let iter = new Date(planStart.getFullYear(), planStart.getMonth(), 1)
      
      while (iter <= until) {
        // Create date string in YYYY-MM-DD format and parse it the same way as planStart
        const yearStr = iter.getFullYear().toString()
        const monthStr = (iter.getMonth() + 1).toString().padStart(2, '0')
        const dayStr = (rec.day || 1).toString().padStart(2, '0')
        const dateStr = `${yearStr}-${monthStr}-${dayStr}`
        const d = new Date(dateStr)
        
        // Only include if this specific occurrence date is at or after the planned start
        if (d >= planStart) {
          push(applyStaggerDate(d, p, settings))
        }
        iter.setMonth(iter.getMonth() + 1, 1)
      }
      return out
    }
    case 'monthly_eom': {
      // Start from the planned start date to include past months if necessary  
      const planStart = new Date(p.start)
      let iter = new Date(planStart.getFullYear(), planStart.getMonth(), 1)
      
      while (iter <= until) {
        const d = endOfMonth(iter)
        // Only include if this specific occurrence date is at or after the planned start
        if (d >= planStart) {
          push(d)
        }
        iter.setMonth(iter.getMonth() + 1, 1)
      }
      return out
    }
    case 'monthly_lbd': {
      // Start from the planned start date to include past months if necessary
      const planStart = new Date(p.start)
      let iter = new Date(planStart.getFullYear(), planStart.getMonth(), 1)
      
      while (iter <= until) {
        const d = lastBusinessDay(iter)
        // Only include if this specific occurrence date is at or after the planned start
        if (d >= planStart) {
          push(d)
        }
        iter.setMonth(iter.getMonth() + 1, 1)
      }
      return out
    }
  }
}

export function simulate(accounts: AccountsMap, planned: Planned[], oneOffs: OneOff[], start: Date, end: Date, settings: SettingsState, budgetActuals?: any[]) {
  const balances: AccountsMap = JSON.parse(JSON.stringify(accounts))
  const txs: OneOff[] = []
  planned.forEach((p) => txs.push(...expandPlanned(p, start, end, settings, budgetActuals)))
  txs.push(...oneOffs)
  txs.sort((a, b) => a.date.localeCompare(b.date))

  const days: any[] = []
  const etfInflowsByDate: Record<string, number> = {}

  let i = 0
  let cursor = new Date(start)
  while (cursor <= end) {
    const dayIso = iso(cursor)
    while (i < txs.length && txs[i].date === dayIso) {
      const t = txs[i]
      const isETF = t.type === 'transfer' && t.from === 'personal' && t.to === 'invest'
      if (isETF) {
        const planAmt = t.amount
        const headroom = balances.personal - settings.guardrailFloor
        const actual = Math.max(0, Math.min(planAmt, headroom))
        if (actual > 0) {
          balances.personal -= actual
          balances.invest += actual
          etfInflowsByDate[dayIso] = (etfInflowsByDate[dayIso] || 0) + actual
        }
      } else if (t.type === 'income' && t.account) {
        balances[t.account] += t.amount
      } else if (t.type === 'expense' && t.account) {
        balances[t.account] -= t.amount
      } else if (t.type === 'transfer' && t.from && t.to) {
        balances[t.from] -= t.amount
        balances[t.to] += t.amount
      }
      i++
    }
    // Auto-protect: if personal falls below overdraft, top-up from shared when enabled
    // Auto-protect overdraft feature permanently disabled
    /*
    if (settings.autoProtectFloor && balances.personal < settings.overdraftLimit) {
      const needed = settings.overdraftLimit - balances.personal + 100 // small buffer
      const canMove = Math.max(0, Math.min(needed, balances.shared))
      if (canMove > 0) {
        balances.shared -= canMove
        balances.personal += canMove
      }
    }
    */
    days.push({ date: dayIso, ...balances })
    cursor = addDays(cursor, 1)
  }
  return { days, txs, etfInflowsByDate }
}

export function computeProfitSeries(
  days: { date: string }[],
  etfInflowsByDate: Record<string, number>,
  alloc: { ai: number; tech: number; global: number },
  returns: { ai: ScenarioSet; tech: ScenarioSet; global: ScenarioSet }
) {
  const keys = ['ai', 'tech', 'global'] as const
  const totalAlloc = Math.max(alloc.ai + alloc.tech + alloc.global, 1)
  const af = { ai: alloc.ai / totalAlloc, tech: alloc.tech / totalAlloc, global: alloc.global / totalAlloc } as const
  const value: any = { ai: { bear: 0, base: 0, bull: 0 }, tech: { bear: 0, base: 0, bull: 0 }, global: { bear: 0, base: 0, bull: 0 } }
  const contrib: any = { ai: 0, tech: 0, global: 0 }
  const f: any = {
    ai: { bear: dailyFactor(returns.ai.bear), base: dailyFactor(returns.ai.base), bull: dailyFactor(returns.ai.bull) },
    tech: { bear: dailyFactor(returns.tech.bear), base: dailyFactor(returns.tech.base), bull: dailyFactor(returns.tech.bull) },
    global: { bear: dailyFactor(returns.global.bear), base: dailyFactor(returns.global.base), bull: dailyFactor(returns.global.bull) },
  }
  const out: Record<string, any> = {}
  for (const d of days) {
    for (const k of keys) {
      value[k].bear *= f[k].bear
      value[k].base *= f[k].base
      value[k].bull *= f[k].bull
    }
    const inflow = etfInflowsByDate[d.date] || 0
    if (inflow > 0) {
      const aiAmt = inflow * af.ai
      const techAmt = inflow * af.tech
      const glAmt = inflow * af.global
      contrib.ai += aiAmt
      contrib.tech += techAmt
      contrib.global += glAmt
      value.ai.bear += aiAmt
      value.ai.base += aiAmt
      value.ai.bull += aiAmt
      value.tech.bear += techAmt
      value.tech.base += techAmt
      value.tech.bull += techAmt
      value.global.bear += glAmt
      value.global.base += glAmt
      value.global.bull += glAmt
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
