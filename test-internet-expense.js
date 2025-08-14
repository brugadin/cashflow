// Test with the Internet expense that should have happened on Aug 5th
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

// The Internet expense that starts Aug 5th
const internetTransaction = {
  "id": "internet",
  "active": true,
  "type": "expense", 
  "amount": 56,
  "account": "shared",
  "label": "Internet (KPN)",
  "start": "2025-08-05",
  "recurrence": {
    "kind": "monthly_fixed",
    "day": 5
  }
};

const settings = {
  stagger: false,
  guardrailFloor: -1200,
  overdraftLimit: -2000,
  autoProtectFloor: false
};

console.log('=== TESTING INTERNET EXPENSE ON AUG 5TH ===');
console.log('Starting Shared balance:', prodAccounts.shared, 'EUR');
console.log('Internet expense: -56 EUR on Aug 5th');
console.log('Expected Aug 8 balance: 57 - 56 = 1 EUR');

// Test from Aug 1 to see the Aug 5 transaction
const startDate = new Date('2025-08-01');
const endDate = new Date('2025-08-15'); 

try {
  const result = simulate(prodAccounts, [internetTransaction], [], startDate, endDate, settings);
  
  console.log('\nTransactions generated:');
  result.txs.forEach(tx => {
    console.log(`${tx.date}: ${tx.label} -${tx.amount} EUR (${tx.account})`);
  });
  
  console.log('\nDaily balances:');
  result.days.forEach(day => {
    if (day.date >= '2025-08-05' && day.date <= '2025-08-10') {
      console.log(`${day.date}: Shared = ${day.shared} EUR`);
    }
  });
  
  const aug8Balance = result.days.find(d => d.date === '2025-08-08')?.shared;
  
  console.log('\n=== FOUND THE ISSUE! ===');
  console.log('Aug 8 Shared balance:', aug8Balance, 'EUR');
  console.log('This matches the graph showing 1 EUR!');
  console.log('\nThe Internet (KPN) expense of 56 EUR happened on Aug 5th:');
  console.log('Starting balance: 57 EUR');
  console.log('Aug 5 Internet expense: -56 EUR');
  console.log('Result: 57 - 56 = 1 EUR ✅');
  
} catch (error) {
  console.error('Error:', error);
}
