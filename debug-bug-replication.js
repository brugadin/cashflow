/**
 * Focused test script to replicate and fix the conscious spending bug
 * Based on the screenshot showing €800 total when it should be €900
 */

// Let's create a test case that matches what's shown in the screenshot
const testPlanned = [
  {
    id: 'monthly-wants',
    active: true,
    type: 'expense',
    amount: 300, // €300 planned for wants
    account: 'personal',
    label: 'Monthly wants',
    start: '2025-08-01',
    recurrence: { kind: 'monthly_fixed' },
    budgetCategory: 'Wants',
    spendClass: 'wants'
  },
  {
    id: 'monthly-fixed', 
    active: true,
    type: 'expense',
    amount: 600, // €600 planned for fixed
    account: 'personal',
    label: 'Monthly fixed expenses',
    start: '2025-08-01',
    recurrence: { kind: 'monthly_fixed' },
    budgetCategory: 'Fixed',
    spendClass: 'fixed'
  }
]

// Test with budget actual that's within planned amount
const testBudgetActuals = [
  {
    id: 'actual-1',
    date: '2025-08-15',
    category: 'Wants',
    amount: 100, // €100 spent on wants (within €300 planned)
    account: 'personal',
    label: 'Expense'
  }
]

// Simulate the current buggy implementation
function simulateBuggyConsciousSpending(allTransactions, budgetActuals, planned) {
  const sums = { fixed: 0, investments: 0, savings: 0, wants: 0 }
  
  // Helper to get full planned amount for a category  
  function getFullPlannedFor(cat) {
    let total = 0
    for (const p of planned) {
      if (!p.active || p.type !== 'expense' || p.budgetCategory !== cat) continue
      total += p.amount
    }
    return total
  }
  
  const budgetCategoriesProcessed = new Set()
  
  // Group budget actuals by category
  const monthlyBudgetActuals = {}
  for (const a of budgetActuals) {
    const ym = a.date.slice(0, 7) // "2025-08"
    monthlyBudgetActuals[ym] = monthlyBudgetActuals[ym] || {}
    monthlyBudgetActuals[ym][a.category] = (monthlyBudgetActuals[ym][a.category] || 0) + a.amount
  }
  
  for (const t of allTransactions) {
    const cls = t.spendClass
    
    // Handle budget actual transactions
    if (t.id?.startsWith('budgetactual-') && t.budgetCategory) {
      const category = t.budgetCategory
      
      if (!budgetCategoriesProcessed.has(category)) {
        budgetCategoriesProcessed.add(category)
        
        const fullPlanned = getFullPlannedFor(category)
        
        if (cls && sums[cls] != null) {
          sums[cls] += fullPlanned
        }
        
        // Check for overspend
        const tDate = new Date(t.date)
        const ym = `${tDate.getFullYear()}-${(tDate.getMonth() + 1).toString().padStart(2, '0')}`
        const actualAmount = monthlyBudgetActuals[ym]?.[category] || 0
        const overspend = Math.max(0, actualAmount - fullPlanned)
        
        if (overspend > 0 && cls && sums[cls] != null) {
          sums[cls] += overspend
        }
      }
      continue
    }
    
    // Handle reduced planned transactions - THIS IS THE BUG!
    // When we have budget actuals, planned transactions are reduced
    // but we should still count the FULL planned amount in conscious spending
    if (t.id?.includes('-2025-') && t.budgetCategory) {
      const category = t.budgetCategory
      
      if (!budgetCategoriesProcessed.has(category)) {
        budgetCategoriesProcessed.add(category)
        
        // BUG: We're only adding the REDUCED planned amount instead of FULL
        if (cls && sums[cls] != null) {
          sums[cls] += t.amount // This is the reduced amount!
        }
      }
      continue
    }
    
    // Handle other transactions normally
    if (t.type === 'expense' && cls && sums[cls] != null) {
      sums[cls] += t.amount
    }
  }
  
  return sums
}

// Simulate the FIXED implementation
function simulateFixedConsciousSpending(allTransactions, budgetActuals, planned) {
  const sums = { fixed: 0, investments: 0, savings: 0, wants: 0 }
  
  // Helper to get full planned amount for a category  
  function getFullPlannedFor(cat) {
    let total = 0
    for (const p of planned) {
      if (!p.active || p.type !== 'expense' || p.budgetCategory !== cat) continue
      total += p.amount
    }
    return total
  }
  
  const budgetCategoriesProcessed = new Set()
  
  // Group budget actuals by category
  const monthlyBudgetActuals = {}
  for (const a of budgetActuals) {
    const ym = a.date.slice(0, 7) // "2025-08"
    monthlyBudgetActuals[ym] = monthlyBudgetActuals[ym] || {}
    monthlyBudgetActuals[ym][a.category] = (monthlyBudgetActuals[ym][a.category] || 0) + a.amount
  }
  
  for (const t of allTransactions) {
    const cls = t.spendClass
    
    // Handle budget actual transactions
    if (t.id?.startsWith('budgetactual-') && t.budgetCategory) {
      const category = t.budgetCategory
      
      if (!budgetCategoriesProcessed.has(category)) {
        budgetCategoriesProcessed.add(category)
        
        const fullPlanned = getFullPlannedFor(category)
        
        if (cls && sums[cls] != null) {
          sums[cls] += fullPlanned // Always add full planned amount
        }
        
        // Check for overspend
        const tDate = new Date(t.date)
        const ym = `${tDate.getFullYear()}-${(tDate.getMonth() + 1).toString().padStart(2, '0')}`
        const actualAmount = monthlyBudgetActuals[ym]?.[category] || 0
        const overspend = Math.max(0, actualAmount - fullPlanned)
        
        if (overspend > 0 && cls && sums[cls] != null) {
          sums[cls] += overspend
        }
      }
      continue
    }
    
    // Handle reduced planned transactions - FIXED!  
    if (t.id?.includes('-2025-') && t.budgetCategory) {
      const category = t.budgetCategory
      
      if (!budgetCategoriesProcessed.has(category)) {
        budgetCategoriesProcessed.add(category)
        
        // FIX: Always add the FULL planned amount, not the reduced amount
        const fullPlanned = getFullPlannedFor(category)
        if (cls && sums[cls] != null) {
          sums[cls] += fullPlanned // Use full planned amount!
        }
        
        // Check for overspend
        const tDate = new Date(t.date)
        const ym = `${tDate.getFullYear()}-${(tDate.getMonth() + 1).toString().padStart(2, '0')}`
        const actualAmount = monthlyBudgetActuals[ym]?.[category] || 0
        const overspend = Math.max(0, actualAmount - fullPlanned)
        
        if (overspend > 0 && cls && sums[cls] != null) {
          sums[cls] += overspend
        }
      }
      continue
    }
    
    // Handle other transactions normally
    if (t.type === 'expense' && cls && sums[cls] != null) {
      sums[cls] += t.amount
    }
  }
  
  return sums
}

// Create test transactions
function createTestTransactions() {
  // Simulate expandPlanned (with budget reductions)
  const plannedTransactions = []
  
  for (const p of testPlanned) {
    // Calculate remaining after budget actuals
    let remainingAmount = p.amount
    if (p.budgetCategory === 'Wants') {
      const wantsActuals = testBudgetActuals.filter(b => b.category === 'Wants')
      const totalActuals = wantsActuals.reduce((sum, a) => sum + a.amount, 0)
      remainingAmount = Math.max(0, p.amount - totalActuals)
    }
    
    if (remainingAmount > 0.01) {
      plannedTransactions.push({
        id: `${p.id}-2025-08-01`,
        date: '2025-08-01',
        type: p.type,
        amount: remainingAmount,
        account: p.account,
        label: p.label,
        spendClass: p.spendClass,
        budgetCategory: p.budgetCategory
      })
    }
  }
  
  // Simulate budget actual one-offs
  const budgetActualTransactions = []
  for (const actual of testBudgetActuals) {
    budgetActualTransactions.push({
      id: `budgetactual-${actual.id}`,
      date: actual.date,
      type: 'expense',
      amount: actual.amount,
      account: actual.account,
      label: actual.label,
      budgetCategory: actual.category,
      spendClass: 'wants' // Based on category mapping
    })
  }
  
  return [...plannedTransactions, ...budgetActualTransactions]
}

function runFocusedTest() {
  console.log('🔍 Focused Test: Conscious Spending Bug\n')
  
  const allTransactions = createTestTransactions()
  
  console.log('📋 Test setup:')
  console.log(`- Wants planned: €${testPlanned[0].amount}`)
  console.log(`- Fixed planned: €${testPlanned[1].amount}`)
  console.log(`- Wants actual: €${testBudgetActuals[0].amount}`)
  console.log(`- Expected total: €900 (€300 wants + €600 fixed)`)
  
  console.log('\n🔍 All transactions:')
  allTransactions.forEach(t => {
    console.log(`  ${t.date}: ${t.label} = €${t.amount} (${t.spendClass || 'unknown'}) [${t.id}]`)
  })
  
  console.log('\n❌ Buggy implementation result:')
  const buggyResult = simulateBuggyConsciousSpending(allTransactions, testBudgetActuals, testPlanned)
  const buggyTotal = Object.values(buggyResult).reduce((a, b) => a + b, 0)
  console.log(`  Wants: €${buggyResult.wants}, Fixed: €${buggyResult.fixed}, Total: €${buggyTotal}`)
  
  console.log('\n✅ Fixed implementation result:')
  const fixedResult = simulateFixedConsciousSpending(allTransactions, testBudgetActuals, testPlanned)
  const fixedTotal = Object.values(fixedResult).reduce((a, b) => a + b, 0)
  console.log(`  Wants: €${fixedResult.wants}, Fixed: €${fixedResult.fixed}, Total: €${fixedTotal}`)
  
  console.log('\n🎯 Analysis:')
  if (buggyTotal === 800) {
    console.log(`✅ Successfully replicated the bug! Buggy total is €800 (matches screenshot)`)
  } else {
    console.log(`❌ Bug replication failed. Expected €800, got €${buggyTotal}`)
  }
  
  if (fixedTotal === 900) {
    console.log(`✅ Fix works! Fixed total is €900 (correct)`)
  } else {
    console.log(`❌ Fix failed. Expected €900, got €${fixedTotal}`)
  }
  
  console.log('\n🔧 The issue is:')
  console.log('- When budget actuals exist, planned transactions are reduced (correct for simulation)')
  console.log('- But conscious spending should show the FULL planned amount, not the reduced amount')
  console.log('- The reduced planned transaction shows €200 (€300 - €100 actual)')
  console.log('- This makes conscious spending show €800 instead of €900')
}

runFocusedTest()
