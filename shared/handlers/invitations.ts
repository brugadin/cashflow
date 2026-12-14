import type { ApiContext, ApiRequest, ApiResponse, IDatabase } from '../types'

// Local and shared adapters have no trusted Static Web Apps identity.
// Only the administrator-checked Azure Function may issue or retrieve invitations.
export async function handleInvitationRequest(
  _db: IDatabase, _req: ApiRequest, _context: ApiContext
): Promise<ApiResponse> {
  return { status: 403, body: { error: 'Invitations require the deployed administrator interface' } }
}
