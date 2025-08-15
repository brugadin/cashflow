/**
 * Console-based telemetry adapter for development
 */

import { TelemetryPort, NotificationPort } from '../../application/ports/TelemetryPort'

export class ConsoleTelemetryAdapter implements TelemetryPort {
  trackEvent(eventName: string, properties?: Record<string, any>): void {
    console.log(`📊 Event: ${eventName}`, properties)
  }

  trackException(error: Error, properties?: Record<string, any>): void {
    console.error(`🚨 Exception: ${error.message}`, error, properties)
  }

  trackMetric(name: string, value: number, properties?: Record<string, any>): void {
    console.log(`📈 Metric: ${name} = ${value}`, properties)
  }

  async flush(): Promise<void> {
    console.log('📤 Telemetry flushed to console')
  }
}

export class ConsoleNotificationAdapter implements NotificationPort {
  showSuccess(message: string): void {
    console.log(`✅ Success: ${message}`)
  }

  showError(message: string): void {
    console.error(`❌ Error: ${message}`)
  }

  showWarning(message: string): void {
    console.warn(`⚠️ Warning: ${message}`)
  }

  showInfo(message: string): void {
    console.info(`ℹ️ Info: ${message}`)
  }
}
