// Debug script to test chat request and see debug output
async function testChatRequest() {
    const response = await fetch('http://localhost:8787/api/chat', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-ms-client-principal-name': 'local-dev-user'
        },
        body: JSON.stringify({
            question: "What's the balance of my Personal account?",
            history: [],
            context: {
                accounts: [
                    {
                        name: "Personal",
                        balance: -971.37,
                        currency: "EUR"
                    },
                    {
                        name: "Savings", 
                        balance: 5000.00,
                        currency: "EUR"
                    }
                ],
                totalBalance: 4028.63,
                goals: [],
                transactions: []
            }
        })
    });

    const result = await response.json();
    console.log('Chat response:', result);
}

testChatRequest().catch(console.error);
