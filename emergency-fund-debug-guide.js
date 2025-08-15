// Browser console instructions and troubleshooting guide
console.log(`
🔍 EMERGENCY FUND TROUBLESHOOTING GUIDE
======================================

The development server is running at http://localhost:5173

STEP 1: Open the app in browser
1. Go to http://localhost:5173
2. Open Developer Tools (F12)
3. Go to Console tab

STEP 2: Navigate to Goals tab
1. Click on the Goals tab in the app
2. Look for debug messages in console starting with "🔍 Emergency Fund Debug:"

STEP 3: Check what you see
If you see debug logs, look for:
- goalName: Should be "Emergency Fund" or similar
- accountId: Should be "emergency_funds" 
- startingBalance: Should be a number (like 2000, 5000, etc.)
- accountBalance: Should match startingBalance for custom goals
- dayNearValue: Will likely be undefined (expected)
- predicted: Should equal startingBalance 
- safeTarget: Should be the target amount
- hasTarget: Should be true

STEP 4: Check the UI display
Look at the Emergency Fund goal card:
- Does it show "€0 / €16,000" (wrong)
- Or does it show "€[amount] / €16,000" (correct)
- What percentage does the progress bar show?

STEP 5: Possible issues to check:
1. GOAL DATA ISSUE: startingBalance might be 0 or null
2. TARGET ISSUE: safeTarget might be 0 
3. UI UPDATE ISSUE: React not re-rendering properly
4. DATA LOADING ISSUE: Goal data not loaded yet

STEP 6: Additional checks:
In browser console, also run:
localStorage.getItem('goals') // Check if goals are stored locally
`);

// Also provide a simple test function
window.debugEmergencyFund = function() {
    console.log('🔍 Manual Emergency Fund Debug Check');
    console.log('===================================');
    
    // This can be run in browser console
    const goalsTab = document.querySelector('[data-testid="goals-tab"]');
    if (goalsTab) {
        console.log('✅ Goals tab found');
        const goalCards = document.querySelectorAll('.rounded-md.border');
        console.log(\`Found \${goalCards.length} goal cards\`);
        
        goalCards.forEach((card, i) => {
            const text = card.textContent;
            if (text.toLowerCase().includes('emergency')) {
                console.log(\`Goal \${i+1} (Emergency): \${text}\`);
            }
        });
    } else {
        console.log('❌ Goals tab not found - make sure you are on Goals tab');
    }
};
