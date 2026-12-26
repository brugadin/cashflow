// Minimal telemetry helper to centralize calls and stabilize event names.

import { trackEvent } from '../lib/appInsights'
import { monitoredFetch } from '../lib/monitoredFetch'

export type TelemetryEvent =
  | { event:'balance_day_checked'|'insights_opened' }
  | { event:'planner_loaded'|'plan_verified'|'scenario_compared' }
  | { event: 'settings_changed'; settings: any }
  | { event: 'planned_changed'; plannedCount: number }
  | { event: 'date_range_changed'; start: string; end: string }
  | { event: 'ui_toggle'; showCats: any; showScens: any }
  | { event: 'risk_status'; minPersonal: number; overdraftLimit: number; guardrailFloor: number; riskZone: string }
  | { event: 'oneoff_added'; o: any }
  | { event: 'planned_added'; p: any }
  | { event: 'preset_applied'; name: string }
  | { event: 'main_tab_changed'; tab: string }
  | { event: 'editor_panel_changed'; panel: string }
  | { event: 'planned_duplicated'; id: string }
  | { event: 'planned_edited'; id: string }
  | { event: 'safety_fix_applied'; fix: string; [k: string]: any }
  | { event: 'recurring_llm_proposed'; count: number }
  | { event: 'recurring_llm_applied' }
  | { event: 'safety_plan_generated'; actions: number }
  | { event: 'plan_backup_downloaded' }
  | { event: 'plan_backup_restored'; planned: number; oneOffs: number }
  | { event: 'budget_actual_added'; category: string; amount: number }
  | { event: 'budget_actual_removed'; category: string; amount: number }
  | { event: 'planned_subtab_changed'; subtab: string }
  | { event: 'flow_account_filter_changed'; account: string }

let adminTelemetry = false
export function setAdminTelemetry(enabled: boolean) {
  adminTelemetry = enabled
}

export async function sendTelemetry(payload: TelemetryEvent) {
  if (!adminTelemetry) return
  try {
    await monitoredFetch('/api/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: payload.event }),
    })

    // Also track the business event in Application Insights
    trackEvent(payload.event, {
      source: 'frontend-telemetry'
    })

  } catch (error) {
    // Errors are already tracked by monitoredFetch, just ignore here
  }
}
