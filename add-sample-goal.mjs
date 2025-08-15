// Script to add a sample Emergency Fund goal for testing
import fetch from 'node-fetch';

async function addSampleGoal() {
    console.log('🔧 Adding Sample Emergency Fund Goal');
    console.log('===================================');
    
    const sampleGoal = {
        id: 'emergency-fund-test',
        name: 'Emergency Fund',
        accountId: 'emergency_funds',
        startingBalance: 3500,
        targetAmount: 16000,
        targetDate: '2026-12-31',
        priority: 1,
        allowBorrowFrom: false
    };
    
    console.log('Sample goal to add:', sampleGoal);
    
    try {
        // First, let's see what goals currently exist
        console.log('\n1. Checking existing goals...');
        const getResponse = await fetch('http://localhost:8787/api/userdata/goals', {
            headers: {
                'Authorization': 'Bearer local-dev-token',
                'Content-Type': 'application/json'
            }
        });
        
        if (getResponse.ok) {
            const existingGoals = await getResponse.json();
            console.log('✅ Existing goals:', existingGoals);
            console.log('Existing goals count:', Array.isArray(existingGoals) ? existingGoals.length : 'Not an array');
            
            // Add our sample goal to the existing goals
            const updatedGoals = Array.isArray(existingGoals) ? [...existingGoals, sampleGoal] : [sampleGoal];
            
            console.log('\n2. Adding Emergency Fund goal...');
            const putResponse = await fetch('http://localhost:8787/api/userdata/goals', {
                method: 'PUT',
                headers: {
                    'Authorization': 'Bearer local-dev-token',
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(updatedGoals)
            });
            
            if (putResponse.ok) {
                console.log('✅ Goal added successfully!');
                
                // Verify by fetching again
                const verifyResponse = await fetch('http://localhost:8787/api/userdata/goals', {
                    headers: {
                        'Authorization': 'Bearer local-dev-token',
                        'Content-Type': 'application/json'
                    }
                });
                
                if (verifyResponse.ok) {
                    const updatedGoalsList = await verifyResponse.json();
                    console.log('✅ Verification - goals now:', updatedGoalsList);
                    
                    const emergencyFund = updatedGoalsList.find(g => g.accountId === 'emergency_funds');
                    if (emergencyFund) {
                        console.log('🎯 Emergency Fund goal found:', emergencyFund);
                        console.log(`Expected progress: ${emergencyFund.startingBalance}/${emergencyFund.targetAmount} = ${Math.round((emergencyFund.startingBalance/emergencyFund.targetAmount)*100)}%`);
                    }
                }
            } else {
                const errorText = await putResponse.text();
                console.log('❌ Failed to add goal:', putResponse.status, errorText);
            }
            
        } else {
            console.log('❌ Failed to get existing goals:', getResponse.status);
        }
        
    } catch (error) {
        console.log('❌ Error:', error.message);
        console.log('Make sure the local server is running at http://localhost:8787');
    }
}

// Check if we're in Node.js environment
if (typeof fetch === 'undefined') {
    console.log('❌ This script needs to run in a Node.js environment with fetch support');
    console.log('Try: node --experimental-fetch add-sample-goal.mjs');
} else {
    addSampleGoal();
}
