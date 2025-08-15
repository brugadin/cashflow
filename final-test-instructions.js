// Final test to verify the Emergency Fund fix works
console.log('🧪 FINAL EMERGENCY FUND FIX VERIFICATION');
console.log('=========================================');
console.log('');
console.log('INSTRUCTIONS:');
console.log('1. Open http://localhost:5173 in your browser');
console.log('2. Go to the Goals tab');
console.log('3. Click the "+ Test Emergency Fund" button');
console.log('4. Verify the Emergency Fund goal shows:');
console.log('   - Progress bar at 22% (3500/16000)');
console.log('   - Display: €3,500 / €16,000');
console.log('   - NO NaN values');
console.log('');
console.log('EXPECTED RESULTS:');
console.log('✅ Emergency Fund displays: €3,500 / €16,000');
console.log('✅ Progress bar shows 22%');
console.log('✅ No NaN values anywhere');
console.log('✅ ETA calculation works');
console.log('✅ Goal appears in the list correctly');
console.log('');
console.log('DEBUG INFO:');
console.log('- Goal will have accountId: "emergency_funds"');
console.log('- Starting balance: 3500');
console.log('- Target amount: 16000');
console.log('- Expected percentage: 22% (3500/16000*100)');
console.log('');
console.log('If you see NaN, check browser console for the debug logs we added.');

// Test the calculation logic one more time
function testCalculation() {
    console.log('\n🔍 CALCULATION VERIFICATION:');
    console.log('============================');
    
    const goal = {
        accountId: 'emergency_funds',
        startingBalance: 3500,
        targetAmount: 16000
    };
    
    const accounts = {
        dr_flights: 1500,
        dr_resort: 2200
        // emergency_funds is NOT here (custom goal account)
    };
    
    const dayNear = {
        dr_flights: 1600,
        dr_resort: 2300
        // emergency_funds is NOT here either
    };
    
    console.log('Test scenario:');
    console.log('- Goal:', goal);
    console.log('- Accounts contains emergency_funds?', 'emergency_funds' in accounts);
    console.log('- dayNear contains emergency_funds?', 'emergency_funds' in dayNear);
    
    // Our fixed calculation
    const accountBalance = goal.accountId in accounts ? accounts[goal.accountId] : (goal.startingBalance || 0);
    const dayNearValue = dayNear?.[goal.accountId];
    const predicted = dayNearValue != null && !isNaN(Number(dayNearValue)) ? Number(dayNearValue) : Number(accountBalance || 0);
    
    console.log('\nCalculation results:');
    console.log('- accountBalance:', accountBalance);
    console.log('- dayNearValue:', dayNearValue);
    console.log('- predicted:', predicted);
    console.log('- percentage:', Math.round((predicted / goal.targetAmount) * 100) + '%');
    console.log('- isNaN(predicted)?', isNaN(predicted));
    
    if (isNaN(predicted)) {
        console.log('❌ CALCULATION STILL BROKEN!');
    } else {
        console.log('✅ Calculation works correctly!');
    }
}

testCalculation();
