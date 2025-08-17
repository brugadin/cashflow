import '../shared/appInsights' // Initialize Application Insights
import { AzureFunction, Context, HttpRequest } from "@azure/functions";

interface ChatPayload {
    question: string;
    dateRange: {
        start: string;
        end: string;
    };
    accounts: Array<{
        accountName: string;
        startingBalance: number;
        projectedBalances: Array<{
            day: string;
            balance: number;
            idealBalance: number;
            transactions: Array<{
                amount: number;
                description: string;
            }>;
        }>;
    }>;
    goals: Array<{
        goalName: string;
        goalAmount: number;
        goalSavedAmount: number;
    }>;
}

interface ChatResponse {
    answer: string;
    confidence: 'high' | 'medium' | 'low';
    sources?: string[];
}

function formatCurrency(amount: number): string {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'EUR'
    }).format(amount);
}

function analyzeQuestion(question: string, payload: ChatPayload): ChatResponse {
    const lowerQuestion = question.toLowerCase();
    
    // Current balance questions
    if (lowerQuestion.includes('current balance') || lowerQuestion.includes('balance now')) {
        const latestBalances = payload.accounts.map(account => {
            const latest = account.projectedBalances[account.projectedBalances.length - 1];
            return `${account.accountName}: ${formatCurrency(latest?.balance || account.startingBalance)}`;
        });
        
        return {
            answer: `Your current account balances are:\n${latestBalances.join('\n')}`,
            confidence: 'high',
            sources: ['Account projections']
        };
    }
    
    // Transaction history questions
    if (lowerQuestion.includes('transaction') && (lowerQuestion.includes('month') || lowerQuestion.includes('week'))) {
        let allTransactions: Array<{account: string, day: string, amount: number, description: string}> = [];
        
        payload.accounts.forEach(account => {
            account.projectedBalances.forEach(day => {
                day.transactions.forEach(tx => {
                    allTransactions.push({
                        account: account.accountName,
                        day: day.day,
                        amount: tx.amount,
                        description: tx.description
                    });
                });
            });
        });
        
        // Filter by date range if specified
        const startDate = new Date(payload.dateRange.start);
        const endDate = new Date(payload.dateRange.end);
        
        const filteredTransactions = allTransactions.filter(tx => {
            const txDate = new Date(tx.day);
            return txDate >= startDate && txDate <= endDate;
        });
        
        if (filteredTransactions.length === 0) {
            return {
                answer: `No transactions found in the selected period (${payload.dateRange.start} to ${payload.dateRange.end}).`,
                confidence: 'high'
            };
        }
        
        const transactionList = filteredTransactions
            .slice(0, 10) // Limit to 10 most recent
            .map(tx => `${tx.day}: ${tx.description} ${formatCurrency(tx.amount)} (${tx.account})`)
            .join('\n');
            
        return {
            answer: `Here are your recent transactions:\n${transactionList}${filteredTransactions.length > 10 ? '\n... and more' : ''}`,
            confidence: 'high',
            sources: ['Transaction history']
        };
    }
    
    // Goal progress questions
    if (lowerQuestion.includes('goal') || lowerQuestion.includes('saving')) {
        if (payload.goals.length === 0) {
            return {
                answer: "You don't have any goals set up yet. You can create goals in the Goals tab to track your savings progress.",
                confidence: 'high'
            };
        }
        
        const goalSummary = payload.goals.map(goal => {
            const progress = (goal.goalSavedAmount / goal.goalAmount) * 100;
            return `${goal.goalName}: ${formatCurrency(goal.goalSavedAmount)} of ${formatCurrency(goal.goalAmount)} (${progress.toFixed(1)}% complete)`;
        }).join('\n');
        
        return {
            answer: `Here's your goal progress:\n${goalSummary}`,
            confidence: 'high',
            sources: ['Goals tracking']
        };
    }
    
    // Account-specific questions
    const accountNames = payload.accounts.map(a => a.accountName.toLowerCase());
    const mentionedAccount = accountNames.find(name => lowerQuestion.includes(name));
    
    if (mentionedAccount) {
        const account = payload.accounts.find(a => a.accountName.toLowerCase() === mentionedAccount);
        if (account) {
            const latest = account.projectedBalances[account.projectedBalances.length - 1];
            const recentTransactions = account.projectedBalances
                .slice(-7) // Last 7 days
                .flatMap(day => 
                    day.transactions.map(tx => `${day.day}: ${tx.description} ${formatCurrency(tx.amount)}`)
                )
                .slice(0, 5);
                
            let answer = `${account.accountName} account:\n`;
            answer += `Current balance: ${formatCurrency(latest?.balance || account.startingBalance)}\n`;
            
            if (recentTransactions.length > 0) {
                answer += `\nRecent transactions:\n${recentTransactions.join('\n')}`;
            }
            
            return {
                answer,
                confidence: 'high',
                sources: [`${account.accountName} account data`]
            };
        }
    }
    
    // Spending analysis
    if (lowerQuestion.includes('spend') || lowerQuestion.includes('expense')) {
        let totalExpenses = 0;
        let expenseTransactions: string[] = [];
        
        payload.accounts.forEach(account => {
            account.projectedBalances.forEach(day => {
                day.transactions.forEach(tx => {
                    if (tx.amount < 0) { // Negative amounts are expenses
                        totalExpenses += Math.abs(tx.amount);
                        expenseTransactions.push(`${day.day}: ${tx.description} ${formatCurrency(Math.abs(tx.amount))}`);
                    }
                });
            });
        });
        
        const topExpenses = expenseTransactions
            .slice(0, 8)
            .join('\n');
            
        return {
            answer: `Your spending analysis:\nTotal expenses: ${formatCurrency(totalExpenses)}\n\nTop expenses:\n${topExpenses}`,
            confidence: 'medium',
            sources: ['Transaction analysis']
        };
    }
    
    // Income analysis
    if (lowerQuestion.includes('income') || lowerQuestion.includes('earn')) {
        let totalIncome = 0;
        let incomeTransactions: string[] = [];
        
        payload.accounts.forEach(account => {
            account.projectedBalances.forEach(day => {
                day.transactions.forEach(tx => {
                    if (tx.amount > 0) { // Positive amounts are income
                        totalIncome += tx.amount;
                        incomeTransactions.push(`${day.day}: ${tx.description} ${formatCurrency(tx.amount)}`);
                    }
                });
            });
        });
        
        const topIncome = incomeTransactions
            .slice(0, 5)
            .join('\n');
            
        return {
            answer: `Your income analysis:\nTotal income: ${formatCurrency(totalIncome)}\n\nIncome sources:\n${topIncome}`,
            confidence: 'medium',
            sources: ['Income analysis']
        };
    }
    
    // Default fallback
    return {
        answer: "I can help you with questions about:\n• Current account balances\n• Recent transactions\n• Goal progress\n• Spending analysis\n• Income tracking\n• Specific account details\n\nTry asking something like 'What's my current balance?' or 'Show me my recent transactions'.",
        confidence: 'low'
    };
}

const httpTrigger: AzureFunction = async (context: Context, req: HttpRequest): Promise<void> => {
    context.log('Chat API called');
    
    try {
        if (!req.body) {
            context.res = {
                status: 400,
                body: { error: 'Request body is required' }
            };
            return;
        }
        
        const payload = req.body as ChatPayload;
        
        if (!payload.question) {
            context.res = {
                status: 400,
                body: { error: 'Question is required' }
            };
            return;
        }
        
        context.log(`Processing question: ${payload.question}`);
        
        const response = analyzeQuestion(payload.question, payload);
        
        context.res = {
            status: 200,
            headers: {
                'Content-Type': 'application/json'
            },
            body: response
        };
        
    } catch (error) {
        context.log.error('Chat API error:', error);
        context.res = {
            status: 500,
            body: { 
                error: 'Internal server error',
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
};

export default httpTrigger;
