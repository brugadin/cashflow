// Domain Services - Pure business logic functions
// These services contain no React dependencies and can be unit tested in isolation

export { DateCalculationService } from './DateCalculationService'
export { AccountManagementService } from './AccountManagementService'
export { KPICalculationService } from './KPICalculationService'
export { ChartDataService } from './ChartDataService'

// Re-export types for convenience
export type { KPICalculationResult, BannerInfo, ProjectionDay } from './KPICalculationService'
export type { ChartDataPoint, BalanceDataPoint, SpendingSegment } from './ChartDataService'
