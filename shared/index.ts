export * from './types'
export * from './database'

// Export all handlers
export { handleConfigRequest } from './handlers/config'
export { handleHealthRequest } from './handlers/health' 
export { handleOptimizerRequest } from './handlers/optimizer'
export { handleSuggestionsRequest } from './handlers/suggestions'
export { handleUserDataRequest } from './handlers/userdata'
