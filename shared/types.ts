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
  dataType: 'accounts' | 'planned' | 'oneoffs' | 'goals' | 'ui_preferences' | 'budget_actuals' | 'date_range' | 'balances_start'
  data: any
}

// Role invitation types
export type InvitationProvider = 'aad' | 'github'
export type InvitationStatus = 'pending' | 'accepted' | 'expired'

export type Invitation = {
  id: string
  pk: 'invitations'
  provider: InvitationProvider
  userDetails: string
  roles: string
  invitationUrlHash: string
  invitationUrlB64Url?: string
  numHoursToExpiration: number
  domain: string
  generatedAt: string
  acceptedAt?: string
  status: InvitationStatus
}

export type CreateInvitationRequest = {
  provider: InvitationProvider
  userDetails: string
  roles: string
  domain?: string
  numHoursToExpiration?: number
}

export type CreateInvitationResponse = {
  invitationUrl: string
  inviteId: string
  shareLink: string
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
  
  // Role invitation methods
  createInvitation(invitation: Omit<Invitation, 'id'>): Promise<string>
  getInvitation(inviteId: string): Promise<Invitation | null>
  listInvitations(): Promise<Invitation[]>
  updateInvitationStatus(inviteId: string, status: InvitationStatus, acceptedAt?: string): Promise<void>
}
