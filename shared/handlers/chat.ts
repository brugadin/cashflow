import { ApiRequest, ApiResponse, ApiContext, IDatabase } from '../types'
import OpenAI from 'openai'

interface ChatMessage {
    role: 'user' | 'assistant';
    content: string;
}

interface ChatPayload {
    question: string;
    messages?: ChatMessage[];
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

async function analyzeQuestionWithOpenAI(question: string, payload: ChatPayload, messages: ChatMessage[] = []): Promise<ChatResponse> {
    const apiKey = process.env.OPENAI_API_KEY || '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';
    const model = process.env.OPENAI_MODEL || 'gpt-4o';
    
    if (!apiKey) {
        throw new Error('OPENAI_API_KEY environment variable is not set');
    }
    
    if (!apiKey) {
        return analyzeQuestionFallback(question, payload);
    }

    try {
        const client = new OpenAI({ apiKey });

        // Create financial context
        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
        const financialContext = {
            currentDate: today,
            dateRange: payload.dateRange,
            currentBalances: payload.accounts.map(account => {
                // Find today's balance or the most recent available balance
                const todayBalance = account.projectedBalances.find(day => day.day === today);
                const latest = account.projectedBalances[account.projectedBalances.length - 1];
                const currentBalance = todayBalance?.balance || latest?.balance || account.startingBalance;
                
                return {
                    account: account.accountName,
                    balance: currentBalance
                };
            }),
            recentTransactions: payload.accounts.flatMap(account => 
                account.projectedBalances
                    .slice(-7) // Last 7 days
                    .flatMap(day => 
                        day.transactions.map(tx => ({
                            date: day.day,
                            account: account.accountName,
                            amount: tx.amount,
                            description: tx.description
                        }))
                    )
            ),
            goals: payload.goals.map(goal => ({
                name: goal.goalName,
                target: goal.goalAmount,
                saved: goal.goalSavedAmount,
                progress: ((goal.goalSavedAmount / goal.goalAmount) * 100).toFixed(1) + '%'
            })),
            totalBalance: payload.accounts.reduce((sum, account) => {
                // Find today's balance or the most recent available balance
                const todayBalance = account.projectedBalances.find(day => day.day === today);
                const latest = account.projectedBalances[account.projectedBalances.length - 1];
                const currentBalance = todayBalance?.balance || latest?.balance || account.startingBalance;
                return sum + currentBalance;
            }, 0)
        };

        // Debug logging
        console.log('=== FINANCIAL CONTEXT DEBUG ===');
        console.log('Current Date:', today);
        console.log('Date Range:', financialContext.dateRange);
        console.log('Current Balances:', JSON.stringify(financialContext.currentBalances, null, 2));
        console.log('Total Balance:', financialContext.totalBalance);
        console.log('================================');

        const systemPrompt = `You are a knowledgeable financial advisor helping users understand their cashflow data. 

IMPORTANT: Today's date is ${today}. Use this as the current date for all analysis and responses.

You have access to the user's financial data including:
- Account balances and projections
- Recent transactions
- Savings goals
- Date ranges for analysis

Provide helpful, accurate responses about their financial situation. Use actual numbers from their data when relevant. Be conversational but professional.

For currency amounts, use EUR formatting like €1,234.56.

When analyzing spending or income, categorize transactions meaningfully and provide insights.

You must respond with ONLY valid JSON in this exact format:
{
  "answer": "Your detailed response here with specific financial information",
  "confidence": "high|medium|low",
  "sources": ["Source 1", "Source 2"]
}

Current financial context:
${JSON.stringify(financialContext, null, 2)}`;

        // Build conversation history
        const conversationHistory: OpenAI.Chat.ChatCompletionMessageParam[] = [
            { role: 'system', content: systemPrompt }
        ];

        // Add previous messages - limit to last 6 messages to avoid token limit
        messages.slice(-6).forEach(msg => {
            conversationHistory.push({ role: msg.role, content: msg.content });
        });

        // Add current question
        conversationHistory.push({ role: 'user', content: question });

        const response = await client.chat.completions.create({
            model: model,
            messages: conversationHistory,
            max_completion_tokens: 800,
            response_format: { type: 'json_object' }
        });

        const content = response.choices?.[0]?.message?.content;
        if (!content || content.trim().length === 0) {
            console.warn('Empty or null response from OpenAI, using fallback');
            return analyzeQuestionFallback(question, payload);
        }

        console.log('Raw OpenAI response:', content);

        let parsedResponse;
        try {
            // Handle markdown-wrapped JSON (```json ... ```)
            let jsonContent = content.trim();
            if (jsonContent.startsWith('```json') && jsonContent.endsWith('```')) {
                jsonContent = jsonContent.slice(7, -3).trim(); // Remove ```json and ```
                console.log('Detected markdown-wrapped JSON, extracted:', jsonContent);
            } else if (jsonContent.startsWith('```') && jsonContent.endsWith('```')) {
                jsonContent = jsonContent.slice(3, -3).trim(); // Remove generic ``` wrappers
                console.log('Detected markdown-wrapped content, extracted:', jsonContent);
            }
            
            parsedResponse = JSON.parse(jsonContent);
            console.log('Parsed OpenAI response:', parsedResponse);
            
            // Ensure we have the required fields
            if (!parsedResponse.answer) {
                console.warn('OpenAI response missing answer field, using raw content');
                parsedResponse = {
                    answer: jsonContent,
                    confidence: 'medium',
                    sources: ['AI Analysis']
                };
            }
        } catch (parseError) {
            console.error('Failed to parse OpenAI JSON response:', parseError);
            console.log('Failed content was:', content);
            // If JSON parsing fails, create a structured response
            parsedResponse = {
                answer: content,
                confidence: 'medium',
                sources: ['AI Analysis']
            };
        }

        const finalResponse = {
            answer: parsedResponse.answer,
            confidence: parsedResponse.confidence || 'medium',
            sources: parsedResponse.sources || ['AI Analysis']
        };

        console.log('Final response being returned:', finalResponse);
        return finalResponse;

    } catch (error) {
        console.error('OpenAI API error:', error);
        // Fallback to rule-based analysis
        return analyzeQuestionFallback(question, payload);
    }
}

function analyzeQuestionFallback(question: string, payload: ChatPayload): ChatResponse {
    const lowerQuestion = question.toLowerCase();
    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
    
    // Current balance questions
    if (lowerQuestion.includes('current balance') || lowerQuestion.includes('balance now')) {
        const latestBalances = payload.accounts.map(account => {
            // Find today's balance or the most recent available balance
            const todayBalance = account.projectedBalances.find(day => day.day === today);
            const latest = account.projectedBalances[account.projectedBalances.length - 1];
            const currentBalance = todayBalance?.balance || latest?.balance || account.startingBalance;
            
            return `${account.accountName}: ${formatCurrency(currentBalance)}`;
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
    
    // Date/time questions
    if (lowerQuestion.includes('today') || lowerQuestion.includes('date') || lowerQuestion.includes('day is it')) {
        return {
            answer: `Today's date is ${today}.`,
            confidence: 'high',
            sources: ['Current date']
        };
    }
    
    // Default fallback
    return {
        answer: "I can help you with questions about:\n• Current account balances\n• Recent transactions\n• Goal progress\n• Spending analysis\n• Income tracking\n• Specific account details\n\nTry asking something like 'What's my current balance?' or 'Show me my recent transactions'.",
        confidence: 'low'
    };
}

export async function handleChatRequest(
    db: IDatabase,
    req: ApiRequest,
    context: ApiContext
): Promise<ApiResponse> {
    context.log('Chat request received');
    
    try {
        if (req.method !== 'POST') {
            return {
                status: 405,
                body: { error: 'Method not allowed' }
            };
        }

        if (!req.body) {
            return {
                status: 400,
                body: { error: 'Request body is required' }
            };
        }
        
        const payload = req.body as ChatPayload;
        
        if (!payload.question) {
            return {
                status: 400,
                body: { error: 'Question is required' }
            };
        }
        
        context.log(`Processing question: ${payload.question}`);
        
        const response = await analyzeQuestionWithOpenAI(payload.question, payload, payload.messages || []);
        
        return {
            status: 200,
            headers: {
                'Content-Type': 'application/json'
            },
            body: response
        };
        
    } catch (error) {
        context.logError('Chat handler error:', error);
        return {
            status: 500,
            body: { 
                error: 'Internal server error',
                details: error instanceof Error ? error.message : String(error)
            }
        };
    }
}
