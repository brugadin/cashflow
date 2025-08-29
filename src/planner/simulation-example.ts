// Example usage of the extracted simulation logic
// This demonstrates how to use the functional simulation extractor

import { 
  generateSimulationData, 
  extractSimulationData,
  type SimulationSummary 
} from './simulation-extractor'
import type { AccountsMap, Planned, OneOff, SettingsState } from './model'

// Example data that would typically come from your application state
const exampleAccounts: AccountsMap = {
  personal: 5000,
  shared: 2000,
  invest: 15000,
  dr_flights: 500,
  ski_fund: 1200,
  vacation_fund: 800
}

const examplePlanned: Planned[] = [
  {
    id: 'salary-1',
    active: true,
    type: 'income',
    amount: 4500,
    account: 'personal',
    label: 'Monthly Salary',
    start: '2025-08-01',
    recurrence: { kind: 'monthly_fixed', day: 1 },
    spendClass: undefined
  },
  {
    id: 'groceries-1',
    active: true,
    type: 'expense',
    amount: 175,
    account: 'personal',
    label: 'Groceries',
    start: '2025-08-01',
    recurrence: { kind: 'weekly', dayOfWeek: 1 },
    budgetCategory: 'groceries',
    spendClass: 'fixed'
  },
  {
    id: 'invest-transfer-1',
    active: true,
    type: 'transfer',
    amount: 500,
    from: 'personal',
    to: 'invest',
    label: 'Investment Transfer',
    start: '2025-08-01',
    recurrence: { kind: 'monthly_fixed', day: 27 },
    spendClass: 'investments'
  }
]

const exampleOneOffs: OneOff[] = [
  {
    id: 'bonus-1',
    date: '2025-08-15',
    type: 'income',
    amount: 2000,
    account: 'personal',
    label: 'Performance Bonus'
  }
]

const exampleGoals = [
  {
    id: 'vacation-fund-goal',
    accountId: 'vacation_fund',
    name: 'Dream Vacation Fund',
    targetAmount: 5000
  },
  {
    id: 'emergency-fund-goal', 
    accountId: 'personal',
    name: 'Emergency Fund',
    targetAmount: 10000
  }
]

const exampleBudgetActuals = [
  {
    id: 'grocery-actual-1',
    category: 'groceries',
    amount: 180,
    date: '2025-08-05',
    label: 'Supermarket groceries'
  }
]

// Function to demonstrate usage
export function runSimulationExample(): SimulationSummary {
  console.log('Running simulation example...')
  
  // Option 1: Use the main function with all parameters
  const result1 = generateSimulationData(
    exampleAccounts,
    examplePlanned,
    exampleOneOffs,
    exampleGoals,
    exampleBudgetActuals,
    '2025-08-01',
    '2025-08-31'
    // settings parameter is optional, will use defaults
  )
  
  // Option 2: Use the convenience function with options object
  const result2 = extractSimulationData(
    exampleAccounts,
    examplePlanned,
    exampleOneOffs,
    '2025-08-01',
    '2025-08-31',
    {
      goals: exampleGoals,
      budgetActuals: exampleBudgetActuals
      // settings is optional
    }
  )
  
  console.log('Simulation completed!')
  console.log('Overall Summary:', result1.overallSummary)
  console.log('Daily Summaries Count:', result1.dailySummaries.length)
  console.log('Goals Count:', result1.goals.length)
  console.log('Budgets Count:', result1.budgets.length)
  
  return result1
}

// Function to extract just chart data (if you only need the daily data for charts)
export function extractChartData(
  accounts: AccountsMap,
  planned: Planned[],
  oneOffs: OneOff[],
  startDate: string,
  endDate: string
) {
  const fullData = extractSimulationData(accounts, planned, oneOffs, startDate, endDate)
  
  // Return just the data needed for charts
  return {
    dailyData: fullData.dailySummaries.map(day => ({
      date: day.date,
      totalBalance: day.endAmount,
      netChange: day.netChange,
      ...day.accountBalances // Spread individual account balances for chart lines
    })),
    summary: fullData.summary,
    accounts: fullData.overallSummary.accounts
  }
}

// Example of how to use this in your application:
/*
import { extractSimulationData } from './planner/simulation-extractor'

// In your component or service:
const simulationData = extractSimulationData(
  userAccounts,
  userPlanned,
  userOneOffs,
  '2025-08-01',
  '2025-12-31',
  {
    goals: userGoals,
    budgetActuals: userBudgetActuals,
    settings: userSettings
  }
)

// Use the data for charts, reports, etc.
console.log(simulationData.overallSummary)
simulationData.dailySummaries.forEach(day => {
  console.log(`${day.date}: ${day.endAmount} (${day.transactions.length} transactions)`)
})
*/
