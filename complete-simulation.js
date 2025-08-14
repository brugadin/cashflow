// Complete simulation with ALL production data including shared account and goals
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

const allPlannedTransactions = [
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
    "id": "justyna2shared",
    "active": true,
    "type": "income",
    "amount": 2500,
    "account": "shared",
    "label": "Justyna → Shared (LBD)",
    "start": "2025-08-30",
    "recurrence": {
      "kind": "monthly_lbd"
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
  },
  {
    "id": "health",
    "active": true,
    "type": "expense",
    "amount": 166,
    "account": "personal",
    "label": "Health insurance",
    "start": "2025-08-31",
    "recurrence": {
      "kind": "monthly_eom"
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
    "id": "mortgage",
    "active": true,
    "type": "expense",
    "amount": 2190,
    "account": "shared",
    "label": "Mortgage",
    "start": "2025-09-01",
    "recurrence": {
      "kind": "monthly_fixed",
      "day": 1
    }
  },
  {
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
  },
  {
    "id": "loan",
    "active": true,
    "type": "expense",
    "amount": 514.06,
    "account": "shared",
    "label": "Loan (EOM)",
    "start": "2025-08-31",
    "recurrence": {
      "kind": "monthly_eom"
    }
  },
  {
    "id": "childcare",
    "active": true,
    "type": "expense",
    "amount": 2227.16,
    "account": "shared",
    "label": "Childcare (29th)",
    "start": "2025-08-29",
    "recurrence": {
      "kind": "monthly_fixed",
      "day": 28
    }
  },
  {
    "id": "etfDec",
    "active": true,
    "type": "transfer",
    "amount": 250,
    "from": "personal",
    "to": "invest",
    "label": "ETF buy",
    "start": "2025-12-27",
    "recurrence": {
      "kind": "monthly_fixed",
      "day": 27
    }
  },
  {
    "id": "dr_flights1",
    "active": true,
    "type": "transfer",
    "amount": 1000,
    "from": "personal",
    "to": "dr_flights",
    "label": "Save: DR Flights",
    "start": "2025-08-27",
    "recurrence": {
      "kind": "none"
    }
  },
  {
    "id": "dr_flights2",
    "active": true,
    "type": "transfer",
    "amount": 1000,
    "from": "personal",
    "to": "dr_flights",
    "label": "Save: DR Flights",
    "start": "2025-09-27",
    "recurrence": {
      "kind": "none"
    }
  },
  {
    "id": "dr_flights3",
    "active": true,
    "type": "transfer",
    "amount": 500,
    "from": "personal",
    "to": "dr_flights",
    "label": "Save: DR Flights",
    "start": "2025-10-27",
    "recurrence": {
      "kind": "none"
    }
  },
  {
    "id": "dr_resort1",
    "active": true,
    "type": "transfer",
    "amount": 750,
    "from": "personal",
    "to": "dr_resort",
    "label": "Save: DR Resort",
    "start": "2025-10-27",
    "recurrence": {
      "kind": "none"
    }
  },
  {
    "id": "dr_resort2",
    "active": true,
    "type": "transfer",
    "amount": 750,
    "from": "personal",
    "to": "dr_resort",
    "label": "Save: DR Resort",
    "start": "2025-11-27",
    "recurrence": {
      "kind": "none"
    }
  },
  {
    "id": "dr_car1",
    "active": true,
    "type": "transfer",
    "amount": 350,
    "from": "personal",
    "to": "dr_car",
    "label": "Save: DR Car",
    "start": "2025-11-27",
    "recurrence": {
      "kind": "none"
    }
  },
  {
    "id": "dr_car2",
    "active": true,
    "type": "transfer",
    "amount": 350,
    "from": "personal",
    "to": "dr_car",
    "label": "Save: DR Car",
    "start": "2025-12-27",
    "recurrence": {
      "kind": "none"
    }
  },
  {
    "id": "dr_exc1",
    "active": true,
    "type": "transfer",
    "amount": 250,
    "from": "personal",
    "to": "dr_excursions",
    "label": "Save: DR Excursions",
    "start": "2025-11-27",
    "recurrence": {
      "kind": "none"
    }
  },
  {
    "id": "pl-1755018192431",
    "active": true,
    "type": "expense",
    "amount": 525,
    "account": "personal",
    "label": "Credit Card payoff",
    "start": "2025-09-04",
    "recurrence": {
      "kind": "none"
    }
  },
  {
    "id": "pl-1755083030016",
    "active": true,
    "type": "transfer",
    "amount": 500,
    "from": "personal",
    "to": "dr_excursions",
    "label": "Save: DR Excursions",
    "start": "2025-12-27",
    "recurrence": {
      "kind": "none"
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

console.log('=== COMPLETE CASHFLOW SIMULATION ===');
console.log('Date range:', startDate.toISOString().split('T')[0], 'to', endDate.toISOString().split('T')[0]);
console.log('Starting accounts:', prodAccounts);

const startTotal = Object.values(prodAccounts).reduce((sum, val) => sum + val, 0);
console.log('Starting total net worth:', startTotal, 'EUR');

try {
  const result = simulate(prodAccounts, allPlannedTransactions, [], startDate, endDate, settings);
  
  console.log('\n=== INCOME VS EXPENSES BREAKDOWN ===');
  
  // Group transactions by type and account
  const incomes = result.txs.filter(tx => tx.type === 'income');
  const expenses = result.txs.filter(tx => tx.type === 'expense');
  const transfers = result.txs.filter(tx => tx.type === 'transfer');
  
  console.log('\nMonthly Incomes:');
  incomes.forEach(tx => {
    console.log(`  ${tx.date}: ${tx.label} +${tx.amount} EUR (${tx.account})`);
  });
  
  console.log('\nMajor Expenses:');
  expenses.filter(tx => tx.amount >= 100).forEach(tx => {
    console.log(`  ${tx.date}: ${tx.label} -${tx.amount} EUR (${tx.account})`);
  });
  
  console.log('\nGoal Savings (DR = Dominican Republic):');
  transfers.filter(tx => tx.to && tx.to.startsWith('dr_')).forEach(tx => {
    console.log(`  ${tx.date}: ${tx.label} -${tx.amount} EUR (${tx.from}→${tx.to})`);
  });
  
  console.log('\n=== ALL ACCOUNTS BALANCE PROGRESSION ===');
  const weeklyBalances = result.days.filter((_, i) => i % 7 === 0 || i === result.days.length - 1);
  weeklyBalances.forEach(day => {
    const total = Object.keys(prodAccounts).reduce((sum, key) => sum + day[key], 0);
    console.log(`${day.date}:`);
    console.log(`  Personal: ${day.personal} EUR`);
    console.log(`  Shared: ${day.shared} EUR`);
    console.log(`  DR Flights: ${day.dr_flights} EUR`);
    console.log(`  DR Resort: ${day.dr_resort} EUR`);
    console.log(`  DR Car: ${day.dr_car} EUR`);
    console.log(`  TOTAL NET WORTH: ${total} EUR`);
    console.log('  ---');
  });

  const finalDay = result.days[result.days.length - 1];
  const finalTotal = Object.keys(prodAccounts).reduce((sum, key) => sum + finalDay[key], 0);
  const netWorthChange = finalTotal - startTotal;
  
  console.log('\n=== FINAL SUMMARY ===');
  console.log(`Starting Net Worth: ${startTotal} EUR`);
  console.log(`Final Net Worth: ${finalTotal} EUR`);
  console.log(`Net Worth Change: ${netWorthChange > 0 ? '+' : ''}${netWorthChange} EUR`);
  
  console.log('\nAccount Changes:');
  Object.keys(prodAccounts).forEach(account => {
    const change = finalDay[account] - prodAccounts[account];
    if (change !== 0) {
      console.log(`  ${account}: ${prodAccounts[account]} → ${finalDay[account]} (${change > 0 ? '+' : ''}${change})`);
    }
  });
  
  // Calculate actual monthly income vs expenses
  const totalIncome = incomes.reduce((sum, tx) => sum + tx.amount, 0);
  const totalExpenses = expenses.reduce((sum, tx) => sum + tx.amount, 0);
  console.log(`\nTotal Income: +${totalIncome} EUR`);
  console.log(`Total Expenses: -${totalExpenses} EUR`);
  console.log(`Net Operating Cash Flow: ${totalIncome - totalExpenses} EUR`);
  
} catch (error) {
  console.error('Error:', error);
}
