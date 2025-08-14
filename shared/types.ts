// Shared types for both local and Azure Functions
export interface ApiContext {
  log: (message: string) => void
  logError: (message: string, error?: any) => void
}

export interface ApiRequest {
  method: string
  params: Record<string, string>
  body?: any
  headers?: Record<string, string>
}

export interface ApiResponse {
  status: number
  headers?: Record<string, string>
  body: any
}

// Database types
export type Row = { id: number; ts: string; [k: string]: any }

export type UserData = {
  id: string
  ts: string
  userId: string
  dataType: 'accounts' | 'planned' | 'oneoffs' | 'goals' | 'ui_preferences' | 'budget_actuals' | 'date_range'
  data: any
}

export type Data = {
  telemetry: Row[]
  suggestions: Row[]
  config: Record<string, any>
  userData: UserData[]
}

// Database interface that both local and Cosmos implementations follow
export interface IDatabase {
  getUserData(userId: string, dataType: UserData['dataType']): Promise<any | null>
  setUserData(userId: string, dataType: UserData['dataType'], data: any): Promise<void>
  getAllUserData(userId: string): Promise<Record<string, any>>
  insertTelemetry(event: string, payload: any): Promise<Row>
  listTelemetry(limit?: number): Promise<Row[]>
  insertSuggestion(kind: string, payload: any): Promise<Row>
  listSuggestions(limit?: number): Promise<Row[]>
  getConfig<T = any>(key: string): Promise<T | null>
  setConfig(key: string, value: any): Promise<void>
}
