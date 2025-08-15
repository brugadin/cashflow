// Debug script to simulate the exact conscious spending calculation
// This will help us understand why €100 actual is showing €500 total

console.log('🔍 Simulating Conscious Spending Calculation')
console.log('=============================================')

// From the screenshot, we know:
// - Budget actual: €100 for wants on 08-15
// - Budget display shows: €100.00 / €300.00 
// - Pie chart shows: €500 total (WRONG)

const mockScenario = {
  budgetActuals: [
    { date: '2025-08-15', category: 'Wants', amount: 100 } // Note: capital W
  ],
  
  // From screenshot showing €100/€300, the planned amount should be €300
  // But default model.ts shows €330 - there might be user modifications
  planned: [
    { 
      id: 'wants', 
      active: true, 
      type: 'expense', 
      amount: 300, // Using €300 based on screenshot
      budgetCategory: 'Wants', 
      spendClass: 'wants' 
    }
  ],
  
  // Mock transactions that would be generated
  transactions: [
    // Budget actual transaction (created from budgetActuals)
    {
      id: 'budgetactual-wants-2025-08-15-0',
      type: 'expense',
      amount: 100,
      date: '2025-08-15',
      budgetCategory: 'Wants',
      spendClass: 'wants'
    },
    // Planned transaction (reduced by budget integration)
    {
      id: 'wants-2025-08',  
      type: 'expense',
      amount: 200, // Reduced from €300 to €200 (€300 - €100 actual)
      date: '2025-08-27',
      budgetCategory: 'Wants',
      spendClass: 'wants'
    }
  ]
}

console.log('📊 Mock Scenario:')
console.log('Budget Actuals:', mockScenario.budgetActuals)
console.log('Planned Items:', mockScenario.planned)
console.log('Generated Transactions:', mockScenario.transactions)

// Simulate the new conscious spending logic
function simulateConscousSpending() {
  const sums = { fixed: 0, investments: 0, savings: 0, wants: 0 }
  const budgetCategoriesProcessed = new Set()
  
  // Collect budget actuals
  const monthlyBudgetActuals = {}
  for (const a of mockScenario.budgetActuals) {
    const ym = a.date.slice(0, 7) // '2025-08'
    monthlyBudgetActuals[ym] = monthlyBudgetActuals[ym] || {}
    monthlyBudgetActuals[ym][a.category] = (monthlyBudgetActuals[ym][a.category] || 0) + a.amount
  }
  
  // Identify budget categories
  const budgetCategoriesInRange = new Set()
  for (const t of mockScenario.transactions) {
    if (t.budgetCategory) {
      budgetCategoriesInRange.add(t.budgetCategory)
    }
  }
  
  console.log('\n🔍 Processing Logic:')
  console.log('Budget categories found:', Array.from(budgetCategoriesInRange))
  console.log('Monthly budget actuals:', monthlyBudgetActuals)
  
  // Process each budget category once
  for (const category of budgetCategoriesInRange) {
    console.log(`\n📂 Processing category: ${category}`)
    
    // Find sample transaction for spendClass
    const sampleTransaction = mockScenario.transactions.find(t => t.budgetCategory === category)
    const cls = sampleTransaction.spendClass
    
    // Calculate full planned amount (from planned items, not transactions)
    let fullPlanned = 0
    for (const p of mockScenario.planned) {
      if (p.active && p.type === 'expense' && p.budgetCategory === category) {
        fullPlanned += p.amount
      }
    }
    
    // Get actual amount and calculate overspend
    const actualAmount = monthlyBudgetActuals['2025-08']?.[category] || 0
    const overspend = Math.max(0, actualAmount - fullPlanned)
    
    console.log(`  - Spend class: ${cls}`)
    console.log(`  - Full planned: €${fullPlanned}`)
    console.log(`  - Actual amount: €${actualAmount}`)
    console.log(`  - Overspend: €${overspend}`)
    console.log(`  - Will add to ${cls}: €${fullPlanned + overspend}`)
    
    // Add to sums
    sums[cls] += fullPlanned + overspend
    budgetCategoriesProcessed.add(category)
  }
  
  // Process other transactions (should skip all budget ones)
  console.log('\n🔄 Processing other transactions:')
  for (const t of mockScenario.transactions) {
    if (t.budgetCategory) {
      console.log(`  ⏭️ Skipping budget transaction: ${t.id} (€${t.amount})`)
      continue
    }
    console.log(`  ➕ Would process non-budget transaction: ${t.id}`)
  }
  
  console.log('\n📊 Final Results:')
  console.log('Sums:', sums)
  console.log('Total:', Object.values(sums).reduce((a, b) => a + b, 0))
  
  const expectedTotal = 300 // Should show €300 for normal spending
  const actualTotal = Object.values(sums).reduce((a, b) => a + b, 0)
  
  console.log(`\nExpected: €${expectedTotal}`)
  console.log(`Calculated: €${actualTotal}`)
  console.log(`Result: ${actualTotal === expectedTotal ? '✅ CORRECT' : '❌ INCORRECT'}`)
  
  if (actualTotal !== expectedTotal) {
    console.log(`\n🐛 Problem: Showing €${actualTotal} instead of €${expectedTotal}`)
    console.log('Difference:', actualTotal - expectedTotal)
  }
}

simulateConscousSpending()
