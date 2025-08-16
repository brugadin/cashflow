import fs from 'fs'
import path from 'path'
import { IDatabase, Row, UserData, Invitation, InvitationStatus } from './types'

export class LocalDatabase implements IDatabase {
  private file: string
  private data: any
  private lastId: number

  constructor(file: string = 'data.json') {
    this.file = file
    this.data = { 
      telemetry: [], 
      suggestions: [], 
      config: {},
      userData: [],
      invitations: []
    }
    this.lastId = 0
    this.load()
    this.initializeDefaults()
  }

  private load() {
    try {
      if (fs.existsSync(this.file)) {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf-8'))
        this.data = { ...this.data, ...raw }
        const maxId = Math.max(0,
          ...this.data.telemetry.map((r: any) => r.id || 0),
          ...this.data.suggestions.map((r: any) => r.id || 0)
        )
        this.lastId = maxId
      } else {
        fs.mkdirSync(path.dirname(this.file), { recursive: true })
        this.save()
      }
    } catch {
      // ignore parse errors; start fresh
      this.save()
    }
  }

  private save() {
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2))
  }

  private nextId() { 
    return ++this.lastId 
  }

  private initializeDefaults() {
    // Initialize default config if it doesn't exist
    if (!this.data.config.planner_settings) {
      this.data.config.planner_settings = {
        overdraftLimit: -2000,
        guardrailFloor: -1200,
        autoProtectFloor: true
      }
    }

    if (!this.data.config.planner_ui_defaults) {
      this.data.config.planner_ui_defaults = {
        showCats: { ai: true, tech: true, global: true },
        showScens: { bear: false, base: true, bull: true },
        priorities: { reduceWants: true, smoothEOM: true, keepETF: true }
      }
    }
    
    this.save()
  }

  async getUserData(userId: string, dataType: UserData['dataType']): Promise<any | null> {
    const userData = this.data.userData.find((item: UserData) => 
      item.userId === userId && item.dataType === dataType
    )
    return userData?.data || null
  }

  async setUserData(userId: string, dataType: UserData['dataType'], data: any): Promise<void> {
    const existingIndex = this.data.userData.findIndex((item: UserData) => 
      item.userId === userId && item.dataType === dataType
    )
    
    const userData: UserData = {
      id: `${userId}-${dataType}`,
      ts: new Date().toISOString(),
      userId,
      dataType,
      data
    }

    if (existingIndex >= 0) {
      this.data.userData[existingIndex] = userData
    } else {
      this.data.userData.push(userData)
    }
    
    this.save()
  }

  async getAllUserData(userId: string): Promise<Record<string, any>> {
    const userItems = this.data.userData.filter((item: UserData) => item.userId === userId)
    const result: Record<string, any> = {}
    
    for (const item of userItems) {
      result[item.dataType] = item.data
    }
    
    return result
  }

  async insertTelemetry(event: string, payload: any): Promise<Row> {
    const row: Row = { 
      id: this.nextId(), 
      ts: new Date().toISOString(), 
      event, 
      payload: JSON.stringify(payload ?? null) 
    }
    this.data.telemetry.push(row)
    this.save()
    return row
  }

  async listTelemetry(limit = 200): Promise<Row[]> {
    return [...this.data.telemetry]
      .sort((a, b) => b.id - a.id)
      .slice(0, limit)
  }

  async insertSuggestion(kind: string, payload: any): Promise<Row> {
    const row: Row = { 
      id: this.nextId(), 
      ts: new Date().toISOString(), 
      kind, 
      payload: JSON.stringify(payload ?? null) 
    }
    this.data.suggestions.push(row)
    this.save()
    return row
  }

  async listSuggestions(limit = 100): Promise<Row[]> {
    return [...this.data.suggestions]
      .sort((a, b) => b.id - a.id)
      .slice(0, limit)
  }

  async getConfig<T = any>(key: string): Promise<T | null> {
    return (this.data.config[key] ?? null) as T | null
  }

  async setConfig(key: string, value: any): Promise<void> {
    this.data.config[key] = value
    this.save()
  }

  // Role invitation methods
  async createInvitation(invitation: Omit<Invitation, 'id'>): Promise<string> {
    const inviteId = `invite-${this.nextId()}`
    const fullInvitation: Invitation = {
      ...invitation,
      id: inviteId
    }
    
    this.data.invitations.push(fullInvitation)
    this.save()
    return inviteId
  }

  async getInvitation(inviteId: string): Promise<Invitation | null> {
    const invitation = this.data.invitations.find((inv: Invitation) => inv.id === inviteId)
    return invitation || null
  }

  async listInvitations(): Promise<Invitation[]> {
    return [...this.data.invitations].sort((a, b) => 
      new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime()
    )
  }

  async updateInvitationStatus(inviteId: string, status: InvitationStatus, acceptedAt?: string): Promise<void> {
    const invitationIndex = this.data.invitations.findIndex((inv: Invitation) => inv.id === inviteId)
    if (invitationIndex >= 0) {
      this.data.invitations[invitationIndex].status = status
      if (acceptedAt && status === 'accepted') {
        this.data.invitations[invitationIndex].acceptedAt = acceptedAt
      }
      this.save()
    }
  }
}
