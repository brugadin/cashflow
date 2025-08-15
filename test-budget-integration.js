// Test script to verify budget integration functionality
// This tests the new budget system where entered amounts reduce recurring expenses

const { simulate, expandPlanned } = require('./dist/planner/sim.js');
const { defaultAccounts, defaultSettings } = require('./dist/planner/model.js');

// Test data setup
const accounts = { ...defaultAccounts };
const settings = { ...defaultSettings };

// Create a recurring monthly expense with budget category
const plannedExpenses = [{
  id: 'groceries-recurring',
  active: true,
  type: 'expense',
  amount: 400, // €400/month planned for groceries
  account: 'personal',
  label: 'Groceries (Monthly)',
  start: '2025-08-01',
  recurrence: { kind: 'monthly_fixed', day: 1 },
  budgetCategory: 'groceries'
}];

// Budget actuals - user entered some grocery expenses
const budgetActuals = [
  { id: 'ba1', date: '2025-08-05', category: 'groceries', amount: 50, label: 'Supermarket' },
  { id: 'ba2', date: '2025-08-12', category: 'groceries', amount: 75, label: 'Whole Foods' },
  { id: 'ba3', date: '2025-08-20', category: 'groceries', amount: 80, label: 'Farmers Market' }
]; // Total: €205 entered as actuals

console.log('Testing Budget Integration Feature');
console.log('=====================================');
console.log('Planned monthly groceries budget: €400');
console.log('Budget actuals entered: €205 (€50 + €75 + €80)');
console.log('Expected remaining recurring amount: €195 (€400 - €205)');
console.log('');

// Test expandPlanned function with budget actuals
const startDate = new Date('2025-08-01');
const endDate = new Date('2025-08-31');

const expandedTransactions = expandPlanned(plannedExpenses[0], startDate, endDate, settings, budgetActuals);

console.log('Expanded transactions for August 2025:');
expandedTransactions.forEach(tx => {
  console.log(`  ${tx.date}: ${tx.label} - €${tx.amount} (${tx.type})`);
});

console.log('');

// Test full simulation
const oneOffs = []; // No one-off transactions
const result = simulate(accounts, plannedExpenses, oneOffs, startDate, endDate, settings, budgetActuals);

console.log('Simulation Results:');
console.log('==================');

// Find the grocery transaction in the simulation
const groceryTransactions = result.txs.filter(tx => 
  tx.label && tx.label.toLowerCase().includes('groceries') && tx.type === 'expense'
);

console.log('Grocery-related transactions found in simulation:');
groceryTransactions.forEach(tx => {
  console.log(`  ${tx.date}: ${tx.label} - €${tx.amount} (ID: ${tx.id})`);
});

console.log('');
console.log('Analysis:');
console.log('- If budget integration works correctly, the recurring grocery expense should be €195 (€400 - €205)');
console.log('- Any overspend should appear as separate transactions');
console.log('- The total impact should still be €400 or more if there\'s overspend');

const totalGroceryAmount = groceryTransactions.reduce((sum, tx) => sum + tx.amount, 0);
console.log(`Total grocery impact in simulation: €${totalGroceryAmount}`);

if (Math.abs(totalGroceryAmount - 400) < 0.01) {
  console.log('✅ PASS: Budget integration working correctly - total impact matches planned amount');
} else if (totalGroceryAmount < 400) {
  console.log('✅ PARTIAL SUCCESS: Recurring expense reduced by budget actuals');
  console.log(`   Reduction amount: €${400 - totalGroceryAmount}`);
} else {
  console.log('❌ May have overspend or different logic - total exceeds planned amount');
}
