// Debug script to test Emergency Fund goal calculation
console.log('🔍 Debugging Emergency Fund NaN Issue');
console.log('====================================');

// Simulate the problematic goal from the screenshot
const emergencyFundGoal = {
  id: 'emergency-fund',
  name: 'Emergency Fund',
  accountId: 'emergency_funds',
  startingBalance: undefined,  // This might be the issue
  targetAmount: 16000,
  targetDate: '2025-08-14',
  priority: 1,
  autoContribution: {
    amount: 500,
    cadence: 'monthly',
    day: 1
  }
};

// Test different variations of startingBalance
const testCases = [
  { startingBalance: undefined, desc: 'undefined starting balance' },
  { startingBalance: null, desc: 'null starting balance' },
  { startingBalance: '', desc: 'empty string starting balance' },
  { startingBalance: '0', desc: 'string zero starting balance' },
  { startingBalance: 0, desc: 'number zero starting balance' },
  { startingBalance: 1000, desc: 'valid number starting balance' },
];

// Simulate typical accounts object (doesn't include emergency_funds)
const accounts = {
  personal: 1500,
  shared: 57,
  invest: 5000,
  dr_flights: 2000,
  dr_resort: 1500,
  dr_car: 700,
  dr_excursions: 750,
  ski_fund: 2000,
  // Note: emergency_funds is NOT here
};

console.log('Testing different startingBalance values:');
console.log('=======================================');

testCases.forEach((testCase, i) => {
  const testGoal = { ...emergencyFundGoal, startingBalance: testCase.startingBalance };
  
  console.log(`\nTest ${i+1}: ${testCase.desc}`);
  console.log(`  Goal startingBalance: ${testGoal.startingBalance} (type: ${typeof testGoal.startingBalance})`);
  
  // Test current logic from Planner.tsx
  const accountBalance = testGoal.accountId in accounts ? accounts[testGoal.accountId] : (testGoal.startingBalance || 0);
  console.log(`  accountBalance calculation: ${testGoal.accountId} in accounts = ${testGoal.accountId in accounts}`);
  console.log(`  accountBalance result: ${accountBalance} (type: ${typeof accountBalance})`);
  
  // Simulate dayNear[g.accountId] (undefined for custom accounts)
  const dayNearValue = undefined; // Custom accounts won't be in simulation
  const predicted = Number(dayNearValue ?? accountBalance);
  console.log(`  predicted = Number(${dayNearValue} ?? ${accountBalance}) = ${predicted}`);
  console.log(`  predicted is NaN: ${isNaN(predicted)}`);
  
  // Calculate percentage
  const pctNum = Math.min(100, Math.max(0, Math.round((predicted / Math.max(1, testGoal.targetAmount)) * 100)));
  console.log(`  percentage: ${pctNum}%`);
  
  // Format for display
  const rightPrimary = `€${predicted.toLocaleString()} / €${testGoal.targetAmount.toLocaleString()}`;
  console.log(`  display: ${rightPrimary}`);
  console.log(`  ${isNaN(predicted) ? '❌ NaN detected!' : '✅ OK'}`);
});

console.log('\n🎯 Potential Fix Test');
console.log('====================');

// Test improved logic
const improvedAccountBalance = (goal, accounts) => {
  if (goal.accountId in accounts) {
    return Number(accounts[goal.accountId] || 0);
  }
  // Ensure we have a valid number for starting balance
  const startingBalance = Number(goal.startingBalance);
  return isNaN(startingBalance) ? 0 : startingBalance;
};

const testGoal = { ...emergencyFundGoal, startingBalance: undefined };
const improvedBalance = improvedAccountBalance(testGoal, accounts);
const improvedPredicted = Number(undefined ?? improvedBalance);
console.log(`Improved logic: ${improvedPredicted} (NaN: ${isNaN(improvedPredicted)})`);
