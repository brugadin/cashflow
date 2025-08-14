// Test production API with exact parameters from the graph
import { simulate } from './src/planner/sim.ts';

// Production data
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

const allTransactions = [
  {
    "id": "salary",
    "active": true,
    "type": "income",
    "amount": 5130,
    "account": "personal",
    "label": "Salary (net)",
    "start": "2025-08-25",
    "recurrence": {
      "kind": "monthly_fixed",
      "day": 25
    }
  },
  {
    "id": "user2shared",
    "active": true,
    "type": "transfer",
    "amount": 2500,
    "from": "personal",
    "to": "shared",
    "label": "Transfer to Shared",
    "start": "2025-08-26",
    "recurrence": {
      "kind": "monthly_fixed",
      "day": 26
    }
  },
  {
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
  },
  {
    "id": "subs",
    "active": true,
    "type": "expense",
    "amount": 34.98,
    "account": "personal",
    "label": "Spotify+PayPal",
    "start": "2025-08-18",
    "recurrence": {
      "kind": "monthly_fixed",
      "day": 18
    }
  }
];

const settings = {
  stagger: false,
  guardrailFloor: -1200,
  overdraftLimit: -2000,
  autoProtectFloor: false
};

console.log('=== TESTING PRODUCTION SCENARIO ===');

// Test exact graph range: Aug 7-18, 2025 (what shows in the screenshot)
const graphStart = new Date('2025-08-07');
const graphEnd = new Date('2025-08-18');

console.log('Graph date range:', graphStart.toISOString().split('T')[0], 'to', graphEnd.toISOString().split('T')[0]);

try {
  const result = simulate(prodAccounts, allTransactions, [], graphStart, graphEnd, settings);
  
  console.log('\nTransactions in this period:');
  result.txs.forEach(tx => {
    const date = new Date(tx.date);
    const dayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()];
    console.log(`${tx.date} (${dayName}): ${tx.label} ${tx.type === 'expense' ? '-' : '+'}${tx.amount} EUR (${tx.account})`);
  });
  
  console.log('\nKey dates personal balance:');
  const keyDates = ['2025-08-07', '2025-08-08', '2025-08-09', '2025-08-10', '2025-08-11', '2025-08-18'];
  keyDates.forEach(dateStr => {
    const dayData = result.days.find(d => d.date === dateStr);
    if (dayData) {
      const date = new Date(dateStr);
      const dayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()];
      console.log(`${dateStr} (${dayName}): Personal = ${dayData.personal} EUR`);
    }
  });
  
  // Also test if the balance start date is affecting things
  console.log('\n=== TESTING WITH DIFFERENT BALANCE START DATE ===');
  
  // Maybe the frontend is using a different balance start date
  const earlierStart = new Date('2025-08-01');
  const result2 = simulate(prodAccounts, allTransactions, [], earlierStart, graphEnd, settings);
  
  console.log('With earlier start date (Aug 1):');
  keyDates.forEach(dateStr => {
    const dayData = result2.days.find(d => d.date === dateStr);
    if (dayData) {
      console.log(`${dateStr}: Personal = ${dayData.personal} EUR`);
    }
  });
  
} catch (error) {
  console.error('Error:', error);
}
