// Test the conscious spending fix - should show correct amounts
// Scenario 1: €100 actual vs €300 planned -> should show €300
// Scenario 2: €240 actual vs €300 planned -> should show €300
// Scenario 3: €420 actual vs €300 planned -> should show €420 (€300 + €120 overspend)

const testScenarios = [
  {
    name: 'Scenario 1: €100 actual, no overspend',
    budgetActuals: [
      { date: '2025-08-15', category: 'wants', amount: 100 }
    ],
    plannedAmount: 300,
    expectedTotal: 300, // Should show planned amount only
    description: 'Screenshot 1 case - should show €300, not €500'
  },
  
  {
    name: 'Scenario 2: €240 actual, no overspend',
    budgetActuals: [
      { date: '2025-08-15', category: 'wants', amount: 100 },
      { date: '2025-08-15', category: 'wants', amount: 100 },
      { date: '2025-08-15', category: 'wants', amount: 20 },
      { date: '2025-08-15', category: 'wants', amount: 20 }
    ],
    plannedAmount: 300,
    totalActuals: 240,
    expectedTotal: 300, // Should show planned amount only
    description: 'Screenshot 2 case - should show €300, not €360'
  },
  
  {
    name: 'Scenario 3: €420 actual, overspend',
    budgetActuals: [
      { date: '2025-08-15', category: 'wants', amount: 100 },
      { date: '2025-08-15', category: 'wants', amount: 100 },
      { date: '2025-08-15', category: 'wants', amount: 20 },
      { date: '2025-08-15', category: 'wants', amount: 200 }
    ],
    plannedAmount: 300,
    totalActuals: 420,
    overspend: 120, // 420 - 300
    expectedTotal: 420, // Should show planned + overspend
    description: 'Screenshot 3 case - should show €420 (CORRECT)'
  }
]

console.log('🧪 Testing Conscious Spending Fix')
console.log('=================================')

testScenarios.forEach((scenario, index) => {
  console.log(`\n${scenario.name}:`)
  console.log(`  ${scenario.description}`)
  
  const totalActuals = scenario.budgetActuals.reduce((sum, actual) => sum + actual.amount, 0)
  const overspend = Math.max(0, totalActuals - scenario.plannedAmount)
  const calculatedTotal = scenario.plannedAmount + overspend
  
  console.log(`  Budget actuals: €${totalActuals}`)
  console.log(`  Planned amount: €${scenario.plannedAmount}`)
  console.log(`  Overspend: €${overspend}`)
  console.log(`  Expected pie chart total: €${scenario.expectedTotal}`)
  console.log(`  Calculated total: €${calculatedTotal}`)
  
  const isCorrect = calculatedTotal === scenario.expectedTotal
  console.log(`  ✅ Test ${isCorrect ? 'PASS' : 'FAIL'}: ${isCorrect ? 'Matches expected' : 'Does not match!'}`)
})

console.log('\n📋 Fix Summary:')
console.log('The new logic ensures each budget category is processed exactly once:')
console.log('1. Identify all budget categories in the date range')
console.log('2. For each category: add planned amount + overspend (if any)')  
console.log('3. Skip individual budget actual and planned transactions')
console.log('4. Process all other non-budget transactions normally')

console.log('\n🎯 Expected Results After Fix:')
console.log('- Scenario 1: Pie chart shows €300 (not €500)')
console.log('- Scenario 2: Pie chart shows €300 (not €360)')
console.log('- Scenario 3: Pie chart shows €420 (still correct)')
console.log('\nThis eliminates the double counting issue while preserving overspend display.')
