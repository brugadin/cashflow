# Trip‑Aware Cashflow Planner — UX v2 (Goals + Hi‑Fi Mocks)

> Goal: Fund trips & long‑term investing while **never dipping below guardrail**. Make risks obvious and fixes one‑click.

---

## 1) High‑level user flows

### A) First‑time user (onboarding)

1. **Welcome** → explains Guardrail/Overdraft with mini visuals.
2. **Accounts & Goals** → choose accounts (Personal, Shared) + goals (DR flights/resort/car/excursions, Ski fund, Invest).
3. **Income & Top bills** → quick templates to add Salary, Rent, Groceries, ETF, Transfer to Shared.
4. **Set thresholds** → Guardrail floor & Overdraft limit (defaults suggested).
5. **Forecast ready** → lands on Forecast with a **Protect next dip** CTA if risk exists.

### B) Returning user (daily/weekly loop)

1. Land on **Forecast** (Projection tab).
2. Glance **KPI bar**: Next dip, Min personal, Goals progress.
3. Click **Protect next dip** (if risk) → Safety Plan drawer → Apply fix.
4. Else **Adjust plan** → go to **Planned** for edits or **New item** wizard.
5. Check **Allocation** tab for goal progress.

---

## 2) Information architecture

* **Top‑level**: Forecast · Planned · Settings
* **Forecast sub‑tabs**: Projection · Allocation
* **Global controls**: Date range picker (3m/6m/12m), Scenario pills (Base/Bull/Bear), Export.
* **Context drawers/sheets**: Safety Plan · New item wizard · Edit item

---

## 3) Screen mocks (lo‑fi wireframes)

### 3.1 Forecast — Projection (Home)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ KPI Bar:  ⛔ Next dip in 18d (−€1,050)   📉 Min personal: −€2,550 on Oct 28 │
│          🎯 Funding: DR 84% • Ski 62% • Invest 53%         [Protect next dip]│
├────────────────────────────────────────────────────────────────────────────┤
│ Range: [Aug 7, 2025] — [Feb 7, 2026]   3m  6m  12m        Scenarios: Base ⦿ │
│ Series: [◼ Personal] [□ Shared] [□ Total]   Lines: [Guardrail][Overdraft]   │
├────────────────────────────────────────────────────────────────────────────┤
│                     Projection chart (clean, smoothed line)                 │
│      • Salary markers   • Large transfers   • NEXT DIP marker               │
│      • Hover shows tooltip with balance + distance to guardrail             │
└────────────────────────────────────────────────────────────────────────────┘
Tabs: [Projection ▮] [Allocation]
Short note: “Keep balances above the guardrail to stay safe.”
```

**Empty/risk banners**

* If dip found: red banner under KPI bar → mirrors CTA.
* If no dip: green “All clear for next 60 days. Nice!”

---

### 3.2 Forecast — Allocation (End‑of‑range view)

```
┌───────────────────────────────────────────────────────────────────────────┐
│  Donut: Balances at end (2026‑02‑07)                                      │
│  Legend chips: invest • dr flights • dr resort • dr car • dr excursions…  │
├───────────────────────────────────────────────────────────────────────────┤
│  Goal progress list (current period)                                       │
│  [DR Flights] 84% ━━━━━━━━▏      [Ski fund] 62% ━━━━━▏      [Invest] 53%   │
│  Each row: target, current, ETA, accelerate button                         │
└───────────────────────────────────────────────────────────────────────────┘
```

---

### 3.3 Safety Plan (right drawer from “Protect next dip”)

```
┌ Safety Plan ──────────────────────────────────────────────────────────────┐
│ Risk summary: You’ll drop −€1,050 below guardrail on Oct 28.               │
│ One‑click fix (recommended):                                               │
│  ▸ Add €1,050 buffer  (Shared → Personal on Oct 20)  [Apply]               │
│    Impact: +€1,050 safety  •  −€0 goals  •  No change to ETF               │
│ Alternatives (expandable):                                                 │
│  ▫ Shift 3 debits by +2d  →  +€900 safety  •  −€0 goals  [Apply]           │
│  ▫ Reduce Wants cap by €150 this month  →  +€150 safety   [Apply]          │
│  ▫ Pause one ETF cycle (keep plan)  →  +€300 safety   [Apply]              │
│  ▫ Move €200 from DR Excursions (temporary) → +€200 safety [Apply]         │
│ Footer: “Changes will be written to Planned. Undo anytime.”                │
└────────────────────────────────────────────────────────────────────────────┘
```

---

### 3.4 Planned (recurring items overview)

```
┌ Planned ──────────────────────────────────────────────────────────────────┐
│ Search…  [ + New item ]   [Active only ☐]                                  │
│ Groups: Income • Bills • Transfers • Goals                                 │
│────────────────────────────────────────────────────────────────────────────│
│ Income                                                                      │
│  Salary (net)          +€5,130   monthly on day 25   → Account: Personal   │
│ Transfers                                                                   │
│  Transfer to Shared     −€2,500  monthly day 26      Personal → Shared     │
│  Justyna → Shared (LBD) +€2,500  last business day   Account: Shared       │
│ Goals                                                                       │
│  ETF auto‑invest       −€300     monthly day 28      → Account: Invest     │
│  DR Flights            −€400     weekly Tue          → Account: dr_flights │
│ Row actions: [Edit] [Disable] [Remove]                                      │
└────────────────────────────────────────────────────────────────────────────┘
```

**Inline edit pattern**: clicking amount turns into input; cadence is a Select; next occurrence shows exact date.

---

### 3.5 New Item wizard (modal/sheet)

```
┌ New item ─────────────────────────────────────────────────────────────────┐
│ Type:  Income / Bill / Transfer / Goal transfer                            │
│ Account(s):  From ▾  →  To ▾                                               │
│ Amount:  € ____   Sign auto‑derived by type                                │
│ Schedule:  Every ▾  on ▾  (e.g., monthly on last business day)             │
│ Optional: accumulates? (yes/no)  reset day?                                 │
│ Preview panel:                                                              │
│   “Effect on guardrail next 60d: +€450”   Mini sparkline                    │
│ [Cancel]                        [Add item]                                  │
└────────────────────────────────────────────────────────────────────────────┘
```

---

### 3.6 Settings

```
┌ Settings ─────────────────────────────────────────────────────────────────┐
│ Guardrail floor:  € −1,200   [info]                                        │
│ Overdraft limit:  € −1,500   [info]                                        │
│ Auto‑protect overdraft: [On/Off]                                           │
│ Stagger post‑salary debits: [On/Off]  (e.g., +1d Utilities, +2d ETF)       │
│ Scenario defaults: Base (active), Bull, Bear                               │
└────────────────────────────────────────────────────────────────────────────┘
```

---

### 3.7 Weekly snapshots (panel or page)

```
┌ Weekly snapshot (next 4 weeks) ───────────────────────────────────────────┐
│ Week of 2025‑08‑07:  Personal €0 → −€175   Shared €0 → €0   Invest €0     │
│ Risk pill:  SAFE / ⚠︎ CLOSE TO GUARDRAIL / ⛔ BELOW                         │
│ [View full calendar]                                                       │
└───────────────────────────────────────────────────────────────────────────┘
```

---

## 4) Mobile variations

* Header becomes stacked KPI cards; **Protect next dip** is a wide primary button.
* Forecast uses two tabs: **Projection | Allocation**.
* Safety Plan opens as a full‑height **bottom sheet** with large **Apply** buttons.
* Planned list supports **swipe left** for Edit/Disable.
* Export moves into a kebab menu.

---

## 5) Visual language & components

* **Typography**: Inter (24/18/14/12). Generous line height.
* **Color**: neutral grays + single accent; red/orange reserved for risk.
* **Chips**: clickable toggles for series & scenarios.
* **Cards**: rounded‑xl, soft shadow, 16–20px padding.
* **Icons**: calendar, trend, shield; minimal and purposeful.
* **Shadcn/UI** mapping: Card, Button, Input, Label, Select, Tabs, Sheet/Drawer, Toast.

---

## 6) States & microcopy

* **Risk present**: “Dips in 18 days (−€1,050). Fix it now.”
* **All clear**: “Safe for 60 days. Keep funding goals.”
* **Empty**: “Start with salary and 3 bills. Use templates.”
* **Undo** toast after Safety Plan apply: “Transfer scheduled. \[Undo]”.

---

## 7) Success metrics (what to measure)

* Time‑to‑first‑forecast (<3 min).
* % sessions that trigger **Protect next dip** and apply a fix.
* Days with risk detected vs days resolved.
* Goal progress velocity after applying plans.

---

## 8) Implementation notes

* Keep everything single‑page with tabs; open drawers/sheets for actions.
* Persist state to localStorage; provide **Reset** preset for demo data.
* Use Recharts for chart; keep one main series by default; chips toggle others.

---

### Appendix: Accumulating vs non‑accumulating buckets

* **Resets monthly**: Groceries, Wants, Shared bills, Personal fixed.
* **Accumulates**: Invest, DR buckets, Ski fund. Show progress bars; allow “accelerate” action.

---

**End.** Feel free to mark up this doc and we’ll iterate the wireframes or turn them into hi‑fi mocks next.

---

## v2 Highlights (Goals + Hi‑Fi)

* Added a full **Goals system** (target amount, optional target date, starting balance, priority, auto‑contribution rules, borrow rules, and progress/ETA math).
* Converted core screens to **hi‑fidelity mocks/spec** with spacing, tokens, and component mapping (shadcn/Tailwind).
* Updated flows to make **Goals first‑class** alongside Forecast and Planned.

---

## 0) Design system (hi‑fi tokens)

* **Typography** (Inter): H1 24/32 semi; H2 20/28 semi; H3 16/24 semi; Body 14/22 reg; Caption 12/18 reg.
* **Color tokens**: `--accent:#2563eb` (primary), `--risk:#ef4444`, `--warn:#f59e0b`, `--ok:#16a34a`, neutrals `--ink:#0f172a`, surfaces `#fff/#f8fafc`.
* **Radius**: `rounded-2xl` for cards, `rounded-full` for chips.
* **Shadow**: `shadow-sm` (cards), `shadow-md` (drawers/sheets).
* **Spacing scale**: 4‑pt grid (8/12/16/20/24).
* **Icon size**: 16/20.

---

## 1) Updated information architecture

**Primary tabs:** Forecast · Goals · Planned · Settings

* **Forecast**: Projection & Allocation sub‑tabs, KPI bar, Protect next dip.
* **Goals**: New hub for creation, tracking, acceleration, and borrow/return.
* **Planned**: Recurring cashflow + goal contributions.
* **Settings**: Guardrail/Overdraft defaults, scenario prefs.

---

## 2) Goals model (data & logic)

```
Goal {
  id, name, emoji/icon, color,
  targetAmount: number,
  targetDate?: Date,             // optional deadline
  startingBalance: number,       // seed
  priority: 1..5,                // used for rebalancing order
  autoContribution?: { amount: number, cadence: 'weekly'|'monthly', day: number|'LBD' },
  accountId: 'dr_flights'|'dr_resort'|'dr_car'|'dr_excursions'|'ski_fund'|'invest'|string,
  allowBorrowFrom: boolean,      // safety plan can tap
  borrowLimitPct?: number,       // e.g. 30% of current balance
  notes?: string
}
// Derived each render:
currentBalance = startingBalance + Σ(contributions) − Σ(withdrawals)
eta = dateWhen(balance reaches targetAmount under Base scenario)
requiredMonthly = (targetAmount − currentBalance) / monthsUntil(targetDate) // if targetDate set
onTrack = targetDate ? requiredMonthly ≤ plannedMonthly : true
```

---

## 3) User flows (updated)

### A) First‑time

1. **Welcome** → Guardrail concept.
2. **Accounts & Goals** (NEW) → choose templates (DR flights/resort/car/excursions, Ski, Invest) or add custom.
3. **Set goal details** quickly per template (target amount, optional date, seed).
4. **Income & Top bills** → add salary + 3 bills.
5. **Auto‑contributions** → suggested per goal (computed from date/target; user can edit).
6. Land on **Forecast** with KPI bar and Protect next dip.

### B) Returning

1. Land on **Forecast**; if risk, tap **Protect next dip**.
2. Visit **Goals hub** to adjust targets/dates or accelerate.
3. **Planned** for recurring changes.

### C) Goal creation/edit

* From Goals hub → **Add goal** → 3‑step wizard:

  1. **Basics**: Name, icon, color, account; starting balance.
  2. **Target**: Amount and optional date → show **requiredMonthly**.
  3. **Funding**: Auto‑contribution (amount + cadence + day), priority, **allowBorrowFrom** (+ limit).
     Preview panel shows mini projection and ETA. Save writes a contribution row into **Planned**.

---

## 4) Hi‑fi screen mocks/spec

### 4.1 Forecast — Projection (Home)

* **KPI bar** (card, 16px padding):

  * Chip `⛔ Next dip in 18d (−€1,050)` (risk color)
  * Chip `📉 Min personal −€2,550 on Oct 28`
  * Chip `🎯 Goals on‑track: 4/6`
  * Primary Button `[Protect next dip]` (accent, md, w‑44)
* **Controls row**: Date range pickers, 3m/6m/12m pills, Scenario pills (Base default), Series chips (`Personal` active; `Shared`, `Total` off).
* **Chart card**: 24px top/btm padding, thin dashed guardrail/overdraft lines, markers for salary & large transfers; next‑dip flag.
* **Secondary**: link to **Allocation** tab.

### 4.2 Forecast — Allocation

* Donut (60% of card width), legend as chips below.
* **Progress list**: each goal as row with progress bar, `ETA` or `Due in Xd`, status pill (`On‑track`, `Behind 2m`). Actions: `Accelerate`, `Edit`.

### 4.3 Goals — Hub (NEW)

```
Header:  Goals  [ + Add goal ]
Grid (3 cols desktop / 1 col mobile) of Goal Cards:
 ┌───────────────────────────────┐
 │  ✈️ DR Flights        Due: Mar 15, 2026  │
 │  Ring 84%   €1,680 / €2,000             │
 │  ETA: Feb 2026  •  On‑track             │
 │  Auto: €100 weekly (Tue)                │
 │  Actions: [Accelerate] [Edit] [⋯]       │
 └───────────────────────────────┘
```

* Cards use `shadow-sm`, `rounded-2xl`, 16px padding; ring uses accent per goal color.

### 4.4 Goal Detail (sheet/drawer)

* Header with icon/name; secondary delete.
* **Progress ring + numbers**; **Delta panel**: requiredMonthly vs planned.
* Sliders:

  * **Monthly contribution** slider shows impact badge `ETA → Jan 2026`.
  * **Target date** picker recomputes requiredMonthly.
* Toggles: `Allow borrow` + `Limit %`.
* Buttons: `Save` (accent), `Withdraw`, `Deposit` (both open quick actions that create one‑off movements in Planned).

### 4.5 New Goal Wizard (modal, 720px wide)

Step 1 **Basics** → Step 2 **Target** → Step 3 **Funding** with right‑side Live Preview sparkline and “Effect on guardrail next 60d”.

### 4.6 Planned (updated)

* Groups: **Income • Bills • Transfers • Goal contributions**.
* Goal rows are auto‑generated from each goal’s Funding step (e.g., `DR Flights • −€100 weekly Tue → dr_flights`). Inline edit allowed.
* Conflict badge if many debits cluster near salary; quick `Stagger` action.

### 4.7 Safety Plan (drawer)

* Keeps one‑click **Buffer transfer**.
* Adds **Goal‑aware options**:

  * `Temporarily borrow €X from [Goal] (limit 30%)` → auto schedule return next salary.
  * `Defer this week’s [Goal] contribution` (shows minimal impact on ETA).
  * `Accelerate Shared → Personal for 2 weeks`.
* Each option shows chips with **Safety + Goal impact**.

### 4.8 Mobile variants

* Goals hub → single‑column cards, progress ring top‑left; actions stacked.
* Goal Detail → full‑height sheet with big `Save` and `Accelerate`.

---

## 5) Calculations & rules (for engineering)

* **requiredMonthly** only if `targetDate` present. If monthsUntil ≤ 0, show `Past due` and suggest `Accelerate` amount (target − balance).
* **Borrow** never crosses Guardrail/Overdraft protection and respects `borrowLimitPct` per goal.
* **Acceleration** creates a one‑off contribution movement in Planned for current period.
* **On‑track** thresholds: within ±5% of requiredMonthly (configurable).

---

## 6) Microcopy (goal‑aware)

* Forecast risk: “Dips in 18 days (−€1,050). Fix it now.”
* Goal behind: “Behind by €120/m to hit Mar 15, 2026. Add €30/w?”
* Borrow confirm: “We’ll borrow €200 from Ski fund and auto‑return on payday.”

---

## 7) Success metrics (updated)

* % of users who **create at least one goal** in first session.
* % of sessions with **on‑track goals** (improving week over week).
* Time from risk detection → **applied fix**.

---

## 8) Component mapping (shadcn/ui)

* Tabs, Card, Button, Input, Label, Select, Drawer/Sheet, Dialog, Slider, Progress, Badge, Tooltip, Toast.
* Recharts: LineChart (spline), PieChart (donut), RadialBar for goal rings.

---

**End v2.**
