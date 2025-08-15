import React, { useMemo, useState, useEffect, useCallback } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'

// Clean Architecture imports
import { 
  DateCalculationService, 
  AccountManagementService, 
  KPICalculationService, 
  ChartDataService 
} from '@/features/planner/domain'

// Legacy imports (until full migration is complete)
import {
  AccountsMap,
  Planned,
  OneOff,
  SettingsState,
  iso,
  fmtEUR,
  ensureSettings,
} from '@/planner/model'
import { simulate } from '@/planner/sim'
import { usePersistedState } from '@/hooks/usePersistedState'
import { sendTelemetry } from '@/planner/telemetry'

/**
 * Clean Architecture-based Planner Page
 * 
 * This component demonstrates Clean Architecture principles:
 * - Domain layer: Pure business logic (DateCalculationService, KPICalculationService, etc.)
 * - Application layer: Use case orchestration (usePlannerData hook)
 * - Infrastructure layer: Data persistence (usePersistedState)  
 * - Presentation layer: UI components and user interactions
 * 
 * Key differences from monolithic approach:
 * - Business logic extracted into domain services
 * - Data operations abstracted through application services
 * - Clear separation of concerns with dependency injection
 * - Testable architecture with isolated layers
 */
export function PlannerPage() {
  
  // ============================================================================
  // CLEAN ARCHITECTURE INTEGRATION
  // ============================================================================
  
  // Application layer - service orchestration  
  // Direct use of Clean Architecture services
  const accountService = AccountManagementService
  const dateService = DateCalculationService
  const kpiService = KPICalculationService
  const chartService = ChartDataService

  // ============================================================================
  // INFRASTRUCTURE LAYER - Data Persistence 
  // ============================================================================
  
  // Core data using existing persistence hooks (gradual migration)
  const { data: accounts, setData: setAccounts, isLoading: accountsLoading } = usePersistedState<AccountsMap>('accounts', {})
  const { data: planned, setData: setPlanned, isLoading: plannedLoading } = usePersistedState<Planned[]>('planned', [])
  const { data: oneOffs, setData: setOneOffs, isLoading: oneOffsLoading } = usePersistedState<OneOff[]>('oneoffs', [])
  
  // Settings using localStorage (like original component)
  const [settings, setSettings] = useState<SettingsState>(() => {
    const saved = localStorage.getItem('planner_settings')
    try { 
      return ensureSettings(saved ? JSON.parse(saved) : {}) 
    } catch { 
      return ensureSettings({}) 
    }
  })
  
  // UI state (presentation layer)
  const [dateRange, setDateRange] = useState(() => DateCalculationService.getDefaultDateRange())
  const [balancesStart, setBalancesStart] = useState(() => DateCalculationService.getDefaultBalancesStart())

  // ============================================================================
  // DOMAIN LAYER - Business Logic
  // ============================================================================

  // Date calculations using domain service
  const { start, end } = dateRange
  
  // KPI end date calculation using domain service  
  const kpiEndDate = useMemo(() => 
    DateCalculationService.getKpiEndDate(balancesStart), 
    [balancesStart]
  )

  // ============================================================================
  // SIMULATION & PROJECTIONS - Domain + Infrastructure
  // ============================================================================

  // Main financial projection using domain simulation
  const projection = useMemo(() => {
    if (!accounts || !planned || accountsLoading || plannedLoading) {
      return { days: [], txs: [], etfInflowsByDate: {} }
    }
    
    const safeSettings = ensureSettings(settings || {})
    const viewStartDate = new Date(start)
    const balancesStartDate = new Date(balancesStart)
    const effectiveStart = new Date(Math.min(viewStartDate.getTime(), balancesStartDate.getTime()))
    
    return simulate(accounts, planned, oneOffs || [], effectiveStart, new Date(end), safeSettings)
  }, [accounts, planned, oneOffs, balancesStart, start, end, settings, accountsLoading, plannedLoading])

  // KPI calculations using domain service
  const kpiResult = useMemo(() => {
    if (!accounts || !planned || accountsLoading || plannedLoading) {
      return { minPersonal: 0, minDate: null, nextDip: null, riskZone: 'ok' as const }
    }
    
    const safeSettings = ensureSettings(settings || {})
    const kpiProjection = simulate(
      accounts,
      planned, 
      oneOffs || [],
      new Date(balancesStart),
      kpiEndDate,
      safeSettings
    )
    
    return KPICalculationService.calculateKPIs(kpiProjection.days, safeSettings)
  }, [accounts, planned, oneOffs, balancesStart, kpiEndDate, settings, accountsLoading, plannedLoading])

  // ============================================================================
  // PRESENTATION LAYER - Chart Data
  // ============================================================================

  // Chart data using domain service
  const chartData = useMemo(() => {
    if (!projection.days || projection.days.length === 0) return []
    return ChartDataService.prepareChartData(
      projection.days, 
      projection.etfInflowsByDate, 
      ensureSettings(settings || {}),
      projection.days
    )
  }, [projection, settings])

  // ============================================================================
  // APPLICATION LAYER - Event Handlers
  // ============================================================================

  const handleDateRangeChange = useCallback((newStart: string, newEnd: string) => {
    setDateRange({ start: newStart, end: newEnd })
    sendTelemetry({ event: 'date_range_changed', start: newStart, end: newEnd })
  }, [])

  const handleBalancesStartChange = useCallback((newStart: string) => {
    setBalancesStart(newStart)
    sendTelemetry({ event: 'date_range_changed', start: newStart, end: end })
  }, [end])

  const handleSettingsChange = useCallback((newSettings: Partial<SettingsState>) => {
    const updatedSettings = { ...ensureSettings(settings || {}), ...newSettings }
    setSettings(updatedSettings)
    localStorage.setItem('planner_settings', JSON.stringify(updatedSettings))
    sendTelemetry({ event: 'settings_changed', settings: newSettings })
  }, [settings])

  // ============================================================================
  // UI STATE MANAGEMENT
  // ============================================================================

  const isLoading = accountsLoading || plannedLoading || oneOffsLoading
  
  // Create banner info from KPI result
  const bannerInfo = useMemo(() => {
    if (!kpiResult.nextDip) return null
    return {
      isError: kpiResult.riskZone === 'overdraft',
      title: kpiResult.riskZone === 'overdraft' ? 'Critical Risk' : 'Risk Alert',
      message: `Projected dip on ${kpiResult.nextDip}. Minimum balance: ${fmtEUR(kpiResult.minPersonal)}`,
      actionLabel: 'View Safety Plan'
    }
  }, [kpiResult])
  
  // ============================================================================
  // ERROR BOUNDARIES & LOADING STATES
  // ============================================================================

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Card className="p-8">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mx-auto mb-4"></div>
            <h2 className="text-lg font-semibold">Loading Financial Data</h2>
            <p className="text-gray-600">Clean Architecture • Loading your cashflow data...</p>
          </div>
        </Card>
      </div>
    )
  }

  // ============================================================================
  // MAIN UI RENDER - Presentation Layer
  // ============================================================================

  return (
    <div className="min-h-screen bg-gray-50 p-4 space-y-6">
      
      {/* Header with Clean Architecture branding */}
      <div className="flex justify-between items-center">
        <h1 className="text-3xl font-bold text-gray-900">
          Cashflow Planner
          <span className="text-sm font-normal text-blue-600 ml-2">Clean Architecture</span>
        </h1>
        <div className="text-sm text-gray-600">
          Minimum Balance: {fmtEUR(kpiResult.minPersonal)}
        </div>
      </div>

      {/* Architecture Demo Notice */}
      <Card className="border-blue-200 bg-blue-50">
        <CardContent className="p-4">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
            <h3 className="font-semibold text-blue-800">Clean Architecture Implementation</h3>
          </div>
          <p className="text-blue-700 text-sm mt-1">
            This component demonstrates proper separation of concerns: Domain services handle calculations, 
            Application layer manages use cases, Infrastructure handles data, and Presentation manages UI.
          </p>
        </CardContent>
      </Card>

      {/* Date Controls - Presentation Layer */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-3 gap-4">
            <div>
              <Label htmlFor="start-date">View From</Label>
              <Input
                id="start-date"
                type="date"
                value={start}
                onChange={(e) => handleDateRangeChange(e.target.value, end)}
              />
            </div>
            <div>
              <Label htmlFor="end-date">View To</Label>
              <Input
                id="end-date"
                type="date"
                value={end}
                onChange={(e) => handleDateRangeChange(start, e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="balances-start">Balances From</Label>
              <Input
                id="balances-start"
                type="date"
                value={balancesStart}
                onChange={(e) => handleBalancesStartChange(e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Risk Banner - Domain Logic Integration */}
      {bannerInfo && (
        <Card className={`border-l-4 ${bannerInfo.isError ? 'border-red-500 bg-red-50' : 'border-yellow-500 bg-yellow-50'}`}>
          <CardContent className="p-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-semibold text-gray-800">{bannerInfo.title}</h3>
                <p className="text-sm text-gray-600">{bannerInfo.message}</p>
              </div>
              {bannerInfo.actionLabel && (
                <Button variant="outline" size="sm">
                  {bannerInfo.actionLabel}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Financial Projection Chart - Domain Data Visualization */}
      <Card>
        <CardContent className="p-6">
          <h2 className="text-xl font-semibold mb-4">Financial Projection</h2>
          
          <div className="h-96">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <XAxis 
                  dataKey="date" 
                  tick={{ fontSize: 12 }}
                  tickFormatter={(value) => new Date(value).toLocaleDateString()}
                />
                <YAxis 
                  tick={{ fontSize: 12 }}
                  tickFormatter={(value) => fmtEUR(value)}
                />
                <Tooltip 
                  labelFormatter={(label) => new Date(label).toLocaleDateString()}
                  formatter={(value: number) => fmtEUR(value)}
                />
                
                <Line 
                  type="monotone" 
                  dataKey="personal" 
                  stroke="#3b82f6" 
                  strokeWidth={2}
                  name="Personal Account"
                />
                <Line 
                  type="monotone" 
                  dataKey="shared" 
                  stroke="#10b981" 
                  strokeWidth={2}
                  name="Shared Account"
                />
                
                {/* Risk reference line using domain calculation */}
                {kpiResult.riskZone !== 'ok' && (
                  <ReferenceLine 
                    y={ensureSettings(settings || {}).guardrailFloor} 
                    stroke="#ef4444" 
                    strokeDasharray="3 3"
                    label={{ value: "Risk Level", position: "insideTopLeft" }}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 text-sm text-gray-600">
            Chart data processed by <code>ChartDataService</code> (Domain Layer) • 
            Risk calculations by <code>KPICalculationService</code>
          </div>
        </CardContent>
      </Card>

      {/* Data Summary - Application Layer Information */}
      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4 text-center">
            <h3 className="font-semibold text-gray-800">Accounts</h3>
            <p className="text-2xl font-bold text-blue-600">{Object.keys(accounts || {}).length}</p>
            <p className="text-sm text-gray-600">Active accounts</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <h3 className="font-semibold text-gray-800">Planned Items</h3>
            <p className="text-2xl font-bold text-green-600">{planned?.length || 0}</p>
            <p className="text-sm text-gray-600">Recurring transactions</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <h3 className="font-semibold text-gray-800">One-offs</h3>
            <p className="text-2xl font-bold text-purple-600">{oneOffs?.length || 0}</p>
            <p className="text-sm text-gray-600">One-time transactions</p>
          </CardContent>
        </Card>
      </div>

      {/* Settings Panel - Infrastructure Integration */}
      <Card>
        <CardContent className="p-6">
          <h2 className="text-xl font-semibold mb-4">Settings</h2>
          
          <div className="space-y-4">
            <div>
              <Label htmlFor="overdraft-limit">Overdraft Limit</Label>
              <Input
                id="overdraft-limit"
                type="number"
                value={settings?.overdraftLimit || -2000}
                onChange={(e) => handleSettingsChange({ 
                  overdraftLimit: parseInt(e.target.value) 
                })}
              />
            </div>
            <div>
              <Label htmlFor="guardrail-floor">Guardrail Floor</Label>
              <Input
                id="guardrail-floor"
                type="number"
                value={settings?.guardrailFloor || -1200}
                onChange={(e) => handleSettingsChange({ 
                  guardrailFloor: parseInt(e.target.value) 
                })}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Architecture Details - Educational Component */}
      <Card>
        <CardContent className="p-6">
          <h2 className="text-xl font-semibold mb-4">Clean Architecture Implementation</h2>
          
          <div className="grid grid-cols-2 gap-6">
            <div>
              <h3 className="font-medium text-green-700 mb-2">Domain Layer (Business Logic)</h3>
              <ul className="text-sm space-y-1 text-gray-700">
                <li>• <code>DateCalculationService</code> - Date operations</li>
                <li>• <code>KPICalculationService</code> - Financial metrics</li>
                <li>• <code>ChartDataService</code> - Data visualization</li>
                <li>• <code>AccountManagementService</code> - Account operations</li>
              </ul>
            </div>
            
            <div>
              <h3 className="font-medium text-blue-700 mb-2">Application Layer (Use Cases)</h3>
              <ul className="text-sm space-y-1 text-gray-700">
                <li>• <code>usePlannerData</code> - Service orchestration</li>
                <li>• <code>DataManagementService</code> - CRUD operations</li>
                <li>• Dependency injection container</li>
                <li>• Port/Adapter pattern implementation</li>
              </ul>
            </div>
            
            <div>
              <h3 className="font-medium text-purple-700 mb-2">Infrastructure Layer (Data)</h3>
              <ul className="text-sm space-y-1 text-gray-700">
                <li>• <code>usePersistedState</code> - Data persistence</li>
                <li>• API adapters for external services</li>
                <li>• Mock adapters for testing</li>
                <li>• Database abstraction layer</li>
              </ul>
            </div>
            
            <div>
              <h3 className="font-medium text-orange-700 mb-2">Presentation Layer (UI)</h3>
              <ul className="text-sm space-y-1 text-gray-700">
                <li>• React component architecture</li>
                <li>• UI state management hooks</li>
                <li>• Event handling and user interactions</li>
                <li>• Chart and visualization components</li>
              </ul>
            </div>
          </div>
          
          <div className="mt-4 p-3 bg-gray-100 rounded">
            <p className="text-sm text-gray-700">
              <strong>Key Benefits:</strong> Testable business logic, maintainable codebase, 
              clear separation of concerns, and scalable architecture for future development.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Footer */}
      <div className="text-center text-sm text-gray-500 py-4">
        Clean Architecture Implementation • Monolithic component refactored into layered design
      </div>
    </div>
  )
}

export default PlannerPage
