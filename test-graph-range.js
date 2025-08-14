// Test the specific date range from the graph to debug the missing groceries expense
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

// Test the exact date range from the graph: Aug 7-18, 2025
const startDate = new Date('2025-08-07');
const endDate = new Date('2025-08-18');

console.log('=== DEBUGGING GROCERIES ON AUG 10TH ===');
console.log('Date range:', startDate.toISOString().split('T')[0], 'to', endDate.toISOString().split('T')[0]);
console.log('Expected groceries on Sunday Aug 10th, 2025');

// Check what day of week Aug 10th actually is
const aug10 = new Date('2025-08-10');
console.log('Aug 10, 2025 is day of week:', aug10.getDay(), '(0=Sunday, 6=Saturday)');

try {
  const result = simulate(prodAccounts, [groceriesTransaction], [], startDate, endDate, settings);
  
  console.log('\nGenerated transactions:');
  result.txs.forEach(tx => {
    const date = new Date(tx.date);
    const dayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][date.getDay()];
    console.log(`${tx.date} (${dayName}): ${tx.label} -${tx.amount} EUR`);
  });
  
  console.log('\nDaily balances:');
  result.days.forEach(day => {
    const date = new Date(day.date);
    const dayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][date.getDay()];
    console.log(`${day.date} (${dayName}): Personal = ${day.personal} EUR`);
  });
  
  // Check if Aug 10th has the expected balance change
  const aug7Balance = result.days.find(d => d.date === '2025-08-07')?.personal;
  const aug10Balance = result.days.find(d => d.date === '2025-08-10')?.personal;
  
  console.log(`\nBalance check:`);
  console.log(`Aug 7: ${aug7Balance} EUR`);
  console.log(`Aug 10: ${aug10Balance} EUR`);
  console.log(`Expected Aug 10: ${aug7Balance - 175} EUR (after groceries)`);
  console.log(`Actual difference: ${aug10Balance - aug7Balance} EUR`);
  
} catch (error) {
  console.error('Error:', error);
}
