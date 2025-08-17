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
    const apiKey = process.env.OPENAI_API_KEY;
    const model = process.env.OPENAI_MODEL || 'gpt-4o';
    
    if (!apiKey) {
        throw new Error('OPENAI_API_KEY environment variable is not set');
    }

    try {
        const client = new OpenAI({ apiKey });

        // Create financial context from payload data
        const today = new Date().toISOString().split('T')[0];
        console.log('=== SERVER DATE DEBUG ===');
        console.log('Today calculated by server:', today);
        console.log('First account projection sample:', payload.accounts[0]?.projectedBalances?.slice(35, 40) || 'No projection data');
        console.log('==========================');
        
        const financialContext = {
            dateRange: payload.dateRange,
            currentBalances: payload.accounts.map(account => {
                // Find today's balance, fallback to latest or starting
                const todayBalance = account.projectedBalances.find(day => day.day === today);
                const latest = account.projectedBalances[account.projectedBalances.length - 1];
                const balance = todayBalance?.balance ?? latest?.balance ?? account.startingBalance;
                const idealBalance = todayBalance?.idealBalance ?? latest?.idealBalance ?? 0;
                
                console.log(`Account ${account.accountName}: searching for ${today}`);
                console.log(`  - Found today's data:`, !!todayBalance, todayBalance ? `balance=${todayBalance.balance}` : 'NOT FOUND');
                console.log(`  - Latest data: ${latest?.day}, balance=${latest?.balance}`);
                console.log(`  - Final balance chosen: ${balance}`);
                
                return {
                    accountName: account.accountName,
                    balance: balance,
                    idealBalance: idealBalance
                };
            }),
            recentTransactions: payload.accounts.flatMap(account =>
                account.projectedBalances.flatMap(day =>
                    day.transactions.map(tx => ({
                        date: day.day,
                        account: account.accountName,
                        amount: tx.amount,
                        description: tx.description
                    }))
                )
            ).slice(0, 20), // Limit to 20 most recent
            goals: payload.goals.map(goal => ({
                name: goal.goalName,
                target: goal.goalAmount,
                saved: goal.goalSavedAmount,
                progress: ((goal.goalSavedAmount / goal.goalAmount) * 100).toFixed(1) + '%'
            })),
            totalBalance: payload.accounts.reduce((sum, account) => {
                // Find today's balance, fallback to latest or starting
                const todayBalance = account.projectedBalances.find(day => day.day === today);
                const latest = account.projectedBalances[account.projectedBalances.length - 1];
                const balance = todayBalance?.balance ?? latest?.balance ?? account.startingBalance;
                return sum + balance;
            }, 0)
        };

        // Debug logging
        console.log('=== FINANCIAL CONTEXT DEBUG ===');
        console.log('Current Balances:', JSON.stringify(financialContext.currentBalances, null, 2));
        console.log('Total Balance:', financialContext.totalBalance);
        console.log('================================');

        const systemPrompt = `You are a knowledgeable financial advisor helping users understand their cashflow data. 

Today's actual date is ${today} (August 17, 2025).

You have access to the user's financial data including:
- Account balances and projections
- Recent transactions  
- Savings goals
- Date ranges for analysis

IMPORTANT: When users ask about "current balance" or "my balance" or "today", you should ONLY use the data provided in the financialContext.currentBalances array. These are the correct current balances as of today (${today}).

When users ask "What day is it today?" or similar date questions, respond that today is ${today} (August 17, 2025).

DO NOT calculate balances yourself or look at individual transactions. The currentBalances data is already calculated and accurate.

For currency amounts, use EUR formatting like €1,234.56.

When analyzing spending or income, categorize transactions meaningfully and provide insights.

You must respond with ONLY valid JSON in this exact format:
{
  "answer": "Your detailed response here with specific financial information from the currentBalances data",
  "confidence": "high|medium|low", 
  "sources": ["Source 1", "Source 2"]
}

Current financial context (use this data exactly as provided):
${JSON.stringify(financialContext, null, 2)}

CRITICAL: The currentBalances array contains the accurate balances for TODAY (${today}). Use these exact values when answering balance questions. Today's date is ${today}, not any other date that might appear in the projection data.`;

        // Build conversation history
        const conversationHistory: OpenAI.Chat.ChatCompletionMessageParam[] = [
            { role: 'system', content: systemPrompt }
        ];

        // Add previous messages (limit to last 6 for context)
        const recentMessages = messages.slice(-6);
        recentMessages.forEach(msg => {
            conversationHistory.push({
                role: msg.role,
                content: msg.content
            });
        });

        // Add current question
        conversationHistory.push({
            role: 'user',
            content: question
        });

        const completion = await client.chat.completions.create({
            model: model,
            messages: conversationHistory,
            max_completion_tokens: 500
        });

        const responseContent = completion.choices[0]?.message?.content;
        if (!responseContent) {
            throw new Error('Empty response from OpenAI');
        }

        // Parse JSON response
        try {
            const parsedResponse = JSON.parse(responseContent);
            return {
                answer: parsedResponse.answer,
                confidence: parsedResponse.confidence || 'medium',
                sources: parsedResponse.sources || ['AI Analysis']
            };
        } catch (parseError) {
            // If JSON parsing fails, use the raw response
            return {
                answer: responseContent,
                confidence: 'medium',
                sources: ['AI Analysis']
            };
        }

    } catch (error) {
        console.error('OpenAI API error:', error);
        // Fallback to rule-based analysis
        return analyzeQuestionFallback(question, payload);
    }
}

function analyzeQuestionFallback(question: string, payload: ChatPayload): ChatResponse {
    const lowerQuestion = question.toLowerCase();
    
    // Current balance questions
    if (lowerQuestion.includes('current balance') || lowerQuestion.includes('balance now')) {
        const today = new Date().toISOString().split('T')[0];
        const latestBalances = payload.accounts.map(account => {
            // Find today's balance, fallback to latest or starting
            const todayBalance = account.projectedBalances.find(day => day.day === today);
            const latest = account.projectedBalances[account.projectedBalances.length - 1];
            const balance = todayBalance?.balance ?? latest?.balance ?? account.startingBalance;
            return `${account.accountName}: ${formatCurrency(balance)}`;
        });
        
        return {
            answer: `Your current account balances are:\n${latestBalances.join('\n')}`,
            confidence: 'high',
            sources: ['Account projections']
        };
    }
    
    // Account-specific balance questions
    const personalMatch = lowerQuestion.match(/balance.*personal|personal.*balance/);
    if (personalMatch) {
        const personalAccount = payload.accounts.find(acc => 
            acc.accountName.toLowerCase().includes('personal')
        );
        
        if (personalAccount) {
            const today = new Date().toISOString().split('T')[0];
            // Find today's balance, fallback to latest or starting
            const todayBalance = personalAccount.projectedBalances.find(day => day.day === today);
            const latest = personalAccount.projectedBalances[personalAccount.projectedBalances.length - 1];
            const balance = todayBalance?.balance ?? latest?.balance ?? personalAccount.startingBalance;
            
            return {
                answer: `Your Personal account balance is ${formatCurrency(balance)}.`,
                confidence: 'high',
                sources: ['Account data']
            };
        }
    }
    
    // Goal questions
    if (lowerQuestion.includes('goal') || lowerQuestion.includes('saving')) {
        if (payload.goals.length === 0) {
            return {
                answer: "You don't have any savings goals set up yet. Consider setting up some goals to track your progress!",
                confidence: 'high',
                sources: ['Goals data']
            };
        }
        
        const goalSummary = payload.goals.map(goal => {
            const progress = ((goal.goalSavedAmount / goal.goalAmount) * 100).toFixed(1);
            return `• ${goal.goalName}: ${formatCurrency(goal.goalSavedAmount)} / ${formatCurrency(goal.goalAmount)} (${progress}%)`;
        }).join('\n');
        
        return {
            answer: `Your savings goals:\n${goalSummary}`,
            confidence: 'high',
            sources: ['Goals tracking']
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
