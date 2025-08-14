// Legacy UI simulation removed.
// This stub remains only so historical imports (if any) fail gracefully.
// Autopilot & headless Chromium features were removed in v0.12.
export type UISimResult = {
  outDir: string
  baseUrl: string
  screenshots: string[]
  htmlSnippets: Array<{ url: string; file: string }>
}

export async function runUISimulation(): Promise<UISimResult> {
  return {
    outDir: '',
    baseUrl: '',
    screenshots: [],
    htmlSnippets: []
  }
}
