// Quick demo script to show the simulation output format
import { runSimulationExample } from './simulation-example'

console.log('=== CASHFLOW SIMULATION OUTPUT DEMO ===\n')

try {
  const result = runSimulationExample()
  
  console.log('📊 OVERALL SUMMARY:')
  console.log(JSON.stringify(result.overallSummary, null, 2))
  
  console.log('\n📅 DAILY SUMMARIES (first 3 days):')
  result.dailySummaries.slice(0, 3).forEach(day => {
    console.log(`\nDate: ${day.date}`)
    console.log(`  Start: €${day.startAmount.toFixed(2)}`)
    console.log(`  End: €${day.endAmount.toFixed(2)}`) 
    console.log(`  Change: €${day.netChange.toFixed(2)}`)
    console.log(`  Transactions: ${day.transactions.length}`)
    if (day.transactions.length > 0) {
      day.transactions.forEach(tx => {
        console.log(`    - ${tx.description}: €${tx.amount} (${tx.type})`)
      })
    }
    console.log(`  Account Balances:`, day.accountBalances)
  })
  
  console.log('\n🎯 GOALS:')
  result.goals.forEach(goal => {
    console.log(`- ${goal.name}: ${goal.progress}% complete (€${goal.targetAmount} target)`)
    if (goal.monthlyContribution) {
      console.log(`  Monthly contribution: €${goal.monthlyContribution}`)
    }
    if (goal.daysToTarget) {
      console.log(`  Days to target: ${goal.daysToTarget}`)
    }
  })
  
  console.log('\n💰 BUDGETS:')
  result.budgets.forEach(budget => {
    console.log(`- ${budget.category}:`)
    console.log(`  Budgeted: €${budget.budgetedAmount}`)
    console.log(`  Actual: €${budget.actualSpent}`)
    console.log(`  Remaining: €${budget.remaining}`)
    console.log(`  Progress: ${budget.progress}%`)
    console.log(`  Over budget: ${budget.isOverBudget}`)
  })
  
  console.log('\n📈 SUMMARY:')
  console.log(JSON.stringify(result.summary, null, 2))
  
} catch (error) {
  console.error('Error running simulation:', error)
}
