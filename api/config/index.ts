import '../shared/appInsights'
import { requireAdministrator } from '../shared/access'
import { getDatabase } from '../shared/db'

const isRecord = (value: any) => value !== null && typeof value === 'object' && !Array.isArray(value)

function validSetting(key: string, value: any) {
  if (!isRecord(value) || !Object.keys(value).length) return false
  if (key === 'planner_settings') {
    return Object.entries(value).every(([name, v]) =>
      name === 'autoProtectFloor' ? typeof v === 'boolean' :
      ['guardrailFloor', 'overdraftLimit'].includes(name) && typeof v === 'number' && Number.isFinite(v)
    ) && !(value.overdraftLimit > value.guardrailFloor)
  }
  const fields: Record<string, string[]> = {
    showCats: ['ai', 'tech', 'global'],
    showScens: ['bear', 'base', 'bull'],
    priorities: ['reduceWants', 'smoothEOM', 'keepETF']
  }
  return Object.entries(value).every(([name, v]) =>
    Object.prototype.hasOwnProperty.call(fields, name) && isRecord(v) &&
    Object.entries(v as object).every(([field, flag]) => fields[name].includes(field) && typeof flag === 'boolean'))
}

export default async function (context: any, req: any) {
  if (!requireAdministrator(context, req)) return
  const key = req.params?.key
  const headers = { 'Cache-Control': 'no-store' }
  if (!['planner_settings', 'planner_ui_defaults'].includes(key)) {
    context.res = { status: 404, headers, body: { error: 'Unknown setting' } }
    return
  }
  try {
    if (req.method === 'GET') {
      const value = await getDatabase().getConfig(key)
      context.res = { status: 200, headers, body: { key, value } }
    } else if (req.method === 'PUT') {
      const value = req.body?.value
      if (!validSetting(key, value)) {
        context.res = { status: 400, headers, body: { error: 'Invalid settings' } }
        return
      }
      await getDatabase().setConfig(key, value)
      context.res = { status: 200, headers, body: { key, value, ok: true } }
    } else {
      context.res = { status: 405, headers, body: { error: 'Method not allowed' } }
    }
  } catch {
    context.log.error('Config request failed')
    context.res = { status: 500, headers, body: { error: 'Internal server error' } }
  }
}
