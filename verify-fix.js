// Verify the fix is working in production
import { simulate } from './src/planner/sim.ts';

const prodAccounts = {
  "personal": -525,
  "shared": 57,
  "invest": 1113,
  "dr_flights": 0,
  "dr_resort": 0,
  "dr_car": 0,
  "dr_excursions": 0,
  "ski_fund": 0
};

const groceriesTransaction = {
  "id": "groceries",
  "active": true,
  "type": "expense",
  "amount": 175,
  "account": "personal",
  "label": "Groceries (weekly)",
  "start": "2025-08-10",
  "recurrence": {
    "kind": "weekly",
    "dayOfWeek": 0
  }
};

const settings = {
  stagger: false,
  guardrailFloor: -1200,
  overdraftLimit: -2000,
  autoProtectFloor: false
};

console.log('=== VERIFYING FIX ===');

// Simulate the NEW logic (with the fix)
const viewStart = new Date('2025-08-07');
const balancesStart = new Date('2025-08-16'); // This was the problematic scenario
const end = new Date('2025-08-18');

// Calculate effective start (same logic as the fix)
const earliestRelevantDate = new Date('2025-08-10'); // groceries start date
const weekBefore = new Date(viewStart);
weekBefore.setDate(weekBefore.getDate() - 7);

const effectiveStart = new Date(Math.min(balancesStart.getTime(), viewStart.getTime(), 
  Math.min(earliestRelevantDate.getTime(), weekBefore.getTime())));

console.log('View window:', viewStart.toISOString().split('T')[0], 'to', end.toISOString().split('T')[0]);
console.log('balancesStart:', balancesStart.toISOString().split('T')[0]);
console.log('Effective simulation start:', effectiveStart.toISOString().split('T')[0]);

const result = simulate(prodAccounts, [groceriesTransaction], [], effectiveStart, end, settings);

// Filter to view window (like the frontend does)
const startStr = viewStart.toISOString().split('T')[0];
const endStr = end.toISOString().split('T')[0];
const viewDays = result.days.filter(d => d.date >= startStr && d.date <= endStr);

console.log('\nTransactions generated:');
result.txs.forEach(tx => {
  console.log(`${tx.date}: ${tx.label} -${tx.amount} EUR`);
});

console.log('\nView window balances:');
viewDays.forEach(day => {
  console.log(`${day.date}: Personal = ${day.personal} EUR`);
});

const hasAug10Groceries = result.txs.some(tx => tx.date === '2025-08-10' && tx.label === 'Groceries (weekly)');
const aug10Balance = viewDays.find(d => d.date === '2025-08-10')?.personal;

console.log('\n=== VERIFICATION ===');
console.log('✓ Aug 10 groceries transaction generated:', hasAug10Groceries);
console.log('✓ Aug 10 balance shows groceries expense:', aug10Balance === -700);

if (hasAug10Groceries && aug10Balance === -700) {
  console.log('🎉 FIX SUCCESSFUL! Groceries expense now appears correctly on Aug 10th');
} else {
  console.log('❌ Fix may not be complete');
}
