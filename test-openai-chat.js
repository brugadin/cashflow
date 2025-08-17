// Quick test script for OpenAI chat integration
const testPayload = {
    question: "What's my current balance?",
    messages: [],
    dateRange: {
        start: "2025-08-17",
        end: "2025-11-17"
    },
    accounts: [
        {
            accountName: "Personal",
            startingBalance: 1500.00,
            projectedBalances: [
                {
                    day: "2025-08-17",
                    balance: 1500.00,
                    idealBalance: 1500.00,
                    transactions: [
                        {
                            amount: -45.50,
                            description: "Groceries - Tesco"
                        },
                        {
                            amount: 2500.00,
                            description: "Salary deposit"
                        }
                    ]
                }
            ]
        },
        {
            accountName: "Shared",
            startingBalance: 800.00,
            projectedBalances: [
                {
                    day: "2025-08-17",
                    balance: 800.00,
                    idealBalance: 800.00,
                    transactions: [
                        {
                            amount: -120.00,
                            description: "Utilities bill"
                        }
                    ]
                }
            ]
        }
    ],
    goals: [
        {
            goalName: "Emergency Fund",
            goalAmount: 5000.00,
            goalSavedAmount: 2800.00
        }
    ]
};

async function testChat() {
    try {
        console.log('Testing OpenAI Chat Integration...');
        
        const response = await fetch('http://localhost:8787/api/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(testPayload)
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();
        console.log('\n=== Chat Response ===');
        console.log('Answer:', data.answer);
        console.log('Confidence:', data.confidence);
        console.log('Sources:', data.sources);
        console.log('\n=== Test Complete ===');
        
        return data;
    } catch (error) {
        console.error('Chat API test failed:', error);
        return null;
    }
}

// Export for use in Node.js or run directly
if (typeof module !== 'undefined' && module.exports) {
    module.exports = testChat;
} else {
    testChat();
}
