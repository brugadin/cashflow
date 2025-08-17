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

// Robust sanitizer to eliminate recurring embedded JSON / code fences inside the answer string
function cleanAnswer(raw: string): string {
    if (!raw) return '';
    let txt = raw.trim();
    // Remove surrounding markdown code fences ```json / ```
    if (txt.startsWith('```')) {
        txt = txt.replace(/^```(?:json|JSON)?[\s\r\n]*/,'');
        // remove closing fence at end
        txt = txt.replace(/```\s*$/,'');
    }
    // Strip stray wrapping parentheses sometimes appearing after ```json(
    if (txt.startsWith('(') && txt.includes('"answer"')) {
        txt = txt.slice(1).trim();
    }
    // If it's an entire JSON object try parse & extract answer recursively
    const tryParse = (s: string): any | undefined => { try { return JSON.parse(s); } catch { return undefined; } };
    const extractFromObject = (obj: any, depth = 0): string | undefined => {
        if (!obj || depth > 4) return undefined;
        if (typeof obj === 'string') return obj;
        if (typeof obj === 'object') {
            if (typeof obj.answer === 'string') return obj.answer;
            // Sometimes answer itself nested object -> dive
            if (obj.answer) return extractFromObject(obj.answer, depth+1);
        }
        return undefined;
    };
    // Direct JSON parse
    let parsed = tryParse(txt);
    if (!parsed && txt.includes('"answer"')) {
        // Attempt to reconstruct malformed JSON missing braces
        // If it starts with '"answer"' add braces
        if (txt.startsWith('"answer"')) {
            parsed = tryParse('{'+txt+'}');
        }
        // If it lacks starting brace but contains answer key
        if (!parsed && !txt.startsWith('{')) {
            const braceGuess = '{'+txt.replace(/[,\s]*$/,'')+'}';
            parsed = tryParse(braceGuess);
        }
        // If still not parsed, attempt to isolate the answer value via regex
        if (!parsed) {
            const m = txt.match(/"answer"\s*:\s*"([\s\S]*?)"\s*(?:,\s*"confidence"|$)/);
            if (m) {
                let val = m[1];
                // Unescape typical JSON escapes
                val = val.replace(/\\n/g,'\n').replace(/\\t/g,'\t').replace(/\\"/g,'"');
                return val.trim();
            }
        }
    }
    const extracted = extractFromObject(parsed);
    if (extracted) return cleanAnswer(extracted); // recurse to clean nested formatting
    // If txt itself still looks like JSON snippet containing answer key, strip key names
    if (txt.includes('"answer"')) {
        // Remove the key structure keeping value heuristically
        const inline = txt.replace(/^[{\s]*/,'').replace(/[}\s]*$/,'');
        const afterKey = inline.split(/"answer"\s*:/i)[1];
        if (afterKey) {
            // Remove trailing fields
            let val = afterKey.replace(/"confidence"[\s\S]*$/,'');
            // Trim leading quotes / spaces / punctuation
            val = val.replace(/^\s*[=,:]?\s*/,'').replace(/^"/,'');
            // Truncate at last unmatched quote if needed
            const confidenceIdx = val.search(/"\s*,?\s*$/);
            if (confidenceIdx > 0) val = val.slice(0, confidenceIdx);
            // Remove trailing quote and commas
            val = val.replace(/",?\s*$/,'');
            return val.trim();
        }
    }
    // Finally, return stripped text without leftover leading/trailing braces if they don't balance
    return txt.replace(/^\{+/, '').replace(/\}+$/, '').trim();
}

// Remove markdown formatting/backticks/bullets so frontend gets plain text only
function stripMarkdown(text: string): string {
    if (!text) return '';
    let t = text;
    // remove code fences
    t = t.replace(/```[\s\S]*?```/g, m => m.replace(/```[a-zA-Z]*\n?/,'').replace(/```$/,''));
    // inline code backticks
    t = t.replace(/`([^`]+)`/g, '$1');
    // bold / italic
    t = t.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(/__([^_]+)__/g,'$1').replace(/_([^_]+)_/g,'$1');
    // headings
    t = t.replace(/^#{1,6}\s+/gm, '');
    // lists / blockquotes / horizontal rules
    t = t.replace(/^\s*[-*+]\s+/gm, '').replace(/^>\s?/gm,'');
    t = t.replace(/^\s*\d+\.\s+/gm,'');
    // links [text](url) -> text
    t = t.replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1');
    // images ![alt](url) -> alt
    t = t.replace(/!\[([^\]]*)\]\([^\)]+\)/g, '$1');
    // tables: remove pipes
    t = t.replace(/\|/g,' ');
    // excess whitespace
    t = t.replace(/\s+$/gm,'').replace(/\n{3,}/g,'\n\n');
    return t.trim();
}

export async function analyzeQuestionWithOpenAI(question: string, payload: ChatPayload, messages: ChatMessage[] = []): Promise<ChatResponse> {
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
