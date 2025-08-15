// Debug script to understand the double counting issue

// Mock data from screenshots
const mockData = {
  // Screenshot 1: €100 budget actual for wants, pie chart shows €500 total
  scenario1: {
    budgetActuals: [
      { date: '2025-08-15', category: 'wants', amount: 100 }
    ],
    plannedWants: 300, // From budget display showing €100/€300
    expectedPieChart: 300, // Should show planned amount
    actualPieChart: 500 // Wrong! Shows inflated amount
  },
  
  // Screenshot 2: Multiple budget actuals totaling €240, pie chart shows €360
  scenario2: {
    budgetActuals: [
      { date: '2025-08-15', category: 'wants', amount: 100 },
      { date: '2025-08-15', category: 'wants', amount: 100 },
      { date: '2025-08-15', category: 'wants', amount: 20 },
      { date: '2025-08-15', category: 'wants', amount: 20 }
    ],
    plannedWants: 300, // From budget display showing €240/€300
    totalActuals: 240,
    expectedPieChart: 300, // Should show planned amount (no overspend)
    actualPieChart: 360 // Wrong! Shows inflated amount
  },
  
  // Screenshot 3: Overspend scenario - this works correctly
  scenario3: {
    budgetActuals: [
      { date: '2025-08-15', category: 'wants', amount: 100 },
      { date: '2025-08-15', category: 'wants', amount: 100 },
      { date: '2025-08-15', category: 'wants', amount: 20 },
      { date: '2025-08-15', category: 'wants', amount: 200 } // Total = 420
    ],
    plannedWants: 300,
    totalActuals: 420,
    overspend: 120, // 420 - 300 = 120
    expectedPieChart: 420, // 300 planned + 120 overspend
    actualPieChart: 420 // Correct! 
  }
}

console.log('🔍 Analysis of Double Counting Issue:')
console.log('=====================================')

console.log('\n📊 Expected vs Actual Behavior:')
console.log('Scenario 1 (€100 actual):')
console.log(`  Expected: €${mockData.scenario1.expectedPieChart} (planned amount)`)
console.log(`  Actual:   €${mockData.scenario1.actualPieChart} (WRONG - inflated)`)
console.log(`  Problem:  +€${mockData.scenario1.actualPieChart - mockData.scenario1.expectedPieChart} extra`)

console.log('\nScenario 2 (€240 actual):')
console.log(`  Expected: €${mockData.scenario2.expectedPieChart} (planned amount)`) 
console.log(`  Actual:   €${mockData.scenario2.actualPieChart} (WRONG - inflated)`)
console.log(`  Problem:  +€${mockData.scenario2.actualPieChart - mockData.scenario2.expectedPieChart} extra`)

console.log('\nScenario 3 (€420 actual - overspend):')
console.log(`  Expected: €${mockData.scenario3.expectedPieChart} (planned + overspend)`)
console.log(`  Actual:   €${mockData.scenario3.actualPieChart} (CORRECT!)`)

console.log('\n🐛 Root Cause Analysis:')
console.log('The issue appears to be that the conscious spending logic is:')
console.log('1. Adding the full planned amount (€300)')
console.log('2. ALSO adding some portion of the budget actuals')
console.log('3. This creates inflated totals when there is no overspend')

console.log('\n💡 Solution Required:')
console.log('The logic should be:')
console.log('- If no overspend: Show ONLY the planned amount (€300)')
console.log('- If overspend: Show planned amount + overspend (€420 = €300 + €120)')
console.log('- Never double-count by adding both planned AND actual amounts')

console.log('\n🎯 Pattern Analysis:')
console.log('Scenario 1: €500 - €300 = €200 extra (2x the budget actual amount?)')
console.log('Scenario 2: €360 - €300 = €60 extra (seems related to the actuals)')
console.log('This suggests the logic is adding actuals on top of planned amounts incorrectly')
