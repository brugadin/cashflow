"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const { requireAdministrator } = require('../shared/access');
require('../shared/appInsights');
const { getDatabase } = require("../shared/db");
// Historic payloads may contain financial data. Only expose known action names
// and fixed navigation choices in the history view. Never return free text.
const nameOnlyEvents = new Set(['balance_day_checked', 'insights_opened'])
const actionNames = new Set([
  ...nameOnlyEvents,
  'planner_loaded', 'plan_verified', 'scenario_compared', 'settings_changed', 'planned_changed', 'date_range_changed', 'ui_toggle', 'risk_status',
  'oneoff_added', 'planned_added', 'preset_applied', 'main_tab_changed', 'editor_panel_changed',
  'planned_duplicated', 'planned_edited', 'safety_fix_applied', 'recurring_llm_proposed',
  'recurring_llm_applied', 'safety_plan_generated', 'plan_backup_downloaded', 'plan_backup_restored',
  'budget_actual_added', 'budget_actual_removed', 'planned_subtab_changed', 'flow_account_filter_changed'
])
const choices = new Map([
  ['main_tab_changed', ['tab', ['budgets', 'goals', 'planned', 'chat', 'editor']]],
  ['editor_panel_changed', ['panel', ['balances', 'settings']]],
  ['planned_subtab_changed', ['subtab', ['flow', 'edit']]],
  ['preset_applied', ['name', ['minimal', 'investing', 'detailed']]]
])

function historyEntry(row) {
  const { id, ts, event, payload } = row
  let view
  const choice = choices.get(event)
  if (choice && payload) {
    try {
      const value = JSON.parse(payload)?.[choice[0]]
      if (choice[1].includes(value)) view = value
    } catch { /* Older records can lack structured details. */ }
  }
  return { id, ts, event: actionNames.has(event) ? event : 'other', view }
}

exports.default = async function (context, req) {
    if (!requireAdministrator(context, req)) return;
    const db = getDatabase();
    try {
        if (req.method === "POST") {
            const { event, ...payload } = req.body || {};
            if (typeof event !== 'string' || !event.trim() || event.length > 128) {
                context.res = {
                    status: 400,
                    body: {
                        error: "Missing event field"
                    }
                };
                return;
            }
            const record = await db.insertTelemetry(event, nameOnlyEvents.has(event) ? {} : payload);
            context.res = {
                status: 200,
                headers: {
                    'Cache-Control': 'no-store'
                },
                body: {
                    ok: true,
                    id: record.id,
                    ts: record.ts
                }
            };
        } else if (req.method === "GET") {
            const limit = Math.max(1, Math.min(200, parseInt(req.query?.limit, 10) || 200));
            if (req.query?.view === 'history') {
              const before = req.query.before
              const headers = { 'Cache-Control': 'no-store' }
              if (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d*$/.test(before)
                  || !Number.isSafeInteger(Number(before)))) {
                context.res = { status: 400, headers, body: { error: 'Invalid history cursor' } }
                return
              }
              // Cosmos already reads one capped aggregate, newest sequence first.
              // An exclusive sequence cursor stays stable when new events arrive.
              const retained = await db.listTelemetry(5000)
              const older = before === undefined ? retained : retained.filter(row => row.id < Number(before))
              const items = older.slice(0, limit).map(historyEntry)
              const nextBefore = older.length > items.length ? items[items.length - 1].id : null
              context.res = { status: 200, headers, body: { items, nextBefore, total: retained.length } }
              return
            }
            const telemetry = await db.listTelemetry(limit);
            context.res = {
                status: 200,
                headers: {
                    'Cache-Control': 'no-store'
                },
                body: telemetry
            };
        } else {
            context.res = {
                status: 405,
                body: {
                    error: "Method not allowed"
                }
            };
        }
    } catch (error) {
        context.log.error("Telemetry endpoint error:", error);
        context.res = {
            status: 500,
            body: {
                error: "Internal server error"
            }
        };
    }
}
