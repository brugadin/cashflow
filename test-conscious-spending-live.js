/**
 * Test script to add budget actuals and verify the conscious spending fix works
 */

const API_BASE = 'http://localhost:8787/api'
const USER_ID = 'local-dev-user'

// Helper function to make API calls
async function apiCall(endpoint, method = 'GET', body = null) {
  const url = `${API_BASE}${endpoint}`
  const options = {
    method,
    headers: {
      'Content-Type': 'application/json',
    }
  }
  
  if (body) {
    options.body = JSON.stringify(body)
  }
  
  const response = await fetch(url, options)
  if (!response.ok) {
    throw new Error(`API call failed: ${response.status} ${response.statusText}`)
  }
  
  const result = await response.text()
  return result ? JSON.parse(result) : null
}

async function getCurrentData() {
  console.log('📥 Getting current user data...')
  
  try {
    const data = await apiCall(`/userdata/${USER_ID}`)
    console.log('✅ Current data retrieved')
    
    const planned = data.planned || []
    const budgetActuals = data.budget_actuals || []
    
    console.log(`   - Planned transactions: ${planned.length}`)
    console.log(`   - Budget actuals: ${budgetActuals.length}`)
    
    // Find wants and fixed planned
    const wantsPlanned = planned.filter(p => p.active && p.budgetCategory === 'Wants' && p.type === 'expense')
    const fixedPlanned = planned.filter(p => p.active && p.budgetCategory === 'Fixed' && p.type === 'expense')
    
    console.log('\n💰 Current budget setup:')
    console.log('   Wants planned:')
    wantsPlanned.forEach(p => console.log(`     - ${p.label}: €${p.amount}`))
    console.log('   Fixed planned:')
    fixedPlanned.forEach(p => console.log(`     - ${p.label}: €${p.amount}`))
    
    const totalWantsPlanned = wantsPlanned.reduce((sum, p) => sum + p.amount, 0)
    const totalFixedPlanned = fixedPlanned.reduce((sum, p) => sum + p.amount, 0)
    
    console.log(`\n📊 Totals: Wants €${totalWantsPlanned}, Fixed €${totalFixedPlanned}, Total €${totalWantsPlanned + totalFixedPlanned}`)
    
    return { planned, budgetActuals, totalWantsPlanned, totalFixedPlanned }
  } catch (error) {
    console.error('❌ Failed to get current data:', error.message)
    return null
  }
}

async function addTestBudgetActuals(totalWantsPlanned) {
  console.log('\n📝 Adding test budget actuals...')
  
  // Test scenario: Add budget actual within planned amount
  const testBudgetActuals = [
    {
      id: `test-actual-${Date.now()}`,
      date: '2025-08-15',
      category: 'Wants',
      amount: 100, // €100 within €300 planned
      account: 'personal',
      label: 'Test expense'
    }
  ]
  
  try {
    await apiCall(`/userdata/${USER_ID}`, 'POST', {
      dataType: 'budget_actuals',
      data: testBudgetActuals
    })
    
    console.log('✅ Test budget actuals added')
    testBudgetActuals.forEach(b => {
      console.log(`   - ${b.date}: ${b.category} €${b.amount} - ${b.label}`)
    })
    
    console.log('\n🎯 Expected conscious spending result:')
    console.log(`   - This should show the FULL planned amounts in conscious spending`)
    console.log(`   - NOT reduced by the budget actual`)
    console.log(`   - Budget actual should appear as discrete transaction in timeline`)
    
    return testBudgetActuals
  } catch (error) {
    console.error('❌ Failed to add budget actuals:', error.message)
    return null
  }
}

async function addOverspendScenario(totalWantsPlanned) {
  console.log('\n🚨 Adding overspend scenario...')
  
  // Test scenario: Add budget actuals exceeding planned amount
  const overspendBudgetActuals = [
    {
      id: `overspend-1-${Date.now()}`,
      date: '2025-08-16', 
      category: 'Wants',
      amount: totalWantsPlanned + 50, // €50 over planned amount
      account: 'personal',
      label: 'Overspend test'
    }
  ]
  
  try {
    // Get current actuals first
    const currentData = await apiCall(`/userdata/${USER_ID}`)
    const existingActuals = currentData.budget_actuals || []
    const newActuals = [...existingActuals, ...overspendBudgetActuals]
    
    await apiCall(`/userdata/${USER_ID}`, 'POST', {
      dataType: 'budget_actuals', 
      data: newActuals
    })
    
    console.log('✅ Overspend budget actuals added')
    overspendBudgetActuals.forEach(b => {
      console.log(`   - ${b.date}: ${b.category} €${b.amount} - ${b.label}`)
    })
    
    const totalActuals = newActuals.reduce((sum, a) => sum + a.amount, 0)
    const overspend = Math.max(0, totalActuals - totalWantsPlanned)
    
    console.log('\n🎯 Expected conscious spending result:')
    console.log(`   - Wants should show: €${totalWantsPlanned} planned + €${overspend} overspend = €${totalWantsPlanned + overspend}`)
    console.log(`   - Total should be higher than planned amount`)
    
    return newActuals
  } catch (error) {
    console.error('❌ Failed to add overspend actuals:', error.message)
    return null
  }
}

async function clearBudgetActuals() {
  console.log('\n🧹 Clearing budget actuals...')
  
  try {
    await apiCall(`/userdata/${USER_ID}`, 'POST', {
      dataType: 'budget_actuals',
      data: []
    })
    
    console.log('✅ Budget actuals cleared')
    console.log('\n🎯 Expected conscious spending result:')
    console.log('   - Should show original planned amounts without any budget reductions')
  } catch (error) {
    console.error('❌ Failed to clear budget actuals:', error.message)
  }
}

async function runTest() {
  console.log('🧪 Testing Conscious Spending with Real Data\n')
  
  const currentData = await getCurrentData()
  if (!currentData) {
    console.log('❌ Could not get current data, exiting')
    return
  }
  
  const { totalWantsPlanned, totalFixedPlanned } = currentData
  
  if (totalWantsPlanned === 0) {
    console.log('⚠️  No wants planned found. You need to add planned expenses with budgetCategory="Wants" first.')
    return
  }
  
  console.log(`\n📋 Test plan:`)
  console.log(`1. Clear any existing budget actuals`)
  console.log(`2. Test within-budget scenario (€100 actual vs €${totalWantsPlanned} planned)`)
  console.log(`3. Test overspend scenario (€${totalWantsPlanned + 50} actual vs €${totalWantsPlanned} planned)`)
  console.log(`4. Clear actuals to return to baseline`)
  
  console.log(`\n🎯 Key test: Conscious spending should ALWAYS show €${totalWantsPlanned + totalFixedPlanned} for within-budget scenarios`)
  console.log(`   - NOT reduced amounts like €${totalWantsPlanned - 100 + totalFixedPlanned}`)
  
  // Step 1: Clear existing actuals
  await clearBudgetActuals()
  console.log('\n⏱️  Wait 2 seconds, then check the UI - it should show full planned amounts...')
  await new Promise(resolve => setTimeout(resolve, 2000))
  
  // Step 2: Within-budget test
  console.log('\n' + '='.repeat(60))
  const testActuals = await addTestBudgetActuals(totalWantsPlanned)
  if (testActuals) {
    console.log('\n⏱️  Wait 2 seconds, then check the UI...')
    console.log(`🔍 Look for: Total should still be €${totalWantsPlanned + totalFixedPlanned} (NOT reduced)`)
    console.log(`🔍 Look for: Discrete transaction on 2025-08-15 for €100`)
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
  
  // Step 3: Overspend test
  console.log('\n' + '='.repeat(60))
  const overspendActuals = await addOverspendScenario(totalWantsPlanned)
  if (overspendActuals) {
    const totalActuals = overspendActuals.reduce((sum, a) => sum + a.amount, 0)
    const overspend = Math.max(0, totalActuals - totalWantsPlanned)
    console.log('\n⏱️  Wait 2 seconds, then check the UI...')
    console.log(`🔍 Look for: Total should be €${totalWantsPlanned + totalFixedPlanned + overspend} (planned + overspend)`)
    console.log(`🔍 Look for: Discrete transactions on timeline`)
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
  
  // Step 4: Clean up
  console.log('\n' + '='.repeat(60))
  await clearBudgetActuals()
  console.log('\n⏱️  Final check: UI should return to baseline planned amounts')
  
  console.log('\n✅ Test complete!')
  console.log('\n📝 Manual verification steps:')
  console.log('1. Check that Conscious Spending totals match expectations above')
  console.log('2. Verify discrete transactions appear in projection timeline') 
  console.log('3. Confirm that planned amounts are not incorrectly reduced')
}

runTest().catch(error => {
  console.error('❌ Test failed:', error)
})
