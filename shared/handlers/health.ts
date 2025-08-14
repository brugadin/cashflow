import { ApiContext, ApiRequest, ApiResponse } from '../types'

export async function handleHealthRequest(
  req: ApiRequest,
  context: ApiContext
): Promise<ApiResponse> {
  context.log('Health check endpoint called')
  
  return {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: { 
      ok: true, 
      ts: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development'
    }
  }
}
