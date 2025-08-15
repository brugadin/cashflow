/**
 * Debug script to test conscious spending calculation with budget actuals
 * This will help us understand what's happening step by step
 */

import { readFileSync, writeFileSync } from 'fs'

// Mock data structures based on the application
const mockAccounts = {
  personal: 1000,
  shared: 500,
  invest: 2000
}

const mockPlanned = [
  {
    id: 'wants-recurring',
    active: true,
    type: 'expense',
    amount: 300, // €300/month for wants
    start: '2025-08-01',
    recurrence: { kind: 'monthly_fixed' },
    budgetCategory: 'Wants',
    spendClass: 'wants',
    account: 'personal',
    label: 'Monthly wants budget'
  },
  {
    id: 'fixed-recurring',
    active: true,
    type: 'expense', 
    amount: 600, // €600/month for fixed expenses
    start: '2025-08-01',
    recurrence: { kind: 'monthly_fixed' },
    budgetCategory: 'Fixed',
    spendClass: 'fixed',
    account: 'personal',
    label: 'Monthly fixed expenses'
  }
]

// Test scenarios
const scenarios = [
  {
    name: 'No budget actuals',
    budgetActuals: [],
    expectedConscious: { wants: 300, fixed: 600, total: 900 }
  },
  {
    name: 'Budget actual within planned amount',
    budgetActuals: [
      {
        id: 'actual-1',
        date: '2025-08-15',
        category: 'Wants',
        amount: 100,
        account: 'personal',
        label: 'Coffee expenses'
      }
    ],
    expectedConscious: { wants: 300, fixed: 600, total: 900 }
  },
  {
    name: 'Budget actual exceeding planned amount (overspend)',
    budgetActuals: [
      {
        id: 'actual-1',
        date: '2025-08-15',
        category: 'Wants',
        amount: 100,
        account: 'personal',
        label: 'Coffee'
      },
      {
        id: 'actual-2', 
        date: '2025-08-20',
        category: 'Wants',
        amount: 300,
        account: 'personal',
        label: 'Shopping'
      }
    ],
    expectedConscious: { wants: 400, fixed: 600, total: 1000 } // 300 planned + 100 overspend
  }
]

// Simulate the expandPlanned function logic
function simulateExpandPlanned(planned, budgetActuals, start = '2025-08-01', end = '2025-08-31') {
  const transactions = []
  
  // Helper to get budget actuals for a category in a month
  function getBudgetActualsForMonth(date, category) {
    const year = new Date(date).getFullYear()
    const month = new Date(date).getMonth() + 1
    const monthKey = `${year}-${month.toString().padStart(2, '0')}`
    
    return budgetActuals.filter(actual => 
      actual.category === category && 
      actual.date.startsWith(monthKey)
    )
  }
  
  // Calculate remaining budget amount
  function getRemainingBudgetAmount(date, originalAmount, budgetCategory) {
    if (!budgetCategory) return originalAmount
    
    const actuals = getBudgetActualsForMonth(date, budgetCategory)
    const totalActuals = actuals.reduce((sum, actual) => sum + actual.amount, 0)
    
    return Math.max(0, originalAmount - totalActuals)
  }
  
  for (const p of planned) {
    if (!p.active) continue
    
    // For monthly recurring, add one transaction for the month
    if (p.recurrence?.kind === 'monthly_fixed') {
      const date = '2025-08-01' // First day of month
      const remainingAmount = getRemainingBudgetAmount(date, p.amount, p.budgetCategory)
      
      if (remainingAmount > 0.01) {
        transactions.push({
          id: `${p.id}-${date}`,
          date: date,
          type: p.type,
          amount: remainingAmount,
          account: p.account,
          label: p.label,
          spendClass: p.spendClass,
          budgetCategory: p.budgetCategory
        })
      }
    }
  }
  
  return transactions
}

// Simulate budget actual one-offs
function simulateBudgetActualOneOffs(budgetActuals, planned) {
  const result = []
  
  for (const actual of budgetActuals) {
    const matchingPlanned = planned.find(p => p.budgetCategory === actual.category && p.account)
    const account = actual.account || matchingPlanned?.account || 'personal'
    
    const oneOff = {
      id: `budgetactual-${actual.id}`,
      date: actual.date,
      type: 'expense',
      amount: actual.amount,
      account: account,
      label: actual.label || `${actual.category} expense`,
      budgetCategory: actual.category
    }
    result.push(oneOff)
  }
  
  return result
}

// Simulate conscious spending calculation (current implementation)
function simulateConsciousSpending(allTransactions, budgetActuals, planned, start = '2025-08-01', end = '2025-08-31') {
  const sums = { fixed: 0, investments: 0, savings: 0, wants: 0 }
  
  // Helper to get full planned amount for a category
  function getFullPlannedFor(cat, year, month) {
    let total = 0
    for (const p of planned) {
      if (!p.active || p.type !== 'expense' || p.budgetCategory !== cat) continue
      total += p.amount
    }
    return total
  }
  
  // Track processed categories
  const budgetCategoriesProcessed = new Set()
  
  // Collect budget actuals by month/category
  const monthlyBudgetActuals = {}
  for (const a of budgetActuals) {
    const aDate = new Date(a.date)
    if (aDate < new Date(start) || aDate > new Date(end)) continue
    
    const ym = a.date.slice(0, 7)
    monthlyBudgetActuals[ym] = monthlyBudgetActuals[ym] || {}
    monthlyBudgetActuals[ym][a.category] = (monthlyBudgetActuals[ym][a.category] || 0) + a.amount
  }
  
  // Process transactions
  for (const t of allTransactions) {
    if (t.date < start || t.date > end) continue
    const cls = t.spendClass
    
    // Handle budget actual transactions
    if (t.id?.startsWith('budgetactual-') && t.budgetCategory) {
      const category = t.budgetCategory
      
      if (!budgetCategoriesProcessed.has(category)) {
        budgetCategoriesProcessed.add(category)
        
        const tDate = new Date(t.date)
        const fullPlanned = getFullPlannedFor(category, tDate.getFullYear(), tDate.getMonth() + 1)
        
        if (cls && sums[cls] != null) {
          sums[cls] += fullPlanned
        }
        
        // Check for overspend
        const ym = `${tDate.getFullYear()}-${(tDate.getMonth() + 1).toString().padStart(2, '0')}`
        const actualAmount = monthlyBudgetActuals[ym]?.[category] || 0
        const overspend = Math.max(0, actualAmount - fullPlanned)
        
        if (overspend > 0 && cls && sums[cls] != null) {
          sums[cls] += overspend
        }
      }
      continue
    }
    
    // Handle reduced planned transactions
    if (t.id?.includes('-2025-') && t.budgetCategory) {
      const category = t.budgetCategory
      
      if (!budgetCategoriesProcessed.has(category)) {
        budgetCategoriesProcessed.add(category)
        
        const tDate = new Date(t.date)
        const fullPlanned = getFullPlannedFor(category, tDate.getFullYear(), tDate.getMonth() + 1)
        
        if (cls && sums[cls] != null) {
          sums[cls] += fullPlanned
        }
        
        // Check for overspend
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
    if (t.type === 'expense') {
      if (cls && sums[cls] != null) sums[cls] += t.amount
    }
  }
  
  return sums
}

function runTest() {
  console.log('🧪 Testing Conscious Spending Calculation\n')
  
  for (const scenario of scenarios) {
    console.log(`\n📋 Testing: ${scenario.name}`)
    console.log(`Budget actuals: ${JSON.stringify(scenario.budgetActuals, null, 2)}`)
    
    // Step 1: Generate planned transactions (with budget reductions)
    const plannedTransactions = simulateExpandPlanned(mockPlanned, scenario.budgetActuals)
    console.log(`\n1️⃣ Planned transactions after budget reduction:`)
    plannedTransactions.forEach(t => {
      console.log(`   ${t.date}: ${t.label} = €${t.amount} (${t.spendClass})`)
    })
    
    // Step 2: Generate budget actual one-offs
    const budgetActualTransactions = simulateBudgetActualOneOffs(scenario.budgetActuals, mockPlanned)
    console.log(`\n2️⃣ Budget actual one-offs:`)
    budgetActualTransactions.forEach(t => {
      console.log(`   ${t.date}: ${t.label} = €${t.amount} (${t.budgetCategory})`)
    })
    
    // Step 3: Combine all transactions
    const allTransactions = [...plannedTransactions, ...budgetActualTransactions]
    
    // Step 4: Calculate conscious spending
    const consciousSpending = simulateConsciousSpending(allTransactions, scenario.budgetActuals, mockPlanned)
    console.log(`\n3️⃣ Conscious spending calculation:`)
    Object.entries(consciousSpending).forEach(([key, value]) => {
      if (value > 0) {
        console.log(`   ${key}: €${value}`)
      }
    })
    
    const total = Object.values(consciousSpending).reduce((a, b) => a + b, 0)
    console.log(`   TOTAL: €${total}`)
    
    // Step 5: Compare with expected
    console.log(`\n✅ Expected: wants=€${scenario.expectedConscious.wants}, fixed=€${scenario.expectedConscious.fixed}, total=€${scenario.expectedConscious.total}`)
    console.log(`🎯 Actual:   wants=€${consciousSpending.wants}, fixed=€${consciousSpending.fixed}, total=€${total}`)
    
    const passed = total === scenario.expectedConscious.total && 
                  consciousSpending.wants === scenario.expectedConscious.wants &&
                  consciousSpending.fixed === scenario.expectedConscious.fixed
    
    console.log(`${passed ? '✅ PASS' : '❌ FAIL'}`)
    
    if (!passed) {
      console.log(`\n🔍 Debug info:`)
      console.log(`   - All transactions: ${allTransactions.length}`)
      console.log(`   - Planned transactions: ${plannedTransactions.length}`)
      console.log(`   - Budget actual transactions: ${budgetActualTransactions.length}`)
    }
    
    console.log('\n' + '='.repeat(80))
  }
}

// Also check what's in the actual database
async function checkDatabase() {
  console.log('\n🗄️  Checking actual database...')
  
  try {
    // Try to read the local database files if they exist
    const dbPath = '.azure'
    // This would need to be adapted based on how the local database works
    console.log('Note: Database check would require API integration')
  } catch (error) {
    console.log('Could not access database directly')
  }
}

// Run the tests
runTest()
checkDatabase()
