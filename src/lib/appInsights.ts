import { ApplicationInsights } from '@microsoft/applicationinsights-web'

// Application Insights configuration - prefer environment variable
const connectionString = import.meta.env.VITE_APPLICATIONINSIGHTS_CONNECTION_STRING || 
  'InstrumentationKey=171bea5e-ad68-47a3-b5d0-17e5aafe0c97;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/;LiveEndpoint=https://westeurope.livediagnostics.monitor.azure.com/;ApplicationId=cb21185d-e466-48b1-adc3-a345500c7edb'

let appInsights: ApplicationInsights | null = null

/**
 * Initialize Application Insights for frontend monitoring
 * Only initializes in production to avoid development noise
 */
export function initializeAppInsights(): ApplicationInsights | null {
  // Only initialize in production environment
  if (import.meta.env.MODE === 'development') {
    console.log('Application Insights disabled in development mode')
    return null
  }

  if (appInsights) {
    return appInsights
  }

  try {
    appInsights = new ApplicationInsights({
      config: {
        connectionString,
        enableAutoRouteTracking: true, // Track SPA route changes
        enableRequestHeaderTracking: true,
        enableResponseHeaderTracking: true,
        enableCorsCorrelation: true, // Track cross-origin requests
        enableUnhandledPromiseRejectionTracking: true,
        disableFetchTracking: false, // Track fetch API calls
        enableAjaxErrorStatusText: true,
        enableAjaxPerfTracking: true,
        maxAjaxCallsPerView: 10,
        disableExceptionTracking: false,
        enableDebug: false,
        loggingLevelConsole: 0, // No console logging in production
        loggingLevelTelemetry: 1, // Critical level only
        maxBatchInterval: 15000,
        samplingPercentage: 100, // Sample all events initially
        // Custom properties for all telemetry
      }
    })

    appInsights.loadAppInsights()
    
    // Set initial properties
    appInsights.setAuthenticatedUserContext('anonymous', '', false)
    
    // Add global properties
    appInsights.addTelemetryInitializer((envelope) => {
      envelope.tags = envelope.tags || {}
      envelope.tags['ai.cloud.role'] = 'cashflow-frontend'
      envelope.tags['ai.cloud.roleInstance'] = window.location.hostname
      
      // Add custom properties
      if (envelope.data && envelope.data.baseData) {
        envelope.data.baseData.properties = {
          ...envelope.data.baseData.properties,
          environment: import.meta.env.MODE,
          buildVersion: import.meta.env.VITE_APP_VERSION || 'unknown',
          userAgent: navigator.userAgent,
        }
      }
    })

    console.log('Application Insights initialized for production')
    return appInsights
  } catch (error) {
    console.error('Failed to initialize Application Insights:', error)
    return null
  }
}

/**
 * Get the Application Insights instance
 */
export function getAppInsights(): ApplicationInsights | null {
  return appInsights || initializeAppInsights()
}

/**
 * Track custom events with Application Insights
 */
export function trackEvent(name: string, properties?: Record<string, any>, measurements?: Record<string, number>) {
  const ai = getAppInsights()
  if (ai) {
    ai.trackEvent({
      name,
      properties: {
        timestamp: new Date().toISOString(),
        ...properties
      },
      measurements
    })
  }
}

/**
 * Track exceptions with Application Insights
 */
export function trackException(error: Error, properties?: Record<string, any>) {
  const ai = getAppInsights()
  if (ai) {
    ai.trackException({
      exception: error,
      properties: {
        timestamp: new Date().toISOString(),
        ...properties
      }
    })
  }
}

/**
 * Track custom metrics
 */
export function trackMetric(name: string, value: number, properties?: Record<string, any>) {
  const ai = getAppInsights()
  if (ai) {
    ai.trackMetric({
      name,
      average: value,
      properties: {
        timestamp: new Date().toISOString(),
        ...properties
      }
    })
  }
}

/**
 * Track page views (usually automatic, but can be called manually)
 */
export function trackPageView(name?: string, properties?: Record<string, any>) {
  const ai = getAppInsights()
  if (ai) {
    ai.trackPageView({
      name: name || document.title,
      properties: {
        timestamp: new Date().toISOString(),
        path: window.location.pathname,
        ...properties
      }
    })
  }
}

/**
 * Track dependencies (API calls, etc.)
 */
export function trackDependency(
  name: string,
  data: string,
  duration: number,
  success: boolean,
  resultCode?: number,
  properties?: Record<string, any>
) {
  const ai = getAppInsights()
  if (ai) {
    ai.trackDependencyData({
      id: `${name}-${Date.now()}`,
      name,
      data,
      duration,
      success,
      responseCode: resultCode || (success ? 200 : 500),
      properties: {
        timestamp: new Date().toISOString(),
        ...properties
      }
    })
  }
}

/**
 * Flush all pending telemetry
 */
export function flushTelemetry(): Promise<boolean> {
  const ai = getAppInsights()
  if (ai) {
    return new Promise((resolve) => {
      ai.flush(false, () => resolve(true))
    })
  }
  return Promise.resolve(false)
}
