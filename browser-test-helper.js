/**
 * Simple script to add budget actuals for testing via console
 */

// Run this in browser console after opening localhost:5173
const testBudgetActuals = [
  {
    id: 'test-budget-1',
    date: '2025-08-15',
    category: 'Wants',
    amount: 100,
    account: 'personal', 
    label: 'Test budget actual'
  }
]

// Add to localStorage for testing
function addTestBudgets() {
  console.log('📝 Adding test budget actuals...')
  
  // Get current data
  const currentData = JSON.parse(localStorage.getItem('cashflow-userdata') || '{}')
  
  // Add budget actuals
  currentData.budget_actuals = testBudgetActuals
  
  // Save back
  localStorage.setItem('cashflow-userdata', JSON.stringify(currentData))
  
  console.log('✅ Test budget actuals added. Refresh the page to see the effect.')
  console.log('🎯 Expected: Conscious spending should still show full planned amounts')
  console.log('🎯 Also check: Discrete transaction should appear on Aug 15')
  
  // Reload page
  window.location.reload()
}

// Clear budget actuals  
function clearTestBudgets() {
  console.log('🧹 Clearing test budget actuals...')
  
  const currentData = JSON.parse(localStorage.getItem('cashflow-userdata') || '{}')
  currentData.budget_actuals = []
  localStorage.setItem('cashflow-userdata', JSON.stringify(currentData))
  
  console.log('✅ Budget actuals cleared. Refresh to see effect.')
  window.location.reload()
}

// Instructions
console.log('🧪 Budget Testing Functions Available:')
console.log('- addTestBudgets(): Add €100 test budget actual for Wants category')
console.log('- clearTestBudgets(): Clear all budget actuals')
console.log('- testBudgetActuals: The test data that will be added')

// Export functions to global scope
window.addTestBudgets = addTestBudgets
window.clearTestBudgets = clearTestBudgets
window.testBudgetActuals = testBudgetActuals
