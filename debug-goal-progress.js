// Debug script to trace Emergency Fund data flow
console.log('🔍 Troubleshooting Emergency Fund Data Flow');
console.log('============================================');

// Let's simulate the exact data flow and see where it breaks
function debugGoalDataFlow() {
    console.log('\n1. GOAL DEFINITION CHECK');
    console.log('========================');
    
    // Simulate typical Emergency Fund goal
    const emergencyFundGoal = {
        id: 'emergency-fund-id',
        name: 'Emergency Fund',
        accountId: 'emergency_funds', // Custom account ID
        startingBalance: 2000, // User set this
        targetAmount: 16000,
        targetDate: '2026-12-31'
    };
    
    console.log('Goal data:', emergencyFundGoal);
    console.log('Goal has startingBalance:', emergencyFundGoal.startingBalance);
    console.log('Goal accountId:', emergencyFundGoal.accountId);
    
    console.log('\n2. ACCOUNTS OBJECT CHECK');
    console.log('========================');
    
    // Simulate typical accounts from simulation
    const accounts = {
        dr_flights: 1500,
        dr_resort: 2200,
        dr_car: 800,
        dr_excursions: 300,
        ski_fund: 1200,
        invest: 5000
        // Note: emergency_funds is NOT here (it's a custom goal account)
    };
    
    console.log('Available accounts:', Object.keys(accounts));
    console.log('emergency_funds in accounts?', 'emergency_funds' in accounts);
    console.log('accounts[emergency_funds]:', accounts['emergency_funds']);
    
    console.log('\n3. CURRENT LOGIC SIMULATION');
    console.log('===========================');
    
    // Our current logic from Planner.tsx
    const accountBalance = emergencyFundGoal.accountId in accounts 
        ? accounts[emergencyFundGoal.accountId] 
        : (emergencyFundGoal.startingBalance || 0);
    
    console.log('accountBalance calculation result:', accountBalance);
    console.log('accountBalance type:', typeof accountBalance);
    
    // Simulate dayNear (projection data) - this might be empty for custom accounts
    const dayNear = {
        dr_flights: 1600,
        dr_resort: 2300,
        dr_car: 850,
        // emergency_funds: undefined // This might be the issue!
    };
    
    console.log('\ndayNear object:', dayNear);
    console.log('dayNear has emergency_funds?', 'emergency_funds' in dayNear);
    console.log('dayNear[emergency_funds]:', dayNear['emergency_funds']);
    
    // Our fixed logic
    const dayNearValue = dayNear?.[emergencyFundGoal.accountId];
    const predicted = dayNearValue != null && !isNaN(Number(dayNearValue)) 
        ? Number(dayNearValue) 
        : Number(accountBalance || 0);
    
    console.log('\n4. FINAL CALCULATION');
    console.log('====================');
    console.log('dayNearValue:', dayNearValue);
    console.log('dayNearValue != null?', dayNearValue != null);
    console.log('!isNaN(Number(dayNearValue))?', !isNaN(Number(dayNearValue)));
    console.log('Will use dayNear value?', dayNearValue != null && !isNaN(Number(dayNearValue)));
    console.log('predicted:', predicted);
    
    // Progress calculation
    const targetAmount = emergencyFundGoal.targetAmount;
    const pctNum = Math.min(100, Math.max(0, Math.round((predicted / Math.max(1, targetAmount)) * 100)));
    
    console.log('\n5. PROGRESS CALCULATION');
    console.log('=======================');
    console.log('predicted:', predicted);
    console.log('targetAmount:', targetAmount);
    console.log('percentage calculation:', `(${predicted} / ${targetAmount}) * 100 = ${(predicted/targetAmount)*100}%`);
    console.log('final percentage:', pctNum + '%');
    console.log('display would be:', `€${predicted.toLocaleString()} / €${targetAmount.toLocaleString()}`);
    
    return { predicted, pctNum, accountBalance, dayNearValue };
}

const result = debugGoalDataFlow();

console.log('\n🔍 POTENTIAL ISSUES TO CHECK:');
console.log('============================');
console.log('1. Is startingBalance being set correctly when creating goals?');
console.log('2. Is the goal data being saved/loaded properly?');
console.log('3. Is the simulation including custom account projections?');
console.log('4. Are we seeing the right goal in the UI?');

console.log('\n📋 NEXT DEBUGGING STEPS:');
console.log('========================');
console.log('1. Check actual goal data in the running app');
console.log('2. Check if Emergency Fund goal has the right startingBalance');
console.log('3. Verify the goal is being displayed vs the right target');
console.log('4. Check if multiple goals might be conflicting');
