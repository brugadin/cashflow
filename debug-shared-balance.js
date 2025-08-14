// Debug shared account balance issue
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

// Key transactions that affect shared account
const sharedTransactions = [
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
  }
];

const settings = {
  stagger: false,
  guardrailFloor: -1200,
  overdraftLimit: -2000,
  autoProtectFloor: false
};

console.log('=== DEBUGGING SHARED ACCOUNT BALANCE ===');
console.log('Database starting balance - Shared:', prodAccounts.shared, 'EUR');

// Test the graph date range: Aug 7 - Nov 13, 2025
const startDate = new Date('2025-08-07');
const endDate = new Date('2025-11-13');

console.log('Date range:', startDate.toISOString().split('T')[0], 'to', endDate.toISOString().split('T')[0]);

try {
  const result = simulate(prodAccounts, sharedTransactions, [], startDate, endDate, settings);
  
  console.log('\nTransactions affecting shared account:');
  result.txs.filter(tx => 
    tx.account === 'shared' || tx.from === 'shared' || tx.to === 'shared'
  ).forEach(tx => {
    let impact = '';
    if (tx.account === 'shared') {
      impact = tx.type === 'income' ? `+${tx.amount}` : `-${tx.amount}`;
    } else if (tx.to === 'shared') {
      impact = `+${tx.amount}`;
    } else if (tx.from === 'shared') {
      impact = `-${tx.amount}`;
    }
    console.log(`${tx.date}: ${tx.label} ${impact} EUR`);
  });
  
  console.log('\nShared account balance progression (first 10 days):');
  result.days.slice(0, 10).forEach(day => {
    console.log(`${day.date}: Shared = ${day.shared} EUR`);
  });
  
  // Check specific dates mentioned in the graph
  const aug8Balance = result.days.find(d => d.date === '2025-08-08')?.shared;
  
  console.log('\n=== ANALYSIS ===');
  console.log('Expected Aug 8 shared balance: 57 EUR (no transactions yet)');
  console.log('Actual Aug 8 shared balance:', aug8Balance, 'EUR');
  
  if (aug8Balance === 1) {
    console.log('❌ BUG CONFIRMED: Shared account shows 1 instead of 57');
    console.log('Investigating simulation logic...');
    
    // Check if there's an early transaction affecting shared
    const earlySharedTxs = result.txs.filter(tx => 
      tx.date <= '2025-08-08' && 
      (tx.account === 'shared' || tx.from === 'shared' || tx.to === 'shared')
    );
    
    console.log('\nTransactions on or before Aug 8:');
    earlySharedTxs.forEach(tx => {
      console.log(`${tx.date}: ${tx.label}`);
    });
  } else if (aug8Balance === 57) {
    console.log('✅ Shared account balance is correct');
  } else {
    console.log('⚠️ Unexpected balance:', aug8Balance);
  }
  
} catch (error) {
  console.error('Error:', error);
}
