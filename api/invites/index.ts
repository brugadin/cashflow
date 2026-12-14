import { requireAdministrator } from '../shared/access'
import '../shared/appInsights'
import { getDatabase } from "../shared/db"
import { handleCreateInvitation, handleListInvitations, handleGetInvitation } from "../shared/handlers"
import { AzureFunction, Context, HttpRequest } from "@azure/functions"

const httpTrigger: AzureFunction = async (context: Context, req: HttpRequest): Promise<void> => {
  const actorId = requireAdministrator(context, req)
  if (!actorId) return
  const db = getDatabase()
  const action = req.params.action

  try {
    let response: { status: number, body: unknown }

    if (req.method === 'POST' && (!action || action === 'create')) {
      // Create new invitation
      response = await handleCreateInvitation(req, context, db, actorId)
    } else if (req.method === 'GET' && action === 'reconcile') {
      // List with reconciliation
      response = await handleListInvitations(req, context, db, true)
    } else if (req.method === 'GET' && action) {
      // Get specific invitation
      response = await handleGetInvitation(req, context, db, action)
    } else if (req.method === 'GET') {
      // List all invitations
      response = await handleListInvitations(req, context, db, false)
    } else {
      response = {
        status: 405,
        body: { error: 'Method not allowed' }
      }
    }

    context.res = {
      status: response.status,
      headers: { 'Cache-Control': 'no-store' },
      body: response.body
    }

  } catch (error) {
    context.log.error("Invitation request failed")
    context.res = {
      status: 500,
      body: { 
        error: "Internal server error" 
      }
    }
  }
}

export default httpTrigger
