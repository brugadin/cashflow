import { cents, isPosted } from './ledger'
import type { OneOff, Planned } from './model'

// Only use these groupings for reporting. Changing budgetCategory on ledger
// entries would also change how much is left of a recurring allowance.
const purposeClass = {
  Housing: 'Living costs', Childcare: 'Living costs', Groceries: 'Living costs',
  Insurance: 'Living costs', 'Utilities & phone': 'Living costs', Transport: 'Living costs',
  'Health & care': 'Living costs', 'Taxes & fees': 'Living costs', 'Other bills': 'Living costs',
  'Loans & instalments': 'Debt payments', Travel: 'Wants', 'Dining out': 'Wants',
  Entertainment: 'Wants', 'Sport & fitness': 'Wants', Shopping: 'Wants', Wants: 'Wants',
  Savings: 'Savings', Investments: 'Investments', 'Needs review': 'Needs review',
} as const
export type Purpose = keyof typeof purposeClass
export const purposes = Object.keys(purposeClass) as Purpose[]
const fallback = { fixed: 'Other bills', wants: 'Wants', savings: 'Savings', investments: 'Investments' } as const
const norm = (text = '') => String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[-_‐‑–]/g, ' ').trim()
const mortgage = /\b(mortgage|hypotheek\w*|hypotheken\w*)\b/
const card = /\b(credit ?card (repayment|settlement|payment|aflossing)|ics cards|international card services|aflossing credit ?card)\b/
const trip = /\b(trip|travel|holiday|vacation|vakantie|reis)\b/
const rules: [Purpose, RegExp][] = [
  ['Travel', /^(?:road )?trip (?:estimate|reserve|budget)\b|\b(hotel|accommodation|booking\.com|airbnb|airfare|flights?)\b/],
  ['Housing', mortgage], ['Housing', /\b(rent|huur|housing|huurwoning)\b/],
  ['Childcare', /\b(child ?care|kinderopvang|bso|daycare|kinderdagverblijf)\b/],
  ['Insurance', /\b(insurance|ohra|nationale nederlanden|zorgverzeker\w*|schadeverzeker\w*|verzekering\w*)\b/],
  ['Utilities & phone', /\b(kpn|internet|electricity|utilities|waternet|vattenfall|eneco|ziggo|essent|energy bill|phone bill)\b/],
  ['Taxes & fees', /\b(municipal levy|gemeentebelasting\w*|tax(?:es)?|belastingdienst|bank fees?|interest ing overdraft|kosten (?:ing|oranjepakket|tweede rekeninghouder)|ing (?:shared |personal )?(?:account )?fees?|atm .*fee)\b/],
  ['Loans & instalments', /\b(loan|instalments?|installments?|aflossing|lening|in3)\b/],
  ['Groceries', /\b(groceries|boodschappen|supermarket|albert heijn|ah to go|ah \d{3,}|ah\.nl|lidl|jumbo|aldi|picnic|vomar|hoogvliet|ekoplaza|slagerij|billa|dirk van den broek)\b/],
  ['Transport', /\b(transport|fuel|petrol|gasoline|parking|parkeren|anwb|esso|ov chipkaart|trein|public transit)\b/],
  ['Health & care', /\b(pharmacy|apotheek|dentist|tandarts|barber|kapper|medical)\b/],
  ['Dining out', /\b(restaurant|dining out|eetcafe|pizza|takeaway|thuisbezorgd|uber eats|mcdonald'?s?|starbucks)\b/],
  ['Entertainment', /\b(spotify|netflix|disney\+?|cinema|pathe|videoland|hbo max|xbox game pass|entertainment)\b/],
  ['Sport & fitness', /\b(gym|fitness|sportschool|basic fit|sk sports)\b/],
  ['Shopping', /\b(shopping|bijenkorf|zalando|g2a\.com)\b/],
  ['Wants', /\b(wants|guilt free|discretionary|optional spending)\b/],
]
function infer(tx: Pick<OneOff, 'label'|'budgetCategory'|'spendClass'>) {
  const budget = norm(tx.budgetCategory), label = norm(tx.label)
  const base = tx.spendClass && Object.prototype.hasOwnProperty.call(fallback,tx.spendClass) ? fallback[tx.spendClass] : undefined
  if (trip.test(budget)) return 'Travel'
  if (budget && !/^(?:unclassified|unknown|other|miscellaneous|fixed bills|fixed|wants)$/.test(budget)) {
    return purposes.find(p => norm(p) === budget) ?? rules.find(([,re]) => re.test(budget))?.[0] ?? String(tx.budgetCategory).trim()
  }
  const broad = budget === 'wants' ? 'Wants' : budget === 'fixed bills' || budget === 'fixed' ? 'Other bills' : undefined
  if (/\b(purpose|category) (unconfirmed|unknown|pending)\b/.test(label)) return base ?? broad ?? 'Needs review'
  return rules.find(([,re]) => re.test(label))?.[0] ?? base ?? broad ?? 'Needs review'
}

function priority(tx: Pick<OneOff,'label'|'spendClass'|'budgetCategory'>, category:string, corrected=false) {
  if (category==='Loans & instalments' || (category==='Housing' && mortgage.test(norm(tx.label)))) return 'Debt payments'
  if (!corrected) {
    // Recurrence alone does not make streaming or a gym membership essential.
    if (tx.spendClass==='wants' || norm(tx.budgetCategory)==='wants') return 'Wants'
    if (tx.spendClass==='savings') return 'Savings'
    if (tx.spendClass==='investments') return 'Investments'
    if (tx.spendClass==='fixed' && !['Entertainment','Sport & fitness'].includes(category)) return 'Living costs'
  }
  return Object.prototype.hasOwnProperty.call(purposeClass,category) ? purposeClass[category as Purpose] : 'Needs review'
}

// Only named, recurring discretionary schedules are candidates. Never select
// actual purchases, travel reservations, debt or generic payment processors.
export function optionalRule(p: Planned) {
  if (!p.active || p.type!=='expense' || p.recurrence.kind==='none' || p.overrides?.length || card.test(norm(p.label))) return false
  const label = norm(p.label)
  if (/\b(loan|instalments?|installments?|lening|aflossing|rent|childcare|hypotheek\w*|insurance)\b/.test(label)) return false
  const purpose = infer(p)
  return ['Wants','Entertainment','Sport & fitness','Dining out','Shopping'].includes(purpose) &&
    priority(p,purpose)==='Wants' && !mortgage.test(norm(p.label))
}

export type SpendingItem = {
  key:string; tx:OneOff; amount:number; category:string; priority:string; corrected:boolean
}
export type SpendingGroup = { label:string; amount:number; items:SpendingItem[] }
function group(items:SpendingItem[],field:'category'|'priority') {
  const rows = new Map<string,SpendingGroup>()
  for (const item of items) {
    const label=item[field]
    const row=rows.get(label) ?? {label,amount:0,items:[] as SpendingItem[]}
    row.amount+=item.amount
    row.items.push(item)
    rows.set(label,row)
  }
  for(const row of rows.values()) row.items.sort((a,b)=>b.amount-a.amount || a.tx.date.localeCompare(b.tx.date))
  return Array.from(rows.values()).sort((a,b)=>b.amount-a.amount || a.label.localeCompare(b.label))
}

export function spendingReport(entries:OneOff[],start:string,end:string,goalAccounts:string[]=[],overrides:Record<string,string>={}) {
  const goals = new Set([...goalAccounts,'dr_flights','dr_resort','dr_car','dr_excursions','ski_fund','savings'])
  const items:SpendingItem[]=[], outside:SpendingItem[]=[]
  let recorded=0, planned=0
  for (const tx of entries) {
    if (tx.date<start || tx.date>end || tx.type==='income') continue
    const amount=cents(Math.abs(tx.amount))
    if (!Number.isSafeInteger(amount) || amount<1) continue
    const posted=isPosted(tx)
    // A temporary limit splits a recurring rule. Keep category corrections
    // attached to the original occurrence after both the split and resumption.
    const id=tx.source==='estimate'
      ? tx.id.replace(/(?:-(?:limit|resume)-\d{4}-\d{2}-\d{2})+(?=-\d{4}-\d{2}-\d{2}$)/,'') : tx.id
    const key=JSON.stringify([posted?'posted':tx.source==='manual'?'manual':'plan',id])
    const label=norm(tx.label)
    let category:string
    let corrected=false
    if (tx.type==='transfer') {
      if (tx.treatment || !tx.to || !['personal','shared'].includes(tx.from || '') || ['personal','shared'].includes(tx.to)) continue
      if (tx.to==='invest' || tx.spendClass==='investments') category='Investments'
      else if (goals.has(tx.to) || tx.spendClass==='savings') category='Savings'
      else continue
    } else {
      if (tx.treatment && tx.treatment!=='Card settlement') continue
      const separate=tx.treatment==='Card settlement' || card.test(label) ? 'Card repayments'
        : /\b(loan to|money lent|lent to)\b/.test(label) ? 'Money lent'
        : /\b(geldmaat|cash withdrawal|geldopname|atm withdrawal)\b/.test(label) && !/\bfee\b/.test(label) ? 'Cash withdrawals'
        : undefined
      if (separate) {
        outside.push({key,tx,amount,category:separate,priority:separate,corrected:false})
        continue
      }
      const choice=overrides?.[key]
      corrected=purposes.includes(choice as Purpose)
      category=corrected ? choice : infer(tx)
    }
    const kind=tx.type==='transfer' ? category : priority(tx,category,corrected)
    items.push({key,tx,amount,category,priority:kind,corrected})
    if (posted || tx.source==='manual') recorded+=amount
    else planned+=amount
  }
  return {total:recorded+planned,recorded,planned,groups:group(items,'category'),classes:group(items,'priority'),separate:group(outside,'category')}
}
