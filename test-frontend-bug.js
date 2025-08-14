// Test to reproduce the frontend display issue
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

console.log('=== REPRODUCING FRONTEND DISPLAY ISSUE ===');

// Scenario 1: What should happen (simulation starts before the view window)
console.log('\n--- SCENARIO 1: Correct simulation (starts Aug 1) ---');
const simStart1 = new Date('2025-08-01');
const simEnd1 = new Date('2025-08-18');
const viewStart1 = '2025-08-07';
const viewEnd1 = '2025-08-18';

const result1 = simulate(prodAccounts, [groceriesTransaction], [], simStart1, simEnd1, settings);
const viewDays1 = result1.days.filter(d => d.date >= viewStart1 && d.date <= viewEnd1);

console.log('Generated transactions:');
result1.txs.forEach(tx => {
  console.log(`${tx.date}: ${tx.label} -${tx.amount} EUR`);
});

console.log('Filtered view (Aug 7-18):');
viewDays1.slice(0, 5).forEach(day => {
  console.log(`${day.date}: Personal = ${day.personal} EUR`);
});

// Scenario 2: What might be happening (simulation starts inside the view window)
console.log('\n--- SCENARIO 2: Incorrect simulation (starts Aug 15) ---');
const simStart2 = new Date('2025-08-15');  // balancesStart is AFTER Aug 10!
const simEnd2 = new Date('2025-08-18');
const viewStart2 = '2025-08-07';
const viewEnd2 = '2025-08-18';

const result2 = simulate(prodAccounts, [groceriesTransaction], [], simStart2, simEnd2, settings);
const viewDays2 = result2.days.filter(d => d.date >= viewStart2 && d.date <= viewEnd2);

console.log('Generated transactions:');
result2.txs.forEach(tx => {
  console.log(`${tx.date}: ${tx.label} -${tx.amount} EUR`);
});

console.log('Filtered view (Aug 7-18):');
console.log('Days from simulation:', result2.days.length);
console.log('Days in view:', viewDays2.length);
viewDays2.forEach(day => {
  console.log(`${day.date}: Personal = ${day.personal} EUR`);
});

console.log('\n--- DIAGNOSIS ---');
console.log('Scenario 1 has Aug 10 groceries expense:', result1.txs.some(tx => tx.date === '2025-08-10'));
console.log('Scenario 2 has Aug 10 groceries expense:', result2.txs.some(tx => tx.date === '2025-08-10'));

if (viewDays2.length === 0) {
  console.log('❌ FOUND THE BUG: No days in filtered view because simulation starts after view window!');
}
