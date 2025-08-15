// Debug script to check if the browser cache is causing issues
// or if there's something wrong with the fix

console.log('🔍 Debug: Checking current state')

// Let's verify the fix is actually in place by checking if the old logic patterns exist
const fs = require('fs').promises

async function checkFixStatus() {
  try {
    const plannerContent = await fs.readFile('src/planner/Planner.tsx', 'utf8')
    
    console.log('\n🔍 Checking if fix is properly applied...')
    
    // Check for the old problematic patterns
    const hasOldBudgetActualLogic = plannerContent.includes('if (t.id?.startsWith(\'budgetactual-\') && (t as any).budgetCategory)')
    const hasOldPlannedLogic = plannerContent.includes('if ((t as any).budgetCategory && !t.id?.startsWith(\'budgetactual-\'))')
    
    // Check for the new fix patterns
    const hasNewCategoryCollection = plannerContent.includes('budgetCategoriesInRange = new Set<string>()')
    const hasNewCategoryProcessing = plannerContent.includes('for (const category of budgetCategoriesInRange)')
    const hasSkipBudgetTransactions = plannerContent.includes('if ((t as any).budgetCategory) {')
    
    console.log('Old logic patterns:')
    console.log(`  - Old budget actual logic: ${hasOldBudgetActualLogic ? '❌ STILL PRESENT' : '✅ REMOVED'}`)
    console.log(`  - Old planned logic: ${hasOldPlannedLogic ? '❌ STILL PRESENT' : '✅ REMOVED'}`)
    
    console.log('\nNew fix patterns:')
    console.log(`  - Budget category collection: ${hasNewCategoryCollection ? '✅ PRESENT' : '❌ MISSING'}`)
    console.log(`  - Category processing loop: ${hasNewCategoryProcessing ? '✅ PRESENT' : '❌ MISSING'}`)
    console.log(`  - Skip budget transactions: ${hasSkipBudgetTransactions ? '✅ PRESENT' : '❌ MISSING'}`)
    
    if (hasOldBudgetActualLogic || hasOldPlannedLogic) {
      console.log('\n❌ PROBLEM: Old problematic logic is still present!')
      console.log('The fix may not have been applied correctly.')
    } else if (hasNewCategoryCollection && hasNewCategoryProcessing && hasSkipBudgetTransactions) {
      console.log('\n✅ Fix appears to be properly applied.')
      console.log('Issue might be:')
      console.log('1. Browser cache - try hard refresh (Ctrl+Shift+R)')
      console.log('2. Dev server not hot reloading - restart dev server')
      console.log('3. Different logic issue we haven\'t identified')
    } else {
      console.log('\n⚠️ PARTIAL: Some fix elements are missing.')
    }
    
  } catch (error) {
    console.error('Error reading file:', error)
  }
}

checkFixStatus()
