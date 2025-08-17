import React, { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface ChatMessage {
    id: string;
    type: 'user' | 'bot';
    content: string;
    timestamp: Date;
    confidence?: 'high' | 'medium' | 'low';
    sources?: string[];
}

interface ChatPayload {
    question: string;
    messages?: Array<{
        role: 'user' | 'assistant';
        content: string;
    }>;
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

interface ChatComponentProps {
    projectionData: any; // This will be the projection data from Planner.tsx
    dateRange: { from: string; to: string };
    accounts: Record<string, number>;
    goals: any[];
}

export default function ChatComponent({ projectionData, dateRange, accounts, goals }: ChatComponentProps) {
    const [messages, setMessages] = useState<ChatMessage[]>([
        {
            id: 'welcome',
            type: 'bot',
            content: "Hi! I can help you understand your financial projections. Ask me about your current balances, recent transactions, goal progress, or spending patterns.",
            timestamp: new Date(),
            confidence: 'high'
        }
    ]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(scrollToBottom, [messages]);

    const preparePayload = (question: string): ChatPayload => {
        // Get today's date for current balance lookup
        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
        
        // Transform projection data into the format expected by the chat API
        const accountsArray = Object.entries(accounts).map(([accountName, startingBalance]) => {
            // Find today's balance in projection data
            const todayData = projectionData.days?.find((day: any) => day.date === today);
            const currentBalance = todayData?.[accountName] ?? startingBalance;
            
            // Get projection data for this account
            const projectedBalances = projectionData.days?.map((day: any) => ({
                day: day.date,
                balance: day[accountName] || startingBalance,
                idealBalance: day[accountName] || startingBalance, // TODO: Calculate ideal balance if available
                transactions: [] // Will be populated from transaction data
            })) || [];

            // For chat purposes, we want the current balance, so let's override the last entry
            // to reflect today's actual balance
            if (projectedBalances.length > 0) {
                // Find today's entry or use the closest one
                const todayIndex = projectedBalances.findIndex((pb: any) => pb.day === today);
                if (todayIndex >= 0) {
                    projectedBalances[todayIndex].balance = currentBalance;
                } else {
                    // Add today's balance as the latest entry
                    projectedBalances.push({
                        day: today,
                        balance: currentBalance,
                        idealBalance: currentBalance,
                        transactions: []
                    });
                }
            }

            // Add transactions to each day
            if (projectionData.txs) {
                projectionData.txs.forEach((tx: any) => {
                    const dayIndex = projectedBalances.findIndex((pb: any) => pb.day === tx.date);
                    if (dayIndex >= 0) {
                        // Determine the transaction impact on this account
                        let amount = 0;
                        let description = tx.label;

                        if (tx.account === accountName) {
                            amount = tx.type === 'expense' ? -tx.amount : tx.amount;
                        } else if (tx.from === accountName) {
                            amount = -tx.amount;
                            description = `Transfer to ${tx.to}: ${tx.label}`;
                        } else if (tx.to === accountName) {
                            amount = tx.amount;
                            description = `Transfer from ${tx.from}: ${tx.label}`;
                        }

                        if (amount !== 0) {
                            projectedBalances[dayIndex].transactions.push({
                                amount,
                                description
                            });
                        }
                    }
                });
            }

            return {
                accountName: accountName.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
                startingBalance,
                projectedBalances
            };
        });

        // Transform goals data
        const goalsArray = (goals || []).map((goal: any) => ({
            goalName: goal.name || 'Unnamed Goal',
            goalAmount: goal.targetAmount || 0,
            goalSavedAmount: goal.startingBalance || 0 // This should be calculated from current progress
        }));

        // Include conversation history (excluding the welcome message)
        const conversationHistory = messages
            .filter(msg => msg.id !== 'welcome' && msg.type !== 'user') // Exclude welcome and current user message
            .slice(-10) // Last 10 messages to avoid context limit
            .map(msg => ({
                role: msg.type === 'user' ? 'user' as const : 'assistant' as const,
                content: msg.content
            }));

        return {
            question,
            messages: conversationHistory,
            dateRange: {
                start: dateRange.from,
                end: dateRange.to
            },
            accounts: accountsArray,
            goals: goalsArray
        };
    };

    const handleSend = async () => {
        if (!input.trim() || isLoading) return;

        const userMessage: ChatMessage = {
            id: Date.now().toString(),
            type: 'user',
            content: input,
            timestamp: new Date()
        };

        setMessages(prev => [...prev, userMessage]);
        setInput('');
        setIsLoading(true);

        try {
            const payload = preparePayload(input);
            
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const data: ChatResponse = await response.json();

            // Helper to strip code fences
            const stripFences = (s: string) => {
                let t = s.trim();
                if (t.startsWith('```')) {
                    t = t.replace(/^```(?:json|JSON)?\n?/, '').replace(/```$/,'').trim();
                }
                return t;
            };

            const tryParse = (s: string) => { try { return JSON.parse(s); } catch { return null; } };

            let finalAnswer = data.answer;
            let effectiveConfidence: ChatMessage['confidence'] = data.confidence;
            let effectiveSources: string[] | undefined = data.sources;

            // First pass: if answer is fenced JSON containing another full ChatResponse, extract it.
            const attemptExtraction = (raw: string) => {
                if (typeof raw !== 'string') return { text: String(raw) };
                const unfenced = stripFences(raw);
                const parsed = tryParse(unfenced);
                if (parsed && typeof parsed === 'object') {
                    if (typeof parsed.answer === 'string') {
                        return { text: parsed.answer, confidence: parsed.confidence, sources: parsed.sources };
                    }
                }
                return { text: raw };
            };

            // Loop a few times to unwrap nested JSON / fences
            for (let i=0;i<3;i++) {
                const { text, confidence, sources } = attemptExtraction(finalAnswer);
                finalAnswer = text;
                if (confidence && !effectiveConfidence) effectiveConfidence = confidence;
                if (sources && (!effectiveSources || effectiveSources.length===0)) effectiveSources = sources;
                // Stop if no more fences or JSON patterns
                if (typeof finalAnswer !== 'string') break;
                const trimmed = finalAnswer.trim();
                if (!(trimmed.startsWith('{') || trimmed.startsWith('```'))) break;
            }

            // Defensive: remove residual markdown fences inside
            finalAnswer = stripFences(finalAnswer);

            // If finalAnswer still looks like inline JSON with answer key, try one last parse
            if (/"answer"\s*:/.test(finalAnswer.trim()) && !/\n/.test(finalAnswer.split('\n')[0]) ) {
                const maybe = tryParse(finalAnswer.trim());
                if (maybe && typeof maybe.answer === 'string') {
                    finalAnswer = maybe.answer;
                    if (maybe.confidence && !effectiveConfidence) effectiveConfidence = maybe.confidence;
                    if (maybe.sources && (!effectiveSources || effectiveSources.length===0)) effectiveSources = maybe.sources;
                }
            }

            if (typeof finalAnswer !== 'string') finalAnswer = String(finalAnswer);

            const botMessage: ChatMessage = {
                id: (Date.now() + 1).toString(),
                type: 'bot',
                content: finalAnswer.trim(),
                timestamp: new Date(),
                confidence: effectiveConfidence || data.confidence,
                sources: effectiveSources || data.sources
            };

            setMessages(prev => [...prev, botMessage]);
        } catch (error) {
            console.error('Chat API error:', error);
            const errorMessage: ChatMessage = {
                id: (Date.now() + 1).toString(),
                type: 'bot',
                content: "Sorry, I encountered an error processing your question. Please try again.",
                timestamp: new Date(),
                confidence: 'low'
            };
            setMessages(prev => [...prev, errorMessage]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleKeyPress = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    const handleClear = () => {
        setMessages([]);
        setInput('');
    };

    // Contrast-aware confidence color helper
    const getConfidenceColor = (confidence: string | undefined, variant: 'dark' | 'light') => {
        if (variant === 'dark') {
            switch (confidence) {
                case 'high': return 'text-green-400';
                case 'medium': return 'text-yellow-300';
                case 'low': return 'text-red-400';
                default: return 'text-gray-300';
            }
        } else {
            switch (confidence) {
                case 'high': return 'text-green-600';
                case 'medium': return 'text-yellow-600';
                case 'low': return 'text-red-600';
                default: return 'text-gray-600';
            }
        }
    };

    const quickQuestions = [
        "What's my current balance?",
        "Show me my recent transactions",
        "How are my goals progressing?",
        "What did I spend this month?",
        "Show me my income sources"
    ];

    return (
        <Card className="h-[600px] flex flex-col">
            <CardContent className="flex-1 flex flex-col p-4 min-h-0">
                {/* Messages */}
                <div className="flex-1 overflow-y-auto overflow-x-hidden space-y-4 mb-4 pr-1 min-h-0">
                    {messages.map((message) => (
                        <div key={message.id} className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}>
                            <div
                                className={`max-w-[80%] p-3 rounded-2xl border break-words shadow-sm ${
                                    message.type === 'user'
                                        ? 'bg-black text-white ml-auto border-white/10'
                                        : 'bg-gray-100 text-gray-900 border-black/5'
                                }`}
                            >
                                <div className="whitespace-pre-wrap break-words leading-relaxed text-sm">
                                    {message.type === 'bot' ? (
                                        <div className="chat-bot-message prose prose-sm max-w-none prose-slate 
                                            prose-p:my-1 prose-ul:my-1 prose-ol:my-1 prose-li:my-0
                                            prose-headings:my-1 prose-h1:text-base prose-h2:text-sm
                                            prose-h3:text-sm prose-code:text-xs prose-pre:text-xs
                                            prose-pre:bg-gray-200 prose-code:bg-gray-200 
                                            prose-code:px-1 prose-code:py-0.5 prose-code:rounded
                                            prose-p:text-gray-900 prose-li:text-gray-900 
                                            prose-headings:text-gray-900 prose-strong:text-gray-900
                                            prose-em:text-gray-700">
                                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                                {message.content}
                                            </ReactMarkdown>
                                        </div>
                                    ) : (
                                        message.content
                                    )}
                                </div>
                                {message.type === 'bot' && message.confidence && (
                                    <div className="mt-2 text-[11px] opacity-90 flex flex-wrap items-center gap-2">
                                        <span className={getConfidenceColor(message.confidence, 'light')}>
                                            Confidence: {message.confidence}
                                        </span>
                                        {message.sources && (
                                            <span className="text-gray-500">
                                                Sources: {message.sources.join(', ')}
                                            </span>
                                        )}
                                    </div>
                                )}
                                <div className={`text-[10px] mt-1 ${message.type === 'user' ? 'text-gray-400 opacity-60' : 'text-gray-500 opacity-70'}`}>
                                    {message.timestamp.toLocaleTimeString()}
                                </div>
                            </div>
                        </div>
                    ))}
                    {isLoading && (
                        <div className="flex justify-start">
                            <div className="bg-black text-white/80 p-3 rounded-2xl shadow-md shadow-black/30 border border-white/5">
                                <div className="flex items-center gap-2">
                                    <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce"></div>
                                    <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                                    <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                                </div>
                            </div>
                        </div>
                    )}
                    <div ref={messagesEndRef} />
                </div>

                {/* Quick Questions */}
                {messages.length <= 1 && (
                    <div className="mb-4">
                        <div className="text-sm text-gray-600 mb-2">Try asking:</div>
                        <div className="flex flex-wrap gap-2">
                            {quickQuestions.map((question, index) => (
                                <Button
                                    key={index}
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setInput(question)}
                                    className="text-xs"
                                >
                                    {question}
                                </Button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Input */}
                <div className="space-y-3">
                    {messages.length > 0 && (
                        <div className="flex justify-center">
                            <Button 
                                variant="ghost" 
                                size="sm"
                                onClick={handleClear}
                                disabled={isLoading}
                                className="text-xs text-gray-500 hover:text-gray-700 hover:bg-gray-50 px-3 py-1 h-7"
                            >
                                + New Chat
                            </Button>
                        </div>
                    )}
                    <div className="flex gap-2">
                        <Input
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyPress={handleKeyPress}
                            placeholder="Ask about your finances..."
                            disabled={isLoading}
                            className="flex-1"
                        />
                        <Button 
                            onClick={handleSend} 
                            disabled={!input.trim() || isLoading}
                        >
                            Send
                        </Button>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
