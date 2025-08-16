import '../shared/appInsights'
import { getDatabase } from "../shared/db"
import { handleCreateInvitation, handleListInvitations, handleGetInvitation } from "../shared/handlers"
import { AzureFunction, Context, HttpRequest } from "@azure/functions"

const httpTrigger: AzureFunction = async (context: Context, req: HttpRequest): Promise<void> => {
  const db = getDatabase()
  const action = req.params.action

  try {
    let response

    if (req.method === 'POST' && (!action || action === 'create')) {
      // Create new invitation
      response = await handleCreateInvitation(req, context, db)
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
      headers: response.headers,
      body: response.body
    }

  } catch (error) {
    context.log.error("Invites endpoint error:", error)
    context.res = {
      status: 500,
      body: { 
        error: "Internal server error", 
        details: error instanceof Error ? error.message : String(error) 
      }
    }
  }
}

export default httpTrigger
