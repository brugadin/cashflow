// Script to fetch and inspect actual goal data from the running local server
import fetch from 'node-fetch';

async function inspectLiveGoalData() {
    console.log('🔍 Inspecting Live Goal Data from Local Server');
    console.log('=============================================');
    
    try {
        console.log('\n1. Fetching goals data...');
        const goalsResponse = await fetch('http://localhost:8787/api/userdata/goals', {
            headers: {
                'Authorization': 'Bearer local-dev-token'
            }
        });
        
        if (!goalsResponse.ok) {
            console.log('❌ Failed to fetch goals:', goalsResponse.status, goalsResponse.statusText);
            return;
        }
        
        const goalsData = await goalsResponse.json();
        console.log('✅ Goals data received:', goalsData);
        
        if (goalsData && goalsData.length > 0) {
            console.log('\n📋 INDIVIDUAL GOALS:');
            goalsData.forEach((goal, index) => {
                console.log(`\nGoal ${index + 1}:`);
                console.log(`  Name: ${goal.name}`);
                console.log(`  ID: ${goal.id}`);
                console.log(`  Account ID: ${goal.accountId}`);
                console.log(`  Starting Balance: ${goal.startingBalance} (type: ${typeof goal.startingBalance})`);
                console.log(`  Target: ${goal.targetAmount}`);
                console.log(`  Target Date: ${goal.targetDate}`);
                
                // Check for Emergency Fund specifically
                if (goal.name?.toLowerCase().includes('emergency') || goal.accountId === 'emergency_funds') {
                    console.log('  🎯 THIS IS THE EMERGENCY FUND GOAL');
                    console.log(`  Expected progress: ${goal.startingBalance}/${goal.targetAmount} = ${Math.round((goal.startingBalance/goal.targetAmount)*100)}%`);
                }
            });
        } else {
            console.log('❌ No goals found in data');
        }
        
        console.log('\n2. Fetching accounts data...');
        const accountsResponse = await fetch('http://localhost:8787/api/userdata/accounts', {
            headers: {
                'Authorization': 'Bearer local-dev-token'
            }
        });
        
        if (accountsResponse.ok) {
            const accountsData = await accountsResponse.json();
            console.log('✅ Accounts data received');
            console.log('Available accounts:', Object.keys(accountsData || {}));
            
            if (accountsData && accountsData.emergency_funds !== undefined) {
                console.log(`🏦 emergency_funds account value: ${accountsData.emergency_funds}`);
            } else {
                console.log('❌ emergency_funds NOT found in accounts (expected for custom goals)');
            }
        }
        
    } catch (error) {
        console.log('❌ Error fetching data:', error.message);
        console.log('\n💡 Make sure the local development server is running:');
        console.log('   npm run dev:local');
        console.log('   Server should be at http://localhost:8787');
    }
}

// Check if node-fetch is available, if not suggest installation
try {
    await inspectLiveGoalData();
} catch (error) {
    if (error.message.includes('node-fetch')) {
        console.log('❌ node-fetch not found. Using native fetch...');
        
        // Fallback to console instructions
        console.log('🔍 Manual Check Instructions:');
        console.log('============================');
        console.log('1. Open browser developer tools');
        console.log('2. Go to Network tab');
        console.log('3. Refresh the Goals tab in the app');
        console.log('4. Look for API calls to:');
        console.log('   - /api/userdata/goals');
        console.log('   - /api/userdata/accounts');
        console.log('5. Inspect the response data');
        console.log('');
        console.log('Or check the browser console for goal calculation logs');
    } else {
        console.log('❌ Error:', error.message);
    }
}
