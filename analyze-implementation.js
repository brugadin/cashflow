/**
 * Analyze the current implementation in Planner.tsx to find the bug
 */

import fs from 'fs'

function analyzeConsciousSpendingImplementation() {
  console.log('🔍 Analyzing Conscious Spending Implementation\n')
  
  try {
    const content = fs.readFileSync('./src/planner/Planner.tsx', 'utf8')
    
    // Find the consciousSpending useMemo
    const consciousStart = content.indexOf('const consciousSpending = useMemo(')
    if (consciousStart === -1) {
      console.log('❌ Could not find consciousSpending useMemo')
      return
    }
    
    // Extract the useMemo
    let pos = consciousStart
    let braceCount = 0
    let started = false
    
    while (pos < content.length) {
      const char = content[pos]
      if (char === '(' && !started) {
        started = true
        braceCount++
      } else if (char === '(' && started) {
        braceCount++
      } else if (char === ')') {
        braceCount--
        if (started && braceCount === 0) {
          break
        }
      }
      pos++
    }
    
    const useMemoContent = content.substring(consciousStart, pos + 1)
    
    console.log('📋 Current Implementation Analysis:')
    
    // Check for the key parts of the logic
    const hasGetFullPlannedFor = useMemoContent.includes('getFullPlannedFor')
    const hasBudgetCategoriesProcessed = useMemoContent.includes('budgetCategoriesProcessed')
    const handlesBudgetActuals = useMemoContent.includes('budgetactual-')
    const handlesPlannedWithDates = useMemoContent.includes('-2025-')
    
    console.log(`✅ Has getFullPlannedFor helper: ${hasGetFullPlannedFor}`)
    console.log(`✅ Has budgetCategoriesProcessed tracking: ${hasBudgetCategoriesProcessed}`)
    console.log(`✅ Handles budget actual transactions: ${handlesBudgetActuals}`)
    console.log(`✅ Handles planned transactions with dates: ${handlesPlannedWithDates}`)
    
    // Look for potential issues
    const issues = []
    
    // Check if we're adding t.amount instead of fullPlanned for reduced transactions
    if (useMemoContent.includes('sums[cls] += t.amount') && handlesPlannedWithDates) {
      issues.push('❌ POTENTIAL BUG: Using t.amount instead of fullPlanned for reduced transactions')
    }
    
    // Check if we have proper overspend calculation
    if (!useMemoContent.includes('overspend')) {
      issues.push('❌ POTENTIAL BUG: Missing overspend calculation')
    }
    
    // Check if we skip budget actual individual transactions
    if (!useMemoContent.includes('continue') || !handlesBudgetActuals) {
      issues.push('❌ POTENTIAL BUG: Not properly skipping individual budget actual transactions')
    }
    
    console.log('\n🔍 Potential Issues Found:')
    if (issues.length === 0) {
      console.log('✅ No obvious issues detected in the implementation')
    } else {
      issues.forEach(issue => console.log(issue))
    }
    
    // Extract the key logic sections
    console.log('\n📝 Key Logic Sections:')
    
    // Find budget actual handling
    const budgetActualMatch = useMemoContent.match(/if \(t\.id\?\. startsWith\('budgetactual-'\)[^}]+}/gs)
    if (budgetActualMatch) {
      console.log('\n🟢 Budget Actual Handling:')
      console.log(budgetActualMatch[0].substring(0, 200) + '...')
    }
    
    // Find planned transaction handling
    const plannedMatch = useMemoContent.match(/if \(t\.id\?\. includes\('-2025-'\)[^}]+}/gs)
    if (plannedMatch) {
      console.log('\n🟡 Planned Transaction Handling:')
      console.log(plannedMatch[0].substring(0, 200) + '...')
    }
    
    // Check the specific line that might be the bug
    if (useMemoContent.includes('sums[cls] += t.amount') && handlesPlannedWithDates) {
      console.log('\n🔴 CRITICAL: Found the likely bug!')
      console.log('The implementation is adding t.amount (reduced amount) instead of fullPlanned')
      console.log('This would cause the conscious spending to show reduced totals.')
      
      // Find the exact line
      const lines = useMemoContent.split('\n')
      const buggyLines = lines.filter(line => line.includes('sums[cls] += t.amount'))
      console.log('\n🐛 Buggy lines found:')
      buggyLines.forEach((line, i) => {
        console.log(`   ${i + 1}: ${line.trim()}`)
      })
    }
    
    console.log('\n🎯 Expected Fix:')
    console.log('Replace "sums[cls] += t.amount" with "sums[cls] += fullPlanned" for reduced planned transactions')
    
  } catch (error) {
    console.log('❌ Error analyzing file:', error.message)
  }
}

analyzeConsciousSpendingImplementation()
