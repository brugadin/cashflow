// Check what the local server actually returns for goals
async function checkGoalsAPI() {
    console.log('🔍 Checking Local Server Goals API');
    console.log('==================================');
    
    try {
        const response = await fetch('http://localhost:8787/api/userdata/goals', {
            headers: {
                'Authorization': 'Bearer local-dev-token',
                'Content-Type': 'application/json'
            }
        });
        
        console.log('Response status:', response.status);
        console.log('Response headers:', Object.fromEntries(response.headers.entries()));
        
        if (response.ok) {
            const data = await response.json();
            console.log('✅ Goals API Response:', data);
            console.log('Goals count:', Array.isArray(data) ? data.length : 'Not an array');
            
            if (Array.isArray(data) && data.length > 0) {
                console.log('\n📋 Individual Goals:');
                data.forEach((goal, index) => {
                    console.log(`Goal ${index + 1}:`, goal);
                    if (goal.name?.toLowerCase().includes('emergency')) {
                        console.log('  ⭐ This is the Emergency Fund goal');
                    }
                });
            } else {
                console.log('❌ No goals data or empty array');
            }
        } else {
            const errorText = await response.text();
            console.log('❌ API Error:', response.status, errorText);
        }
    } catch (error) {
        console.log('❌ Network Error:', error.message);
    }
}

// Run the check
checkGoalsAPI();
