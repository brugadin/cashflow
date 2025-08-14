// Debug script to test the production data simulation locally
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

const prodPlanned = [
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
    "id": "wants",
    "active": true,
    "type": "expense",
    "amount": 230,
    "account": "personal",
    "label": "Wants (monthly)",
    "start": "2025-08-27",
    "recurrence": {
      "kind": "monthly_fixed",
      "day": 25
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

// Test the date range from the graph (Sep 14 - Dec 14, 2025)
const startDate = new Date('2025-09-14');
const endDate = new Date('2025-12-14');

console.log('Testing simulation from', startDate.toISOString().split('T')[0], 'to', endDate.toISOString().split('T')[0]);
console.log('Starting accounts:', prodAccounts);

try {
  const result = simulate(prodAccounts, prodPlanned, [], startDate, endDate, settings);
  
  console.log('\nGenerated transactions:');
  result.txs
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach(tx => {
      const amount = tx.type === 'expense' ? -tx.amount : tx.amount;
      const account = tx.account || `${tx.from}→${tx.to}`;
      console.log(`${tx.date}: ${tx.label} ${amount > 0 ? '+' : ''}${amount} EUR (${account})`);
    });
    
  console.log('\nAll account balances over time (weekly samples):');
  const weeklyBalances = result.days.filter((_, i) => i % 7 === 0 || i === result.days.length - 1);
  weeklyBalances.forEach(day => {
    const total = day.personal + day.shared + day.invest;
    console.log(`${day.date}: Personal=${day.personal} | Shared=${day.shared} | Invest=${day.invest} | TOTAL=${total} EUR`);
  });

  const finalDay = result.days[result.days.length - 1];
  const startTotal = prodAccounts.personal + prodAccounts.shared + prodAccounts.invest;
  const finalTotal = finalDay.personal + finalDay.shared + finalDay.invest;
  const netChange = finalTotal - startTotal;
  
  console.log(`\nSummary:`);
  console.log(`Starting total: ${startTotal} EUR`);
  console.log(`Final total: ${finalTotal} EUR`);
  console.log(`Net change: ${netChange > 0 ? '+' : ''}${netChange} EUR`);
  
  console.log(`\nAccount breakdown:`);
  console.log(`Personal: ${prodAccounts.personal} → ${finalDay.personal} (${finalDay.personal - prodAccounts.personal > 0 ? '+' : ''}${finalDay.personal - prodAccounts.personal})`);
  console.log(`Shared: ${prodAccounts.shared} → ${finalDay.shared} (${finalDay.shared - prodAccounts.shared > 0 ? '+' : ''}${finalDay.shared - prodAccounts.shared})`);
  console.log(`Invest: ${prodAccounts.invest} → ${finalDay.invest} (${finalDay.invest - prodAccounts.invest > 0 ? '+' : ''}${finalDay.invest - prodAccounts.invest})`);
  
} catch (error) {
  console.error('Error:', error);
}
