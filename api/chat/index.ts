import '../shared/appInsights' // Initialize Application Insights
import { AzureFunction, Context, HttpRequest } from "@azure/functions";
// Reuse shared chat logic
import { analyzeQuestionWithOpenAI, ChatPayload } from '../../shared/handlers/chat';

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
