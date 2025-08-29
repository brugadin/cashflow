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
    currentDate: string; // The current date (today) in YYYY-MM-DD format
    simulationData: {
        overallSummary: {
            reportStartDate: string;
            reportEndDate: string;
            totalDays: number;
            netCashFlow: number;
            initialTotalBalance: number;
            finalTotalBalance: number;
            accounts: Array<{
                accountId: string;
                name: string;
                startingBalance: number;
                endingBalance: number;
                netChange: number;
                type: 'spending' | 'investment' | 'savings';
            }>;
        };
        dailySummaries: Array<{
            date: string;
            startAmount: number;
            endAmount: number;
            netChange: number;
            transactions: Array<{
                id: string;
                description: string;
                amount: number;
                type: 'income' | 'expense' | 'transfer';
                account?: string;
                from?: string;
                to?: string;
                spendClass?: string;
                budgetCategory?: string;
            }>;
            accountBalances: Record<string, number>;
        }>;
        goals: Array<{
            goalId: string;
            accountId?: string;
            name: string;
            targetAmount: number;
            progress: number;
            isComplete: boolean;
            daysToTarget?: number;
            monthlyContribution?: number;
        }>;
        budgets: Array<{
            category: string;
            budgetedAmount: number;
            monthlyAmount: number;
            actualSpent: number;
            remaining: number;
            progress: number;
            isOverBudget: boolean;
            recurrenceReset: 'weekly' | 'monthly' | 'none';
            spendClass?: string;
        }>;
        summary: {
            initialTotalBalance: number;
            finalTotalBalance: number;
            totalIncome: number;
            totalExpenses: number;
        };
    };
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
    const apiKey = process.env.OPENAI_API_KEY;
    const model = process.env.OPENAI_MODEL || 'gpt-5';
    
    if (!apiKey) {
        throw new Error('OPENAI_API_KEY environment variable is not set');
    }

    const client = new OpenAI({ apiKey });

    // Use the current date from the payload
    const today = payload.currentDate;

    const systemPrompt = `You are a knowledgeable financial advisor helping users understand their comprehensive cashflow data.

CRITICAL INSTRUCTIONS ABOUT DATES:
- TODAY'S ACTUAL DATE (current date): ${today}
- This is the real current date - use this when users ask "what is today" or "current date"
- The simulation data covers a different time period for financial projections

SIMULATION DATA TIME PERIOD:
- Data report period: ${payload.simulationData.overallSummary.reportStartDate} to ${payload.simulationData.overallSummary.reportEndDate}
- This is the time range covered by the financial projections and analysis
- Total days analyzed: ${payload.simulationData.overallSummary.totalDays}

When users ask about "today" or "current date", always refer to ${today}.
When users ask about the data period or simulation timeframe, refer to ${payload.simulationData.overallSummary.reportStartDate} to ${payload.simulationData.overallSummary.reportEndDate}.

You have access to the user's complete financial simulation data including:

OVERALL FINANCIAL SUMMARY:
- Net cash flow over projection period: €${payload.simulationData.overallSummary.netCashFlow.toFixed(2)}
- Initial total balance: €${payload.simulationData.overallSummary.initialTotalBalance.toFixed(2)}
- Final total balance: €${payload.simulationData.overallSummary.finalTotalBalance.toFixed(2)}

ACCOUNT DETAILS:
${payload.simulationData.overallSummary.accounts.map(acc => 
  `- ${acc.name} (${acc.type}): €${acc.startingBalance.toFixed(2)} → €${acc.endingBalance.toFixed(2)} (change: €${acc.netChange.toFixed(2)})`
).join('\n')}

GOALS PROGRESS:
${payload.simulationData.goals.map(goal => 
  `- ${goal.name}: ${goal.progress}% complete (€${goal.targetAmount.toFixed(2)} target)${goal.monthlyContribution ? ` - Monthly contribution: €${goal.monthlyContribution.toFixed(2)}` : ''}${goal.daysToTarget ? ` - Estimated completion: ${goal.daysToTarget} days` : ''}`
).join('\n')}

BUDGET ANALYSIS:
${payload.simulationData.budgets.map(budget => 
  `- ${budget.category}: €${budget.actualSpent.toFixed(2)} of €${budget.budgetedAmount.toFixed(2)} (${budget.progress}%)${budget.isOverBudget ? ' - OVER BUDGET' : ''} - Remaining: €${budget.remaining.toFixed(2)}`
).join('\n')}

INCOME & EXPENSE SUMMARY:
- Total Income: €${payload.simulationData.summary.totalIncome.toFixed(2)}
- Total Expenses: €${payload.simulationData.summary.totalExpenses.toFixed(2)}
- Net Position: €${(payload.simulationData.summary.totalIncome - payload.simulationData.summary.totalExpenses).toFixed(2)}

DAILY TRANSACTION DATA:
You have access to ${payload.simulationData.dailySummaries.length} days of detailed transaction data, including daily account balances, individual transactions with descriptions, amounts, and categories.

TRANSACTION CATEGORIES AVAILABLE:
You can analyze transactions by:
- Transaction type: income, expense, transfer  
- Spend class: conscious spending categories
- Budget category: budget tracking categories
- Account: which account was used
- Date patterns: daily, weekly, monthly trends

Provide helpful, accurate responses about their financial situation. Use actual numbers from their comprehensive data when relevant. You can analyze trends, make projections, compare budgets to actuals, track goal progress, and provide strategic financial advice.

Currency format: use EUR like €1,234.56.

You can answer ANY question about their finances including:
- Current and projected balances for any account
- Transaction history and spending patterns  
- Budget performance and recommendations
- Goal progress and timeline projections
- Income vs expense analysis
- Cash flow trends and forecasts
- Account allocation strategies
- Spending optimization suggestions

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

Complete simulation data is available in the payload for detailed analysis.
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
