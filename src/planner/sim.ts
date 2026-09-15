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
  
  // Current date for budget override logic
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  // Helper function to get budget actuals for a specific occurrence and category
  const getBudgetActualsForOccurrence = (occurrenceDate: Date, category: string) => {
    if (!budgetActuals || !category) return []
    
    // Generate all occurrences to find the correct period for this occurrence
    const allOccurrences = generateAllOccurrences()
    const currentOccurrenceIndex = allOccurrences.findIndex(occ => occ.getTime() === occurrenceDate.getTime())
    
    if (currentOccurrenceIndex === -1) return []
    
    // Define the period for this specific occurrence based on recurrence type
    let periodStart: Date
    let periodEnd: Date
    
    if (rec.kind === 'weekly') {
      // For weekly: match actuals from the previous occurrence (or start) up to this occurrence
      if (currentOccurrenceIndex === 0) {
        // First occurrence: use 7 days before as period start
        periodStart = new Date(occurrenceDate)
        periodStart.setDate(periodStart.getDate() - 7)
      } else {
        // Use previous occurrence as period start
        periodStart = new Date(allOccurrences[currentOccurrenceIndex - 1])
        periodStart.setDate(periodStart.getDate() + 1) // Day after previous occurrence
      }
      periodEnd = new Date(occurrenceDate)
    } else if (rec.kind === 'monthly_fixed' || rec.kind === 'monthly_eom' || rec.kind === 'monthly_lbd') {
      // For monthly: match actuals from the entire month
      periodStart = new Date(occurrenceDate.getFullYear(), occurrenceDate.getMonth(), 1)
      periodEnd = new Date(occurrenceDate.getFullYear(), occurrenceDate.getMonth() + 1, 0)
    } else {
      // For one-time occurrences, use the exact date
      periodStart = new Date(occurrenceDate)
      periodEnd = new Date(occurrenceDate)
    }
    
    // Filter budget actuals that fall within this occurrence's period
    return budgetActuals.filter(actual => {
      if (actual.category !== category) return false
      
      const actualDate = new Date(actual.date)
      return actualDate >= periodStart && actualDate <= periodEnd
    })
  }

  // Helper function to generate all occurrences for period calculation
  const generateAllOccurrences = () => {
    const occurrences: Date[] = []
    
    switch (rec.kind) {
      case 'weekly': {
        let d = new Date(p.start)
        const wantDow = rec.dayOfWeek ?? 0
        while (d.getDay() !== wantDow) d = addDays(d, 1)
        
        while (d <= until) {
          occurrences.push(new Date(d))
          d = addDays(d, 7)
        }
        break
      }
      case 'monthly_fixed': {
        const planStart = new Date(p.start)
        let iter = new Date(planStart.getFullYear(), planStart.getMonth(), 1)
        
        while (iter <= until) {
          const yearStr = iter.getFullYear().toString()
          const monthStr = (iter.getMonth() + 1).toString().padStart(2, '0')
          const dayStr = (rec.day || 1).toString().padStart(2, '0')
          const dateStr = `${yearStr}-${monthStr}-${dayStr}`
          const d = new Date(dateStr)
          
          if (d >= planStart) {
            occurrences.push(applyStaggerDate(d, p, settings))
          }
          iter.setMonth(iter.getMonth() + 1, 1)
        }
        break
      }
      case 'monthly_eom': {
        const planStart = new Date(p.start)
        let iter = new Date(planStart.getFullYear(), planStart.getMonth(), 1)
        
        while (iter <= until) {
          const d = endOfMonth(iter)
          if (d >= planStart) {
            occurrences.push(new Date(d))
          }
          iter.setMonth(iter.getMonth() + 1, 1)
        }
        break
      }
      case 'monthly_lbd': {
        const planStart = new Date(p.start)
        let iter = new Date(planStart.getFullYear(), planStart.getMonth(), 1)
        
        while (iter <= until) {
          const d = lastBusinessDay(iter)
          if (d >= planStart) {
            occurrences.push(new Date(d))
          }
          iter.setMonth(iter.getMonth() + 1, 1)
        }
        break
      }
    }
    
    return occurrences.sort((a, b) => a.getTime() - b.getTime())
  }

  // Helper function to calculate remaining budget amount for a specific occurrence
  const getRemainingBudgetAmount = (occurrenceDate: Date, originalAmount: number) => {
    if (!p.budgetCategory) return originalAmount
    
    const actuals = getBudgetActualsForOccurrence(occurrenceDate, p.budgetCategory)
    const totalActuals = actuals.reduce((sum, actual) => sum + Math.abs(actual.amount), 0)
    
    // Reduce the planned amount by actual expenses for this specific occurrence
    const adjustedAmount = Math.max(0, Math.abs(originalAmount) - totalActuals)
    
    return originalAmount < 0 ? -adjustedAmount : adjustedAmount
  }

  // Helper function to check if budget actuals should override this specific recurring transaction
  const shouldSkipDueToBudgetOverride = (occurrenceDate: Date) => {
    // Only apply budget override logic for recurring transactions with budget categories
    if (!p.budgetCategory || rec.kind === 'none') return false
    
    // Only override if today >= occurrence date (date has passed or is today)
    if (today < occurrenceDate) return false
    
    // Check if there are any budget actuals for this specific occurrence period
    const actuals = getBudgetActualsForOccurrence(occurrenceDate, p.budgetCategory)
    const totalActuals = actuals.reduce((sum, actual) => sum + Math.abs(actual.amount), 0)
    
    // If any budget was used (even €0.01), skip the recurring transaction
    return totalActuals > 0
  }

  const push = (d: Date, customAmount?: number) => {
    if (d < start || d > end) return
    
    // Check if this specific occurrence should be skipped due to budget override
    if (shouldSkipDueToBudgetOverride(d)) {
      return // Skip this recurring transaction entirely
    }
    
    // Use custom amount if provided, otherwise calculate remaining budget amount for future dates
    const finalAmount = customAmount !== undefined ? customAmount : 
      (today < d ? getRemainingBudgetAmount(d, p.amount) : p.amount)
    
    // Only add the transaction if there's a remaining amount
    if (Math.abs(finalAmount) > 0.01) {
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
        // propagate budget category for conscious spending calculation
        budgetCategory: p.budgetCategory,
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

// `accounts` always represents the real, current balance as of the anchor date
// (the start of the day, before that day's transactions run). Widening the view
// to show dates before the anchor must never replay those already-happened
// transactions on top of the current balance, or the anchor-day (and every day
// after it) would double-count them and drift depending on how far back the
// view was opened. `anchorDate` (defaults to `start`, preserving prior behavior
// for callers that don't pass it) marks where the authoritative forward
// simulation begins; anything earlier is reconstructed only for display.
export function simulate(
  accounts: AccountsMap,
  planned: Planned[],
  oneOffs: OneOff[],
  start: Date,
  end: Date,
  settings: SettingsState,
  budgetActuals?: any[],
  anchorDate?: Date
) {
  const anchor = anchorDate ?? start
  const txs: OneOff[] = []
  planned.forEach((p) => txs.push(...expandPlanned(p, start, end, settings, budgetActuals)))
  const startIso = iso(start)
  const endIso = iso(end)
  txs.push(...oneOffs.filter((transaction) => transaction.date >= startIso && transaction.date <= endIso))
  txs.sort((a, b) => a.date.localeCompare(b.date))

  const etfInflowsByDate: Record<string, number> = {}

  const applyDayTxs = (balances: AccountsMap, dayIso: string, i: number): number => {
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
    return i
  }

  const days: any[] = []

  if (anchor > start) {
    // Reconstruct pre-anchor days for display only: back-solve a seed balance that,
    // once the pre-anchor transactions are replayed forward, lands back on the real
    // anchor balance. This trajectory never feeds into the authoritative simulation below.
    const anchorIso = iso(anchor)
    const netEffect: Record<string, number> = {}
    for (const t of txs) {
      if (t.date >= anchorIso) break
      if (t.type === 'income' && t.account) netEffect[t.account] = (netEffect[t.account] || 0) + t.amount
      else if (t.type === 'expense' && t.account) netEffect[t.account] = (netEffect[t.account] || 0) - t.amount
      else if (t.type === 'transfer' && t.from && t.to) {
        netEffect[t.from] = (netEffect[t.from] || 0) - t.amount
        netEffect[t.to] = (netEffect[t.to] || 0) + t.amount
      }
    }
    const preBalances: AccountsMap = JSON.parse(JSON.stringify(accounts))
    Object.keys(preBalances).forEach((k) => {
      preBalances[k] = accounts[k] - (netEffect[k] || 0)
    })

    let i = 0
    let cursor = new Date(start)
    const dayBeforeAnchor = addDays(anchor, -1)
    while (cursor <= dayBeforeAnchor) {
      const dayIso = iso(cursor)
      i = applyDayTxs(preBalances, dayIso, i)
      days.push({ date: dayIso, ...preBalances })
      cursor = addDays(cursor, 1)
    }
  }

  // Authoritative simulation: always seeded from the real current balances at the anchor,
  // regardless of how far back the requested view window starts.
  const balances: AccountsMap = JSON.parse(JSON.stringify(accounts))
  const anchorIso = iso(anchor)
  let j = txs.findIndex((t) => t.date >= anchorIso)
  if (j === -1) j = txs.length
  let cursor = anchor > start ? new Date(anchor) : new Date(start)
  while (cursor <= end) {
    const dayIso = iso(cursor)
    j = applyDayTxs(balances, dayIso, j)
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
