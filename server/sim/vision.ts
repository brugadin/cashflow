// Legacy vision-based UX suggestion module removed in v0.12.
// This stub is retained only for backward compatibility.
export type VisionSuggestion = {
  type: 'feature' | 'ux' | 'info'
  title: string
  detail: string
  configKey?: string
  configPatch?: Record<string, any>
}

export async function analyzeScreenshotsAndSuggest(): Promise<VisionSuggestion[]> {
  return [
    { type: 'info', title: 'Vision disabled', detail: 'Autopilot & vision features were removed.' }
  ]
}
