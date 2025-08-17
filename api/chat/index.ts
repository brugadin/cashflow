import '../shared/appInsights' // Initialize Application Insights
import { AzureFunction, Context, HttpRequest } from "@azure/functions";
// Reuse shared chat logic
import { analyzeQuestionWithOpenAI, ChatPayload } from '../../shared/handlers/chat';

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
    // All OpenAI interaction & sanitization logic now centralized in shared/handlers/chat.ts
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
