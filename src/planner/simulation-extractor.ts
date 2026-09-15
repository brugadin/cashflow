// Extracted simulation logic to generate cashflow chart data in specified format
// This module is functional and doesn't depend on external state or UI components

import {
  AccountId,
  AccountsMap,
  Planned,
  OneOff,
  SettingsState,
  defaultSettings,
  ensureSettings,
  sanitizePlanned,
  ensureAccountsForGoals,
  addMonths,
  iso,
  addDays,
  recurrenceSummary
} from './model'
import { simulate, computeProfitSeries } from './sim'

// Types for the output format
export interface SimulationTransaction {
  id: string
  description: string
  amount: number
  type: 'income' | 'expense' | 'transfer'
  account?: string
  from?: string
  to?: string
  spendClass?: string
  budgetCategory?: string
}

export interface DailySummary {
  date: string
  startAmount: number
  endAmount: number
  netChange: number
  transactions: SimulationTransaction[]
  accountBalances: Record<string, number>
}

export interface AccountSummary {
  accountId: string
  name: string
  startingBalance: number
  endingBalance: number
  netChange: number
  type: 'spending' | 'investment' | 'savings'
}

export interface GoalSummary {
  goalId: string
  accountId?: string
  name: string
  targetAmount: number
  progress: number
  isComplete: boolean
  daysToTarget?: number
  monthlyContribution?: number
}

export interface BudgetSummary {
  category: string
  budgetedAmount: number
  monthlyAmount: number
  actualSpent: number
  remaining: number
  progress: number
  isOverBudget: boolean
  recurrenceReset: 'weekly' | 'monthly' | 'none'
  spendClass?: string
}

export interface SimulationSummary {
  overallSummary: {
    reportStartDate: string
    reportEndDate: string
    totalDays: number
    netCashFlow: number
    initialTotalBalance: number
    finalTotalBalance: number
    accounts: AccountSummary[]
  }
  dailySummaries: DailySummary[]
  goals: GoalSummary[]
  budgets: BudgetSummary[]
  summary: {
    initialTotalBalance: number
    finalTotalBalance: number
    totalIncome: number
    totalExpenses: number
  }
}

// Helper to determine account type
function getAccountType(accountId: string): 'spending' | 'investment' | 'savings' {
  if (accountId === 'invest') return 'investment'
  if (['dr_flights', 'dr_resort', 'dr_car', 'dr_excursions', 'ski_fund', 'vacation_fund'].includes(accountId)) {
    return 'savings'
  }
  return 'spending'
}

// Helper to get account display name
function getAccountDisplayName(accountId: string): string {
  const displayNames: Record<string, string> = {
    'dr_flights': 'Flight Fund',
    'dr_resort': 'Resort Fund', 
    'dr_car': 'Car Fund',
    'dr_excursions': 'Excursion Fund',
    'ski_fund': 'Ski Fund',
    'vacation_fund': 'Vacation Fund'
  }
  return displayNames[accountId] || accountId.replace(/_/g, ' ')
}

// Helper to calculate budget totals for a category
function calculateBudgetTotals(
  category: string,
  planned: Planned[],
  budgetActuals: Array<{ category: string; amount: number; date: string }>,
  startDate: string,
  endDate: string
): { budgetedAmount: number; actualSpent: number; recurrenceReset: 'weekly' | 'monthly' | 'none'; spendClass?: string } {
  // Find planned items for this category
  const plannedForCategory = planned.filter(p => 
    p.active && p.budgetCategory === category && p.type === 'expense'
  )
  
  if (plannedForCategory.length === 0) {
    return { budgetedAmount: 0, actualSpent: 0, recurrenceReset: 'none' }
  }

  // Calculate budgeted amount based on recurrence
  let budgetedAmount = 0
  let recurrenceReset: 'weekly' | 'monthly' | 'none' = 'none'
  let spendClass: string | undefined

  for (const p of plannedForCategory) {
    if ((p as any).spendClass) {
      spendClass = (p as any).spendClass
    }

    if (p.recurrence?.kind === 'weekly') {
      recurrenceReset = 'weekly'
      // Calculate weeks in the date range
      const start = new Date(startDate)
      const end = new Date(endDate)
      const daysDiff = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
      const weeks = Math.ceil(daysDiff / 7)
      budgetedAmount += p.amount * weeks
    } else if (p.recurrence?.kind.startsWith('monthly')) {
      recurrenceReset = 'monthly'
      // Calculate months in the date range
      const start = new Date(startDate)
      const end = new Date(endDate)
      const monthsDiff = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1
      budgetedAmount += p.amount * monthsDiff
    } else {
      budgetedAmount += p.amount
    }
  }

  // Calculate actual spent from budget actuals
  const actualSpent = budgetActuals
    .filter(a => a.category === category && a.date >= startDate && a.date <= endDate)
    .reduce((sum, a) => sum + a.amount, 0)

  return { budgetedAmount, actualSpent, recurrenceReset, spendClass }
}

// Helper to calculate goal progress
function calculateGoalProgress(
  goal: any,
  accounts: AccountsMap,
  planned: Planned[],
  startDate: string
): { progress: number; isComplete: boolean; daysToTarget?: number; monthlyContribution?: number } {
  const currentBalance = accounts[goal.accountId] || 0
  const targetAmount = goal.targetAmount || 0
  
  if (targetAmount <= 0) {
    return { progress: 0, isComplete: false }
  }

  const progress = Math.min(100, (currentBalance / targetAmount) * 100)
  const isComplete = currentBalance >= targetAmount

  if (isComplete) {
    return { progress, isComplete }
  }

  // Calculate monthly contribution from planned transfers to this account
  const monthlyContribution = planned
    .filter(p => p.active && p.type === 'transfer' && p.to === goal.accountId)
    .filter(p => p.recurrence?.kind?.startsWith('monthly'))
    .reduce((sum, p) => sum + p.amount, 0)

  if (monthlyContribution > 0) {
    const remaining = targetAmount - currentBalance
    const monthsToTarget = Math.ceil(remaining / monthlyContribution)
    const daysToTarget = monthsToTarget * 30 // Approximation
    return { progress, isComplete, daysToTarget, monthlyContribution }
  }

  return { progress, isComplete, monthlyContribution: 0 }
}

/**
 * Generate simulation data for cashflow visualization
 * 
 * @param accounts - Account balances map
 * @param planned - Planned transactions array  
 * @param oneOffs - One-off transactions array
 * @param goals - Goals array (optional)
 * @param budgetActuals - Budget actuals array (optional)
 * @param startDate - Simulation start date (YYYY-MM-DD)
 * @param endDate - Simulation end date (YYYY-MM-DD)  
 * @param settings - Settings state (optional, uses defaults if not provided)
 * @param anchorDate - Real balance anchor date (YYYY-MM-DD); defaults to startDate. Dates
 *   before the anchor are reconstructed for display only and never affect the anchor-day balance.
 * @returns SimulationSummary with all required data for chart visualization
 */
export function generateSimulationData(
  accounts: AccountsMap,
  planned: Planned[],
  oneOffs: OneOff[],
  goals: any[] = [],
  budgetActuals: Array<{ category: string; amount: number; date: string; id?: string; label?: string }> = [],
  startDate: string,
  endDate: string,
  settings: SettingsState = defaultSettings,
  anchorDate: string = startDate
): SimulationSummary {
  // Ensure settings are properly structured
  const safeSettings = ensureSettings(settings)
  
  // Ensure accounts include all needed accounts for goals and planned items
  const safeAccounts = ensureAccountsForGoals(accounts, goals, planned)
  
  // Create budget actual one-offs for simulation
  const budgetActualOneOffs: OneOff[] = budgetActuals.map(actual => {
    // Find matching planned item to get account and spendClass
    const matchingPlanned = planned.find(p => 
      p.active && p.budgetCategory === actual.category && p.type === 'expense'
    )
    const account = matchingPlanned?.account || 'personal'
    
    return {
      id: `budgetactual-${actual.id || Date.now()}`,
      date: actual.date,
      type: 'expense' as const,
      amount: actual.amount,
      account: account as AccountId,
      label: actual.label || `${actual.category} expense`,
      budgetCategory: actual.category,
      spendClass: (matchingPlanned as any)?.spendClass
    }
  })
  
  // Merge one-offs with budget actuals
  const allOneOffs = [...oneOffs, ...budgetActualOneOffs]
  
  // Run the simulation
  const simulation = simulate(
    safeAccounts,
    planned,
    allOneOffs,
    new Date(startDate),
    new Date(endDate),
    safeSettings,
    budgetActuals,
    new Date(anchorDate)
  )
  
  // Calculate initial and final total balances
  const initialTotalBalance = Object.values(safeAccounts).reduce((sum, balance) => sum + balance, 0)
  const finalDay = simulation.days[simulation.days.length - 1]
  const finalTotalBalance = finalDay ? 
    Object.keys(safeAccounts).reduce((sum, accountId) => sum + (finalDay[accountId] || 0), 0) : 
    initialTotalBalance
  
  // Create account summaries
  const accountSummaries: AccountSummary[] = Object.keys(safeAccounts).map(accountId => {
    const startingBalance = safeAccounts[accountId]
    const endingBalance = finalDay ? (finalDay[accountId] || 0) : startingBalance
    const netChange = endingBalance - startingBalance
    
    return {
      accountId,
      name: getAccountDisplayName(accountId),
      startingBalance,
      endingBalance,
      netChange,
      type: getAccountType(accountId)
    }
  })
  
  // Create daily summaries
  const dailySummaries: DailySummary[] = []
  let previousTotalBalance = initialTotalBalance
  
  simulation.days.forEach((day, index) => {
    const dayDate = day.date
    const currentTotalBalance = Object.keys(safeAccounts).reduce((sum, accountId) => sum + (day[accountId] || 0), 0)
    const netChange = currentTotalBalance - previousTotalBalance
    
    // Get transactions for this day
    const dayTransactions = simulation.txs
      .filter(tx => tx.date === dayDate)
      .map(tx => ({
        id: tx.id,
        description: tx.label,
        amount: tx.amount,
        type: tx.type,
        account: tx.account,
        from: tx.from,
        to: tx.to,
        spendClass: (tx as any).spendClass,
        budgetCategory: (tx as any).budgetCategory
      }))
    
    // Create account balances snapshot
    const accountBalances: Record<string, number> = {}
    Object.keys(safeAccounts).forEach(accountId => {
      accountBalances[accountId] = day[accountId] || 0
    })
    
    dailySummaries.push({
      date: dayDate,
      startAmount: previousTotalBalance,
      endAmount: currentTotalBalance,
      netChange,
      transactions: dayTransactions,
      accountBalances
    })
    
    previousTotalBalance = currentTotalBalance
  })
  
  // Calculate total income and expenses
  let totalIncome = 0
  let totalExpenses = 0
  
  simulation.txs.forEach(tx => {
    if (tx.type === 'income') {
      totalIncome += tx.amount
    } else if (tx.type === 'expense') {
      totalExpenses += tx.amount
    }
  })
  
  // Create goal summaries
  const goalSummaries: GoalSummary[] = goals.map(goal => {
    const progressData = calculateGoalProgress(goal, safeAccounts, planned, startDate)
    
    return {
      goalId: goal.id || goal.name.toLowerCase().replace(/\s+/g, '-'),
      accountId: goal.accountId,
      name: goal.name,
      targetAmount: goal.targetAmount || 0,
      progress: Math.round(progressData.progress),
      isComplete: progressData.isComplete,
      daysToTarget: progressData.daysToTarget,
      monthlyContribution: progressData.monthlyContribution
    }
  })
  
  // Create budget summaries
  const budgetCategories = new Set<string>()
  planned.forEach(p => {
    if (p.budgetCategory) {
      budgetCategories.add(p.budgetCategory)
    }
  })
  budgetActuals.forEach(a => budgetCategories.add(a.category))
  
  const budgetSummaries: BudgetSummary[] = Array.from(budgetCategories).map(category => {
    const budgetData = calculateBudgetTotals(category, planned, budgetActuals, startDate, endDate)
    const remaining = Math.max(0, budgetData.budgetedAmount - budgetData.actualSpent)
    const progress = budgetData.budgetedAmount > 0 ? 
      Math.round((budgetData.actualSpent / budgetData.budgetedAmount) * 100) : 0
    const isOverBudget = budgetData.actualSpent > budgetData.budgetedAmount
    
    return {
      category,
      budgetedAmount: budgetData.budgetedAmount,
      monthlyAmount: budgetData.recurrenceReset === 'monthly' ? budgetData.budgetedAmount : 
                    budgetData.recurrenceReset === 'weekly' ? budgetData.budgetedAmount / 4 : 0,
      actualSpent: budgetData.actualSpent,
      remaining,
      progress,
      isOverBudget,
      recurrenceReset: budgetData.recurrenceReset,
      spendClass: budgetData.spendClass
    }
  })
  
  // Calculate total days
  const start = new Date(startDate)
  const end = new Date(endDate)
  const totalDays = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1
  
  return {
    overallSummary: {
      reportStartDate: startDate,
      reportEndDate: endDate,
      totalDays,
      netCashFlow: finalTotalBalance - initialTotalBalance,
      initialTotalBalance,
      finalTotalBalance,
      accounts: accountSummaries
    },
    dailySummaries,
    goals: goalSummaries,
    budgets: budgetSummaries,
    summary: {
      initialTotalBalance,
      finalTotalBalance,
      totalIncome,
      totalExpenses
    }
  }
}

// Export convenience function for common use case
export function extractSimulationData(
  accounts: AccountsMap,
  planned: Planned[],
  oneOffs: OneOff[] = [],
  startDate: string,
  endDate: string,
  options: {
    goals?: any[]
    budgetActuals?: Array<{ category: string; amount: number; date: string; id?: string; label?: string }>
    settings?: SettingsState
    anchorDate?: string
  } = {}
): SimulationSummary {
  return generateSimulationData(
    accounts,
    planned,
    oneOffs,
    options.goals || [],
    options.budgetActuals || [],
    startDate,
    endDate,
    options.settings || defaultSettings,
    options.anchorDate || startDate
  )
}
