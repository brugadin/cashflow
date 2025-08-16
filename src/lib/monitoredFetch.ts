import { trackDependency, trackException } from './appInsights'

/**
 * Enhanced fetch wrapper that tracks API calls in Application Insights
 * Automatically tracks request duration, success/failure, and errors
 */
export async function monitoredFetch(
  url: string | URL | Request,
  options: RequestInit = {}
): Promise<Response> {
  const startTime = Date.now()
  const urlString = url.toString()
  const method = options.method || 'GET'
  
  try {
    const response = await fetch(url, options)
    const duration = Date.now() - startTime
    
    // Track the API call dependency
    trackDependency(
      'api-call',
      `${method} ${urlString}`,
      duration,
      response.ok,
      response.status,
      {
        method,
        url: urlString,
        requestSize: options.body ? JSON.stringify(options.body).length : 0
      }
    )
    
    // Track failed responses as exceptions for visibility
    if (!response.ok) {
      trackException(
        new Error(`API call failed: ${response.status} ${response.statusText}`),
        {
          context: 'monitoredFetch',
          method,
          url: urlString,
          status: response.status,
          statusText: response.statusText
        }
      )
    }
    
    return response
  } catch (error) {
    const duration = Date.now() - startTime
    
    // Track failed dependency
    trackDependency(
      'api-call',
      `${method} ${urlString}`,
      duration,
      false,
      0,
      {
        method,
        url: urlString,
        error: error instanceof Error ? error.message : String(error)
      }
    )
    
    // Track the network error
    if (error instanceof Error) {
      trackException(error, {
        context: 'monitoredFetch',
        method,
        url: urlString,
        type: 'network-error'
      })
    }
    
    throw error
  }
}
