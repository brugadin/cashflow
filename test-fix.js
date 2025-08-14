// Quick test to verify the recurring calculation fix

// Simulated data based on your issue
const testAccounts = {
  personal: -525, // Starting balance on Aug 7, 2025
  shared: 0,
  invest: 0,
  dr_flights: 0,
  dr_resort: 0,
  dr_car: 0,
  dr_excursions: 0,
  ski_fund: 0,
}

const testPlanned = [
  {
    id: 'groceries',
    active: true,
    type: 'expense',
    amount: 175,
    account: 'personal',
    label: 'Groceries (weekly)',
    start: '2025-08-10', // This should have occurred on Aug 10, 2025 (Sunday)
    recurrence: { kind: 'weekly', dayOfWeek: 0 } // Sunday
  }
]

const testSettings = {
  overdraftLimit: -2000,
  guardrailFloor: -1200,
  autoProtectFloor: true,
  stagger: false,
  wantsDay: 27,
  etfDay: 27,
  travelDay: 29,
  alloc: { ai: 40, tech: 30, global: 30 },
  returns: {
    ai: { bear: -0.25, base: 0.12, bull: 0.25 },
    tech: { bear: -0.15, base: 0.08, bull: 0.18 },
    global: { bear: -0.1, base: 0.06, bull: 0.12 },
  },
}

console.log('Testing recurring transaction fix...')
console.log('Expected behavior:')
console.log('- Start: Aug 7, 2025 with -525 EUR')
console.log('- Groceries (175 EUR) should occur on Aug 10, 2025 (Sunday)')  
console.log('- Result: Aug 10, 2025 should be -700 EUR')
console.log('')

// We'll need to import and test the actual simulation functions
// For now, let's check if the dates are correct
const aug7 = new Date('2025-08-07')
const aug10 = new Date('2025-08-10') 

console.log('Aug 7, 2025 day of week:', aug7.getDay()) // Should be 4 (Thursday)
console.log('Aug 10, 2025 day of week:', aug10.getDay()) // Should be 0 (Sunday)
console.log('')

// The groceries transaction starts on Aug 10 (Sunday) and recurs weekly on Sundays
// If we simulate from Aug 7 to Aug 10, it should include the Aug 10 expense
console.log('The fix should ensure that:')
console.log('1. Weekly transactions starting before simulation window are included')
console.log('2. Groceries on Aug 10 should be captured even if simulation starts Aug 7')
console.log('3. Balance should be -525 - 175 = -700 EUR on Aug 10')
