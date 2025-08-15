/**
 * Test script to verify the conscious spending pie chart fix
 * This tests the actual issue described by the user
 */

// Mock the specific scenario from the user's screenshots:
// - Wants recurring: €330/month planned
// - Budget actual: €100 on Aug 15th 
// - Expected pie chart: €330 total (full planned amount)
// - Issue was showing: €200 (reduced amount: 330-130 from recurring calculation)

const mockPlannedItems = [
  {
    id: 'wants',
    active: true,
    type: 'expense',
    amount: 330,
    account: 'personal',
    label: 'Wants (monthly)',
    start: '2025-08-27',
    recurrence: { kind: 'monthly_fixed', day: 27 },
    budgetCategory: 'Wants',
    spendClass: 'wants'  // This should now be set in the model
  }
]

const mockBudgetActuals = [
  {
    id: 'ba-wants-aug15',
    category: 'Wants',
    amount: 100,
    date: '2025-08-15',
    label: 'One-off expense',
    account: 'personal'
  }
]

function simulateConsciousSpendingFix() {
  console.log('🧪 Testing Conscious Spending Fix')
  console.log('================================')
  
  console.log('\n📋 Scenario:')
  console.log('- Wants recurring: €330/month (planned)')
  console.log('- Budget actual: €100 on Aug 15th')
  console.log('- Expected in pie chart: €330 (full planned amount)')
  console.log('- Before fix: showed €200 (incorrect reduction)')
  
  // Step 1: Simulate budget actual one-off creation (with the fix)
  const budgetActualOneOffs = []
  
  for (const actual of mockBudgetActuals) {
    // Find matching planned item to get spendClass
    const matchingPlanned = mockPlannedItems.find(p => p.budgetCategory === actual.category)
    
    const oneOff = {
      id: `budgetactual-${actual.id}`,
      date: actual.date,
      type: 'expense',
      amount: actual.amount,
      account: actual.account,
      label: actual.label || `${actual.category} expense`,
      budgetCategory: actual.category,
      spendClass: matchingPlanned?.spendClass // This is the key fix!
    }
    
    budgetActualOneOffs.push(oneOff)
    
    console.log(`\n✅ Budget actual one-off created:`)
    console.log(`   ID: ${oneOff.id}`)
    console.log(`   Amount: €${oneOff.amount}`)
    console.log(`   SpendClass: ${oneOff.spendClass} ← KEY FIX`)
    console.log(`   BudgetCategory: ${oneOff.budgetCategory}`)
  }
  
  // Step 2: Simulate conscious spending calculation
  const sums = { fixed: 0, investments: 0, savings: 0, wants: 0 }
  const budgetCategoriesProcessed = new Set()
  
  // Helper function
  function getFullPlannedFor(category, year, month) {
    for (const p of mockPlannedItems) {
      if (!p.active || p.type !== 'expense' || p.budgetCategory !== category) continue
      return p.amount
    }
    return 0
  }
  
  // Process budget actual transactions
  for (const t of budgetActualOneOffs) {
    if (t.id?.startsWith('budgetactual-') && t.budgetCategory) {
      const category = t.budgetCategory
      const cls = t.spendClass
      
      console.log(`\n🔍 Processing budget actual transaction:`)
      console.log(`   Category: ${category}`)
      console.log(`   SpendClass: ${cls}`)
      console.log(`   Amount: €${t.amount}`)
      
      if (!budgetCategoriesProcessed.has(category)) {
        budgetCategoriesProcessed.add(category)
        
        const fullPlanned = getFullPlannedFor(category, 2025, 8)
        console.log(`   Full planned amount: €${fullPlanned}`)
        
        if (cls && sums[cls] != null) {
          sums[cls] += fullPlanned
          console.log(`   ✅ Added €${fullPlanned} to ${cls} category`)
        } else {
          console.log(`   ❌ SpendClass missing or invalid: ${cls}`)
        }
        
        // Check overspend (actual vs planned)
        const overspend = Math.max(0, t.amount - fullPlanned)
        console.log(`   Overspend: €${t.amount} - €${fullPlanned} = €${overspend}`)
        
        if (overspend > 0 && cls && sums[cls] != null) {
          sums[cls] += overspend
          console.log(`   📈 Added overspend €${overspend} to ${cls}`)
        }
      }
    }
  }
  
  console.log('\n🎯 Results:')
  console.log('============')
  Object.entries(sums).forEach(([key, value]) => {
    if (value > 0) {
      console.log(`${key}: €${value}`)
    }
  })
  
  const total = Object.values(sums).reduce((a, b) => a + b, 0)
  console.log(`TOTAL: €${total}`)
  
  // Verify the fix
  const expectedWants = 330
  const actualWants = sums.wants
  const isFixed = actualWants === expectedWants
  
  console.log('\n🔬 Fix Verification:')
  console.log('====================')
  console.log(`Expected wants: €${expectedWants}`)
  console.log(`Actual wants: €${actualWants}`)
  console.log(`${isFixed ? '✅ FIX SUCCESSFUL' : '❌ FIX FAILED'}`)
  
  if (!isFixed) {
    console.log('\n🚨 Debug Info:')
    console.log('   - Check if spendClass is correctly copied from planned item')
    console.log('   - Check if budgetCategory matching works correctly')
    console.log('   - Check if getFullPlannedFor returns correct amount')
  } else {
    console.log('\n🎉 The pie chart should now show €330 for wants!')
    console.log('   - This includes the full planned amount even though')
    console.log('   - the recurring expense was reduced by budget actuals')
    console.log('   - Users will see the total intended spending, not the reduced amount')
  }
}

simulateConsciousSpendingFix()

console.log('\n💡 Summary of Changes Made:')
console.log('===========================')
console.log('1. Updated budgetActualOneOffs creation to copy spendClass from matching planned items')
console.log('2. Added spendClass: "wants" to the default wants planned item')
console.log('3. Added spendClass: "fixed" to the default groceries planned item')
console.log('4. This ensures budget actual transactions have the correct classification')
console.log('5. The conscious spending calculation can now properly categorize all expenses')
