import '../shared/appInsights' // Initialize Application Insights
import { AzureFunction, Context, HttpRequest } from "@azure/functions";
import OpenAI from 'openai';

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

function cleanAnswer(raw: string): string {
    if (!raw) return '';
    let txt = raw.trim();
    if (txt.startsWith('```')) {
        txt = txt.replace(/^```(?:json|JSON)?[\s\r\n]*/,'');
        txt = txt.replace(/```\s*$/,'');
    }
    if (txt.startsWith('(') && txt.includes('"answer"')) {
        txt = txt.slice(1).trim();
    }
    const tryParse = (s: string): any | undefined => { try { return JSON.parse(s); } catch { return undefined; } };
    const extractFromObject = (obj: any, depth = 0): string | undefined => {
        if (!obj || depth > 4) return undefined;
        if (typeof obj === 'string') return obj;
        if (typeof obj === 'object') {
            if (typeof obj.answer === 'string') return obj.answer;
            if (obj.answer) return extractFromObject(obj.answer, depth+1);
        }
        return undefined;
    };
    let parsed = tryParse(txt);
    if (!parsed && txt.includes('"answer"')) {
        if (txt.startsWith('"answer"')) parsed = tryParse('{'+txt+'}');
        if (!parsed && !txt.startsWith('{')) parsed = tryParse('{'+txt.replace(/[,\s]*$/,'')+'}');
        if (!parsed) {
            const m = txt.match(/"answer"\s*:\s*"([\s\S]*?)"\s*(?:,\s*"confidence"|$)/);
            if (m) {
                let val = m[1];
                val = val.replace(/\\n/g,'\n').replace(/\\t/g,'\t').replace(/\\"/g,'"');
                return val.trim();
            }
        }
    }
    const extracted = extractFromObject(parsed);
    if (extracted) return cleanAnswer(extracted);
    if (txt.includes('"answer"')) {
        const inline = txt.replace(/^[{\s]*/,'').replace(/[}\s]*$/,'');
        const afterKey = inline.split(/"answer"\s*:/i)[1];
        if (afterKey) {
            let val = afterKey.replace(/"confidence"[\s\S]*$/,'');
            val = val.replace(/^\s*[=,:]?\s*/,'').replace(/^"/,'');
            val = val.replace(/",?\s*$/,'');
            return val.trim();
        }
    }
    return txt.replace(/^\{+/, '').replace(/\}+$/, '').trim();
}

function stripMarkdown(text: string): string {
    if (!text) return '';
    let t = text;
    t = t.replace(/```[\s\S]*?```/g, m => m.replace(/```[a-zA-Z]*\n?/,'').replace(/```$/,''));
    t = t.replace(/`([^`]+)`/g, '$1');
    t = t.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(/__([^_]+)__/g,'$1').replace(/_([^_]+)_/g,'$1');
    t = t.replace(/^#{1,6}\s+/gm, '');
    t = t.replace(/^\s*[-*+]\s+/gm, '').replace(/^>\s?/gm,'');
    t = t.replace(/^\s*\d+\.\s+/gm,'');
    t = t.replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1');
    t = t.replace(/!\[([^\]]*)\]\([^\)]+\)/g, '$1');
    t = t.replace(/\|/g,' ');
    t = t.replace(/\s+$/gm,'').replace(/\n{3,}/g,'\n\n');
    return t.trim();
}

async function analyzeQuestionWithOpenAI(question: string, payload: ChatPayload, messages: ChatMessage[] = []): Promise<ChatResponse> {
    const apiKey = process.env.OPENAI_API_KEY || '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';
    const model = process.env.OPENAI_MODEL || 'gpt-4o';
    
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

You have access to the user's financial data including accounts, recent transactions, savings goals, projections, and date ranges.

Provide accurate, concise, professional responses using actual numbers from the data.

Use EUR format like €1,234.56.

OUTPUT FORMAT (STRICT): Return ONLY valid JSON:
{
    "answer": "plain text only with no markdown",
    "confidence": "high|medium|low",
    "sources": ["Source 1", "Source 2"]
}

Answer field rules:
- Plain text only (NO markdown, NO bullet points, NO tables, NO code fences, NO backticks).
- No embedded JSON or braces inside the answer value.
- Single paragraph unless naturally a single short sentence.
- Separate list-like items with semicolons if needed.

If uncertain, briefly acknowledge uncertainty.

Current financial context (extract only needed facts, do not repeat verbatim):
${JSON.stringify(financialContext, null, 2)}
`;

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
        throw new Error('OpenAI returned empty response');
    }

    let parsedResponse;
    try {
        // Handle markdown-wrapped JSON (```json ... ```)
        let jsonContent = content.trim();
        if (jsonContent.startsWith('```json') && jsonContent.endsWith('```')) {
            jsonContent = jsonContent.slice(7, -3).trim(); // Remove ```json and ```
        } else if (jsonContent.startsWith('```') && jsonContent.endsWith('```')) {
            jsonContent = jsonContent.slice(3, -3).trim(); // Remove generic ``` wrappers
        }
        
        parsedResponse = JSON.parse(jsonContent);
        
        // Ensure we have the required fields and extract just the answer
        if (!parsedResponse.answer) {
            parsedResponse = {
                answer: jsonContent,
                confidence: 'medium',
                sources: ['AI Analysis']
            };
        }
        
        // Recursively extract answer if it's nested JSON
        let finalAnswer = parsedResponse.answer;
        let maxDepth = 3; // Prevent infinite loops
        while (typeof finalAnswer === 'string' && maxDepth > 0) {
            try {
                const nestedJson = JSON.parse(finalAnswer);
                if (nestedJson.answer && typeof nestedJson.answer === 'string') {
                    finalAnswer = nestedJson.answer;
                    maxDepth--;
                } else {
                    break; // Not a nested answer structure
                }
            } catch (e) {
                break; // Not JSON, use current value
            }
        }
        
        parsedResponse.answer = finalAnswer;
        
    } catch (parseError) {
        console.error('Failed to parse OpenAI JSON response:', parseError);
        // If JSON parsing fails, create a structured response
        parsedResponse = {
            answer: content,
            confidence: 'medium',
            sources: ['AI Analysis']
        };
    }

    // Ensure answer is always a string, never a JSON object
    const finalResponse = {
        answer: stripMarkdown(cleanAnswer(typeof parsedResponse.answer === 'string' ? parsedResponse.answer : JSON.stringify(parsedResponse.answer))),
        confidence: parsedResponse.confidence || 'medium',
        sources: parsedResponse.sources || ['AI Analysis']
    };

    return finalResponse;
}

const httpTrigger: AzureFunction = async (context: Context, req: HttpRequest): Promise<void> => {
    context.log('Chat API called');
    
    try {
        if (req.method !== 'POST') {
            context.res = {
                status: 405,
                body: { error: 'Method not allowed' }
            };
            return;
        }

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
        
        try {
            const response = await analyzeQuestionWithOpenAI(payload.question, payload, payload.messages || []);
            
            context.res = {
                status: 200,
                headers: {
                    'Content-Type': 'application/json'
                },
                body: response
            };
        } catch (openaiError) {
            context.log.error('OpenAI API error:', openaiError);
            // Return a proper ChatResponse structure, not an error object
            const errorResponse = {
                answer: 'I apologize, but I\'m currently unable to process your question due to a service issue. Please try again in a moment.',
                confidence: 'low' as const,
                sources: ['System Error']
            };
            context.res = {
                status: 200, // Return 200 so the frontend handles it as a normal chat response
                headers: {
                    'Content-Type': 'application/json'
                },
                body: errorResponse
            };
        }
        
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
