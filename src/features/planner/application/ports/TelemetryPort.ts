/**
 * Port (interface) for telemetry and analytics operations
 * Abstracts telemetry concerns from business logic
 */

export interface TelemetryPort {
  trackEvent(eventName: string, properties?: Record<string, any>): void
  trackException(error: Error, properties?: Record<string, any>): void
  trackMetric(name: string, value: number, properties?: Record<string, any>): void
  flush(): Promise<void>
}

export interface NotificationPort {
  showSuccess(message: string): void
  showError(message: string): void
  showWarning(message: string): void
  showInfo(message: string): void
}
