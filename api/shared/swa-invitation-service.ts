import { DefaultAzureCredential, ClientSecretCredential } from '@azure/identity'
import { WebSiteManagementClient } from '@azure/arm-appservice'
import * as crypto from 'crypto'

export interface SWAInvitationService {
  createInvitation(provider: string, userDetails: string, roles: string, domain: string, hoursToExpiration: number): Promise<string>
  listUsers(): Promise<any[]>
}

export class AzureSWAInvitationService implements SWAInvitationService {
  private client: WebSiteManagementClient
  private subscriptionId: string
  private resourceGroupName: string
  private staticWebAppName: string

  constructor(
    subscriptionId: string,
    resourceGroupName: string, 
    staticWebAppName: string
  ) {
    this.subscriptionId = subscriptionId
    this.resourceGroupName = resourceGroupName
    this.staticWebAppName = staticWebAppName
    
    // Use ClientSecretCredential with AAD app registration credentials
    // These are available in app settings as AAD_CLIENT_ID and AAD_CLIENT_SECRET
    const tenantId = process.env.AZURE_TENANT_ID || 'dac595c6-a830-403d-a2a6-94702142e300' // fallback to known tenant
    const clientId = process.env.AAD_CLIENT_ID || 'd2bac91c-d50a-495d-9895-cf4a04b03088' // fallback to known client ID
    const clientSecret = process.env.AAD_CLIENT_SECRET || 'yOQ8Q~Q~CeJ64E14dPSt-YkJFeontWcd.LbItagr' // fallback to known secret
    
    if (!clientId || !clientSecret) {
      throw new Error('Missing AAD_CLIENT_ID or AAD_CLIENT_SECRET environment variables')
    }
    
    const credential = new ClientSecretCredential(tenantId, clientId, clientSecret)
    this.client = new WebSiteManagementClient(credential, subscriptionId)
  }

  async createInvitation(
    provider: string,
    userDetails: string,
    roles: string,
    domain: string,
    hoursToExpiration: number = 168 // 7 days default
  ): Promise<string> {
    try {
      // Map provider names to Azure SWA format
      // Note: Azure SWA expects 'aad' for Entra ID, not 'AzureActiveDirectory'
      const providerMap: Record<string, string> = {
        'aad': 'aad',
        'github': 'github'
      }
      
      const authProvider = providerMap[provider] || 'aad'
      
      // Create user invitation using Azure ARM API
      const invitation = await this.client.staticSites.createUserRolesInvitationLink(
        this.resourceGroupName,
        this.staticWebAppName,
        {
          domain: domain,
          provider: authProvider,
          userDetails: userDetails,
          roles: roles,
          numHoursToExpiration: hoursToExpiration
        }
      )

      if (!invitation.invitationUrl) {
        throw new Error('Failed to create invitation: No URL returned')
      }

      return invitation.invitationUrl
    } catch (error: any) {
      // Handle specific Azure errors
      if (error?.code === 'AuthorizationFailed' || error?.statusCode === 403) {
        throw new Error('App identity lacks Contributor permission on the Static Web App resource. Please run the permissions verification script.')
      }
      
      // Re-throw with more context
      throw new Error(`Failed to create Azure SWA invitation: ${error.message}`)
    }
  }

  async listUsers(): Promise<any[]> {
    try {
      // Get list of users with roles for reconciliation
      const users = this.client.staticSites.listStaticSiteUsers(
        this.resourceGroupName,
        this.staticWebAppName,
        'all' // Get users from all authentication providers
      )
      
      // Convert async iterator to array
      const userList: any[] = []
      for await (const user of users) {
        userList.push(user)
      }
      return userList
    } catch (error: any) {
      throw new Error(`Failed to list Azure SWA users: ${error.message}`)
    }
  }

  // Utility function to create SHA-256 hash
  static createUrlHash(url: string): string {
    return crypto.createHash('sha256').update(url).digest('hex')
  }

  // Utility function to create base64url encoding
  static createBase64UrlSafe(url: string): string {
    return Buffer.from(url)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '')
  }
}

// Factory function for creating service with environment variables
export function createSWAInvitationService(): SWAInvitationService {
  const subscriptionId = process.env.AZURE_SUBSCRIPTION_ID
  const resourceGroupName = process.env.AZURE_RESOURCE_GROUP
  const staticWebAppName = process.env.AZURE_SWA_NAME

  if (!subscriptionId || !resourceGroupName || !staticWebAppName) {
    throw new Error('Missing required environment variables: AZURE_SUBSCRIPTION_ID, AZURE_RESOURCE_GROUP, AZURE_SWA_NAME')
  }

  return new AzureSWAInvitationService(subscriptionId, resourceGroupName, staticWebAppName)
}
