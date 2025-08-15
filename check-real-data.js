/**
 * Script to check what's actually in the database and replicate the real issue
 */

import fs from 'fs'
import path from 'path'

// Try to find and read actual data files
function findDataFiles() {
  const possiblePaths = [
    './data.json',
    './data.json.backup.2025-08-15-08-08-09',
    './.azure/data.json'
  ]
  
  for (const filePath of possiblePaths) {
    try {
      if (fs.existsSync(filePath)) {
        console.log(`📄 Found data file: ${filePath}`)
        const data = JSON.parse(fs.readFileSync(filePath, 'utf8'))
        return data
      }
    } catch (error) {
      console.log(`❌ Error reading ${filePath}:`, error.message)
    }
  }
  
  console.log('❌ No data files found')
  return null
}

// Read the actual Planner.tsx to see current implementation
function readCurrentImplementation() {
  try {
    const plannerPath = './src/planner/Planner.tsx'
    const content = fs.readFileSync(plannerPath, 'utf8')
    
    // Extract the consciousSpending useMemo
    const consciousStart = content.indexOf('const consciousSpending = useMemo(')
    if (consciousStart === -1) {
      console.log('❌ Could not find consciousSpending useMemo')
      return null
    }
    
    // Find the end of the useMemo (find matching closing bracket)
    let braceCount = 0
    let pos = consciousStart
    let started = false
    
    while (pos < content.length) {
      const char = content[pos]
      if (char === '{') {
        if (!started) started = true
        braceCount++
      } else if (char === '}') {
        braceCount--
        if (started && braceCount === 0) {
          break
        }
      }
      pos++
    }
    
    const consciousSpendingCode = content.substring(consciousStart, pos + 1)
    console.log('📋 Current consciousSpending implementation:')
    console.log(consciousSpendingCode.substring(0, 500) + '...')
    
    return consciousSpendingCode
  } catch (error) {
    console.log('❌ Error reading Planner.tsx:', error.message)
    return null
  }
}

function main() {
  console.log('🔍 Investigating the actual issue...\n')
  
  // Check what's in the database
  const data = findDataFiles()
  if (data) {
    console.log('\n📊 Database contents:')
    if (data.userSettings) {
      console.log('  User settings found')
    }
    if (data.planned) {
      console.log(`  Planned transactions: ${data.planned.length}`)
      data.planned.forEach((p, i) => {
        if (p.budgetCategory) {
          console.log(`    ${i}: ${p.label} - €${p.amount} (${p.budgetCategory}) ${p.active ? '✅' : '❌'}`)
        }
      })
    }
    if (data.budgetActuals) {
      console.log(`  Budget actuals: ${data.budgetActuals.length}`)
      data.budgetActuals.forEach((b, i) => {
        console.log(`    ${i}: ${b.date} - ${b.category} - €${b.amount} - ${b.label}`)
      })
    }
  }
  
  // Check current implementation
  console.log('\n📝 Current implementation:')
  readCurrentImplementation()
  
  // Create a test with real data if available
  if (data?.planned && data?.budgetActuals) {
    console.log('\n🧪 Testing with real data...')
    testWithRealData(data.planned, data.budgetActuals)
  }
}

function testWithRealData(planned, budgetActuals) {
  console.log('\n🔍 Analyzing real planned transactions:')
  const wantsPlanned = planned.filter(p => p.active && p.budgetCategory === 'Wants' && p.type === 'expense')
  const fixedPlanned = planned.filter(p => p.active && p.budgetCategory === 'Fixed' && p.type === 'expense')
  
  console.log('Wants planned:')
  wantsPlanned.forEach(p => console.log(`  ${p.label}: €${p.amount}`))
  
  console.log('Fixed planned:')
  fixedPlanned.forEach(p => console.log(`  ${p.label}: €${p.amount}`))
  
  console.log('\n🔍 Analyzing real budget actuals:')
  const wantsActuals = budgetActuals.filter(b => b.category === 'Wants')
  const fixedActuals = budgetActuals.filter(b => b.category === 'Fixed')
  
  console.log('Wants actuals:')
  wantsActuals.forEach(b => console.log(`  ${b.date}: ${b.label} €${b.amount}`))
  
  console.log('Fixed actuals:')
  fixedActuals.forEach(b => console.log(`  ${b.date}: ${b.label} €${b.amount}`))
  
  // Calculate totals
  const totalWantsPlanned = wantsPlanned.reduce((sum, p) => sum + p.amount, 0)
  const totalWantsActual = wantsActuals.reduce((sum, b) => sum + b.amount, 0)
  const totalFixedPlanned = fixedPlanned.reduce((sum, p) => sum + p.amount, 0)
  const totalFixedActual = fixedActuals.reduce((sum, b) => sum + b.amount, 0)
  
  console.log('\n📊 Totals:')
  console.log(`Wants: Planned €${totalWantsPlanned}, Actual €${totalWantsActual}, Overspend €${Math.max(0, totalWantsActual - totalWantsPlanned)}`)
  console.log(`Fixed: Planned €${totalFixedPlanned}, Actual €${totalFixedActual}, Overspend €${Math.max(0, totalFixedActual - totalFixedPlanned)}`)
  
  console.log('\n🎯 Expected Conscious Spending:')
  const expectedWants = totalWantsPlanned + Math.max(0, totalWantsActual - totalWantsPlanned)
  const expectedFixed = totalFixedPlanned + Math.max(0, totalFixedActual - totalFixedPlanned)
  console.log(`Wants: €${expectedWants} (${totalWantsPlanned} planned + ${Math.max(0, totalWantsActual - totalWantsPlanned)} overspend)`)
  console.log(`Fixed: €${expectedFixed} (${totalFixedPlanned} planned + ${Math.max(0, totalFixedActual - totalFixedPlanned)} overspend)`)
  console.log(`Total: €${expectedWants + expectedFixed}`)
}

main()
