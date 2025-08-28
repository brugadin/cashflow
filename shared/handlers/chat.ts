import { ApiRequest, ApiResponse, ApiContext, IDatabase } from '../types'
import OpenAI from 'openai'

export interface ChatMessage {
    role: 'user' | 'assistant';
    content: string;
}

export interface ChatPayload {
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

export interface ChatResponse {
    answer: string;
    confidence: 'high' | 'medium' | 'low';
    sources?: string[];
}

export async function analyzeQuestionWithOpenAI(question: string, payload: ChatPayload, messages: ChatMessage[] = []): Promise<ChatResponse> {
    const apiKey = process.env.OPENAI_API_KEY;
    const model = process.env.OPENAI_MODEL || 'gpt-5';
    
    if (!apiKey) {
        throw new Error('OPENAI_API_KEY environment variable is not set');
    }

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

        const systemPrompt = `You are a knowledgeable financial advisor helping users understand their cashflow data.

IMPORTANT: Today's date is ${today}. Use this as the current date for all analysis and responses.

You have access to the user's financial data including:
- Account balances and projections
- Recent transactions
- Savings goals
- Date ranges for analysis

Provide helpful, accurate responses about their financial situation. Use actual numbers from their data when relevant. Be concise, direct, and professional.

Currency format: use EUR like €1,234.56.

You can answer ANY question about their finances including balances, transactions, goals, spending patterns, income, date queries, and suggestions.

STRICT OUTPUT CONTRACT:
Return ONLY valid JSON matching EXACTLY this shape:
{
    "answer": "plain text response with no markdown",
    "confidence": "high|medium|low",
    "sources": ["Source 1", "Source 2"]
}

Rules for the answer field:
- Plain text only. NO markdown, NO lists, NO tables, NO code fences, NO backticks.
- NO additional JSON, objects, or braces inside the answer.
- NO repeated wrapping of the same JSON.
- Provide a single coherent paragraph unless brevity allows one sentence.

If user asks for a list/table, summarize in plain sentences separated by semicolons.

If unsure, state uncertainty briefly.

Current financial context (do not copy verbatim; extract only needed numbers):
${JSON.stringify(financialContext, null, 2)}
`;

    // Build conversation history
    const conversationHistory: any[] = [
        { role: 'system', content: systemPrompt }
    ];

    // Add previous messages - limit to last 6 messages to avoid token limit
    messages.slice(-6).forEach(msg => {
        conversationHistory.push({ role: msg.role, content: msg.content });
    });

    // Add current question
    conversationHistory.push({ role: 'user', content: question });

    const response = await client.responses.parse({
        model,
        input: conversationHistory,
        max_output_tokens: 800,
        response_format: {
            type: 'json_schema',
            json_schema: {
                name: 'chat_response',
                schema: {
                    type: 'object',
                    properties: {
                        answer: { type: 'string' },
                        confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
                        sources: {
                            type: 'array',
                            items: { type: 'string' }
                        }
                    },
                    required: ['answer', 'confidence', 'sources'],
                    additionalProperties: false
                }
            }
        }
    });

    const parsed = response.output_parsed as ChatResponse | null;
    if (!parsed) {
        throw new Error('OpenAI returned invalid response');
    }

    return parsed;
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
        
        try {
            const response = await analyzeQuestionWithOpenAI(payload.question, payload, payload.messages || []);
            
            return {
                status: 200,
                headers: {
                    'Content-Type': 'application/json'
                },
                body: response
            };
        } catch (openaiError) {
            context.logError('OpenAI API error:', openaiError);
            // Return a proper ChatResponse structure, not an error object
            const errorResponse = {
                answer: 'I apologize, but I\'m currently unable to process your question due to a service issue. Please try again in a moment.',
                confidence: 'low' as const,
                sources: ['System Error']
            };
            return {
                status: 200, // Return 200 so the frontend handles it as a normal chat response
                headers: {
                    'Content-Type': 'application/json'
                },
                body: errorResponse
            };
        }
        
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
