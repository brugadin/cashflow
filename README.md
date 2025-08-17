# Cashflow Planner

[![Deploy Static Web App](https://github.com/brugadin/cashflow/actions/workflows/deploy-static-web-app.yml/badge.svg)](https://github.com/brugadin/cashflow/actions/work### Goals System Integration
The application features a comprehensive Goals system that seamlessly integrates custom savings accounts throughout the entire interface:

**Core Features:**
- **Custom Account Creation**: Users can create savings goals with custom `accountId` fields (e.g., "emergency_funds", "vacation_2025")
- **Dynamic Account Integration**: All account dropdowns throughout the application automatically include goal accounts
- **Deduplication Logic**: Advanced Set-based deduplication prevents duplicate entries when goal accounts match base accounts
- **Comprehensive UI Integration**: Goal accounts appear in:
  - Planned expense/transfer forms
  - One-off transaction forms  
  - Edit transaction dialogs
  - Balance pie charts and visualizations
  - All account selection interfaces

**Technical Implementation:**
```typescript
// Centralized helper with automatic deduplication
function getAllDynamicAccounts(goals?: GoalModel[]): string[] {
  const baseAccounts = ['personal','shared','invest','dr_flights','dr_resort','dr_car','dr_excursions','ski_fund']
  const goalAccounts = goals ? goals.map(g => g.accountId).filter((id): id is string => !!id) : []
  // Use Set to remove duplicates in case goal accounts overlap with base accounts
  return [...new Set([...baseAccounts, ...goalAccounts])]
}
```

**React Key Fix:**
Resolved critical React warnings about duplicate keys by implementing proper deduplication logic, ensuring each account appears only once in dropdown menus while maintaining full functionality.

## Technical Noteslows/deploy-static-web-app.yml)

Production (Azure Static Web Apps): https://cashflow.brugadin.com

A trip-aware personal cashflow planner with AI-driven optimization suggestions.

## Architecture

- **Frontend**: React + Vite + TypeScript + Tailwind CSS
- **Backend**: Azure Functions v3 (Node.js) integrated with Azure Static Web Apps
- **Authentication**: Azure AD (Entra ID) with custom role enforcement
- **AI Integration**: OpenAI API for intelligent financial suggestions
- **Deployment**: GitHub Actions with automated health verification

## Features

- 📊 **Financial Modeling**: Account balances, recurring items, one-time transactions
- 📈 **Simulation Engine**: Visualize cash flows with interactive charts (Recharts)
- 🎯 **Goals System**: Custom savings goals with dynamic account integration across all dropdowns
- 🤖 **AI Chat**: Natural language query interface powered by OpenAI for financial insights
- 🤖 **AI Suggestions**: OpenAI-powered recommendations for financial optimization
- 🔒 **Secure Access**: Azure AD authentication with administrator role requirement
- 📱 **Responsive Design**: Mobile-friendly interface with Tailwind CSS
- 📊 **Analytics**: Comprehensive telemetry collection for usage insights with optimized aggregation
- 🎯 **Safety Advisor**: Automatic overdraft detection with protective measures
- 💰 **Budget Tracking**: Monthly budget categories with overspend alerts and progress indicators
- 🎯 **Conscious Spending**: Classification system for Fixed/Investments/Savings/Wants
- 📊 **Dynamic Account Management**: Seamless integration of custom goal accounts throughout UI

## AI Chat Integration

The application features an intelligent chat interface powered by OpenAI that allows users to query their financial data using natural language.

### Chat Capabilities

**Current Balance Queries**:
- "What's my current balance?"
- "Show me all account balances"
- "How much money do I have in my Personal account?"

**Transaction History**:
- "What transactions did I make this month?"
- "Show me my recent expenses"
- "What did I spend on groceries?"

**Goal Progress**:
- "How are my savings goals progressing?"
- "Am I on track with my emergency fund?"
- "Show me my goal status"

**Spending Analysis**:
- "Analyze my spending patterns"
- "What category do I spend the most on?"
- "Should I be worried about my expenses?"

**Income Tracking**:
- "How much did I earn this month?"
- "Show me my income sources"

**Complex Financial Insights**:
- "How can I improve my savings rate?"
- "What's my biggest expense this month?"
- "When will I reach my savings goals?"

### Technical Implementation

- **OpenAI Integration**: Uses GPT-4o for intelligent question analysis and response generation
- **Conversation Memory**: Maintains chat history for contextual responses
- **Rich Financial Context**: AI receives complete account balances, transaction history, and goal data
- **Structured Responses**: JSON format with confidence scoring and source attribution
- **Graceful Fallbacks**: Rule-based responses when OpenAI API is unavailable
- **Real-time Data**: Chat queries use live projection data including current balances and recent transactions

### Configuration

The chat feature requires OpenAI API configuration:

```env
OPENAI_API_KEY=sk-...     # Required for AI chat functionality
OPENAI_MODEL=gpt-4o       # Recommended model for best results
```

Without these environment variables, the chat will fall back to rule-based responses for basic queries.

## Configure environment

### Local Development
Frontend development only (API requires Azure Functions):

```bash
# Install dependencies
npm install

# Start development server
npm run dev
# Frontend available at http://localhost:5173
```

### Environment Variables
Create `.env` file for AI features (OpenAI Chat Integration and Suggestions):

```env
OPENAI_API_KEY=sk-...   # Required for AI chat and suggestions; fallback to heuristics without
OPENAI_MODEL=gpt-4o     # OpenAI model (gpt-4o recommended)
```

For production Application Insights monitoring:
```env
APPLICATIONINSIGHTS_CONNECTION_STRING=InstrumentationKey=...;IngestionEndpoint=...;LiveEndpoint=...;ApplicationId=...
```

**Note**: Local API development requires Azure Functions Core Tools or deployment to Azure.

## API Endpoints

### Public Endpoints
- `GET /api/health` - Service health check
- `GET /api/config/{key}` - Retrieve configuration values
- `PUT /api/config/{key}` - Update configuration values

### Protected Endpoints (Azure AD Authentication Required)
- `POST /api/chat` - AI-powered financial chat interface with OpenAI integration
- `POST /api/optimizer/simulate` - Run financial simulations
- `POST /api/optimizer/suggest` - Generate AI optimization suggestions  
- `POST /api/optimizer/recurring-adjustments` - Get recurring payment recommendations
- `POST /api/optimizer/safety-plan` - Generate overdraft protection plans
- `GET /api/suggestions` - List saved suggestions
- `POST /api/suggestions` - Create new suggestions
- `PUT /api/suggestions/apply` - Apply selected suggestions
- `GET /api/telemetry` - Retrieve usage analytics
- `POST /api/telemetry` - Submit telemetry data

## Admin Interface

Access the admin panel at `/admin` to:
- 📊 **View Telemetry**: Inspect user interaction analytics
- 🤖 **Manage Suggestions**: Review and apply AI-generated recommendations  
- ⚙️ **Configure Settings**: Adjust application parameters
- 🔍 **Monitor Usage**: Track feature adoption and performance metrics

**Note**: Removed autopilot/vision simulation features in v0.12 for simplified codebase.

## Authentication & Access

The application uses **Azure AD (Entra ID)** with custom role enforcement:

### Role Requirements
- **Administrator Role**: Required for all application access
- **Custom Role**: `administrator` role must be assigned via Azure CLI

### User Management
```bash
# Invite user with administrator role
az staticwebapp users invite \
  --name cashflow-swa \
  --resource-group mealplan \
  --authentication-provider AzureActiveDirectory \
  --user-details user@example.com \
  --roles "administrator" \
  --invitation-expiration 7

# List current users and roles
az staticwebapp users list --name cashflow-swa --resource-group mealplan

# Logout (clear auth cookies)
# Navigate to: https://cashflow.brugadin.com/.auth/logout
```

### Troubleshooting Authentication
1. **403 Forbidden**: Ensure user has `administrator` role assigned
2. **Infinite Redirects**: Clear browser cookies and re-login
3. **Role Verification**: Check `/.auth/me` endpoint in browser console:
   ```js
   fetch('/.auth/me').then(r=>r.json()).then(d=>console.log(d[0].userRoles))
   ```

### Troubleshooting

### Common Issues
- **No OpenAI Key**: AI suggestions fall back to safe heuristic recommendations
- **403 Access Denied**: User missing `administrator` role assignment
- **API Errors**: Functions may have cold start delay (~2-3 seconds)
- **Build Failures**: Check GitHub Actions logs for Azure Functions deployment status

### Development & Debugging Tools
- **Port Conflicts**: Use different ports or kill existing processes
- **TypeScript Errors**: Ensure `@azure/functions ^3.5.1` for v3 model compatibility
- **Function Routing**: Verify `function.json` bindings match expected routes
- **Risk Detection Debug**: Use `debug-dip-detection.cjs` to verify dip detection logic
- **Transaction Verification**: Use `test-fixed-dip-logic.cjs` to test edge cases
- **Balance Analysis**: Debug scripts available for investigating calculation discrepancies
- **React Key Warnings**: Resolved via Set-based deduplication in dynamic account selection
- **Dynamic Account Integration**: All account dropdowns use `getAllDynamicAccounts(goals)` helper function

### Production Monitoring
- **Health Check**: `curl https://cashflow.brugadin.com/api/health`
- **GitHub Actions**: Monitor deployment status and build logs
- **Azure Portal**: Check Function Apps logs in `cashflow-swa` resource

## Deployment

### GitHub Actions Pipeline
Automated deployment to Azure Static Web Apps on every push to `main`:

1. **Frontend Build**: Vite production build (`npm run build`)
2. **API Build**: Azure Functions TypeScript compilation
3. **Health Verification**: Automated endpoint testing post-deployment
4. **Custom Domain**: SSL certificate management for cashflow.brugadin.com

### Manual Deployment Commands

#### Custom Domain Management
```bash
# Add custom domain
az staticwebapp hostname set \
  --name cashflow-swa \
  --resource-group mealplan \
  --hostname cashflow.brugadin.com

# List configured domains
az staticwebapp hostname list \
  --name cashflow-swa \
  --resource-group mealplan -o table

# Check SSL certificate status
az staticwebapp hostname get \
  --name cashflow-swa \
  --resource-group mealplan \
  --hostname cashflow.brugadin.com
```

#### Security Token Management
```bash
# Regenerate deployment token (if compromised)
az staticwebapp secrets reset-api-key \
  --name cashflow-swa \
  --resource-group mealplan \
  --query properties.apiKey -o tsv

# Update GitHub secret with new token
gh secret set AZURE_STATIC_WEB_APPS_API_TOKEN --body <NEW_TOKEN>
```

### Architecture Details
- **Static Assets**: Deployed to Azure CDN with global distribution
- **API Functions**: Azure Functions v3 runtime (Node.js 18)
- **Authentication**: Integrated Azure AD provider with Static Web Apps
- **SSL/TLS**: Automatic certificate provisioning and renewal
- **Custom Domain**: DNS CNAME pointing to Azure Static Web Apps endpoint

## Technical Architecture

### Frontend Architecture
- **React 18 + TypeScript**: Modern component-based UI with full type safety
- **State Management**: Database-backed persistence with offline fallback using custom hooks
- **Dynamic Account System**: Centralized `getAllDynamicAccounts()` helper with Set-based deduplication
- **UI Components**: Tailwind CSS with custom component library for consistent design
- **Charts & Visualization**: Recharts integration for interactive financial projections
- **Real-time Sync**: Loading states and sync indicators with comprehensive data validation

### Backend Architecture (Dual Setup)
- **Production**: Azure Functions v3 with JSON file persistence
- **Development**: Express.js server using shared business logic
- **Shared Logic**: `shared/` directory with reusable handlers, types, and database utilities
- **API Design**: RESTful endpoints with consistent error handling and response patterns
- **Authentication**: Azure AD integration (temporarily disabled for testing)

### Database & Persistence
- **Primary Storage**: Local JSON file (`data.sqlite`) with structured data organization
- **User Data**: Comprehensive CRUD operations for accounts, planned transactions, goals, preferences
- **Telemetry**: Optimized single-document aggregation with event capping and concurrency handling
- **Sync Architecture**: Real-time synchronization with offline support and conflict resolution
- **Migration**: Automatic localStorage to database migration for existing users

### Azure Functions v3 Migration
This project uses **Azure Functions v3 programming model** for Static Web Apps compatibility:

- **Why v3**: Azure Functions v4 has compatibility issues with Static Web Apps
- **Structure**: Each function requires `function.json` + `index.ts` files
- **Exports**: Use `export default` pattern (not v4 `app.http()` pattern)
- **Parameters**: Access via `req.params` (not `context.bindingData`)

### Dependencies
- **Frontend**: React 18, Vite, TypeScript, Tailwind CSS, Recharts
- **Backend**: @azure/functions ^3.5.1, OpenAI ^5.12.2
- **Removed**: Playwright, Chromium, Archiver (autopilot features eliminated)
- **Architecture**: Dual development setup - Express.js local server + Azure Functions production

### Data Storage
- **Current**: Local JSON file storage (`data.sqlite`) for Azure Functions
- **Performance**: Optimized telemetry with single aggregate document and event capping
- **Limitation**: Azure Functions file system storage resets on deployments
- **Migration Path**: Consider Azure Cosmos DB or Table Storage for production scaling
- **Dynamic Accounts**: Goals system enables custom account creation throughout application

---

**Last Updated**: August 16, 2025 (v0.43)  
**Production Status**: ✅ Fully Operational  
**Known Issues**: None  

## Invitation & Role System (Overview)
Implemented secure administrator‑role invitation workflow:
- Admin UI panel ( `/admin` ) to create, list, and monitor invitations (Azure ARM integration)
- Self‑contained public invite page `/invite` (anonymous) with base64url decoding + validation
- Azure Static Web Apps role assignment via generated ARM URL + share link
- Cosmos persistence (invitations collection) with status reconciliation
- Anonymous routing exceptions in `staticwebapp.config.json` for `/invite` & `/invite.html`

Admin workflow:
1. Create invitation (email/provider/roles/expiry) → share link auto‑generated
2. User opens `/invite?i=...` → sees decoded details → Accept → redirected to Azure to complete
3. On success, role `administrator` appears in `/.auth/me` and user gains app access

Key files: `src/pages/Admin.tsx`, `public/invite.html`, `api/invites/`, `api/shared/swa-invitation-service.ts`.

## Application Insights (Monitoring Summary)
Frontend (`VITE_APPLICATIONINSIGHTS_CONNECTION_STRING`) + Functions backend (`APPLICATIONINSIGHTS_CONNECTION_STRING`) instrumented for:
- Page views, custom telemetry events, dependency (fetch) timings, exceptions
- Function executions, Cosmos/HTTP dependencies, live metrics
Initialization only in production builds. See (merged) former `APPLICATION_INSIGHTS_SETUP.md` guidance for environment variable configuration & verification steps.

## Production Deployment Validation Snapshot (Aug 16 2025)
- Static Web App deployed at https://cashflow.brugadin.com (custom domain active)
- Anonymous pages: `/invite`, `/invite.html`, `/403.html`, `/api/health`
- Auth‑gated SPA + admin rewrite working; routes served with correct MIME types after `/assets/*` explicit route fix.
- Bundle ~817 KB JS, CSS ~29 KB; health endpoint returns `{ ok: true }`.

## Role Invitation Setup (Condensed)
Environment (subscription: 1d916945-7fa6-427f-bef7-a3624b769cd8, RG: mealplan, SWA: cashflow-swa, tenant: dac595c6-a830-403d-a2a6-94702142e300).
Required app settings (representative): AZURE_CLIENT_ID / SECRET, AZURE_TENANT_ID, AZURE_SUBSCRIPTION_ID, COSMOSDB connection, SWA identifiers.
CLI invite example:
```bash
az staticwebapp users invite \
  --name cashflow-swa \
  --resource-group mealplan \
  --authentication-provider AzureActiveDirectory \
  --user-details user@example.com \
  --roles "administrator" \
  --invitation-expiration 7
```

Accept flow uses share link: `https://cashflow.brugadin.com/invite?i=<encoded>`

## Implementation Completeness (Invitations)
- Admin UI: form (provider, email, roles, expiration) + table with status badges + copy buttons.
- API: `POST /api/invites`, `GET /api/invites`, `GET /api/invites/{id}` (ARM + Cosmos)
- Service: `swa-invitation-service` handles ARM list/create, status reconciliation.
- Security: Creation restricted to `administrator`, acceptance page anonymous.
- Error handling: clear client messages (invalid / expired / already accepted).

Future enhancements (optional): email dispatch, bulk CSV invites, analytics, per‑role expiry policies.

## Recent Updates

### v0.35 - Conscious Spending Double Counting Fix (August 15, 2025)
- **CRITICAL BUG FIX**: Resolved conscious spending pie chart showing inflated amounts due to double counting when budget actuals were entered
- **ISSUE RESOLVED**: Chart was incorrectly displaying €500 instead of €300 for normal spending scenarios, causing user confusion about actual spending patterns
- **ROOT CAUSE**: Both budget actual transactions AND corresponding planned transactions were independently adding amounts, resulting in double counting
- **SOLUTION IMPLEMENTED**: Refactored conscious spending calculation to process each budget category exactly once:
  1. **Budget Processing First**: Add full planned amount + overspend (if any) for categories with budget actuals
  2. **Smart Transaction Skipping**: Skip regular planned transactions that belong to budget categories already processed
  3. **Helper Function**: Added `getBudgetCategoryForTransaction()` to identify which transactions belong to budget categories
- **FILES MODIFIED**: `src/planner/Planner.tsx` - Completely rewrote conscious spending logic (~450-570 lines)
- **VERIFIED RESULTS**: 
  - ✅ €100 budget actual now correctly shows €300 total (full planned amount)
  - ✅ €420 budget actual (overspend) correctly shows €420 total (€300 planned + €120 overspend)
  - ✅ Eliminated all double counting scenarios that were inflating pie chart totals
- **USER IMPACT**: Conscious spending pie chart now provides accurate financial insights instead of confusing inflated amounts

### v0.34 - Goals Progress Calculation Fix (August 15, 2025)
- **FIXED GOALS CALCULATION BUG**: Resolved critical issue where custom goal accounts (like "emergency_funds") showed NaN values and broken progress bars
- **ROOT CAUSE SOLVED**: Static AccountId type system was preventing dynamic goal accounts from being included in simulation data
- **DYNAMIC ACCOUNT SYSTEM IMPLEMENTED**: Replaced static AccountId union type with flexible string type while maintaining backwards compatibility
- **INTEGRATION FIX**: Added `ensureAccountsForGoals()` calls to main projection and KPI simulation pipelines to automatically create missing goal accounts
- **COMPREHENSIVE SOLUTION**: Updated 5 key areas in Planner component - main projection, KPI projection, goals tab validation, goal tracking, and error handling
- **USER EXPERIENCE IMPROVED**: Custom goals now show proper progress tracking instead of configuration warnings
- **TYPE SAFETY MAINTAINED**: Introduced CoreAccountId for backwards compatibility while enabling dynamic account creation
- **TECHNICAL BENEFITS**: Eliminated TypeScript compilation errors, automatic account management, future-proof architecture for any custom goal accounts

### v0.33 - Dynamic Account Selection & React Key Deduplication Fix (August 15, 2025)
- **DYNAMIC GOALS INTEGRATION**: Implemented comprehensive dynamic account system enabling goal accounts (e.g., "emergency_funds") to appear in all account dropdowns throughout the application
- **REACT KEY DEDUPLICATION FIX**: Resolved critical React warning about duplicate keys in Select components caused by goal accounts overlapping with base accounts (e.g., `dr_flights` appearing twice)
- **COMPREHENSIVE ACCOUNT DROPDOWN FIXES**: Replaced all 5 hardcoded AccountId arrays with centralized `getAllDynamicAccounts(goals)` helper function using `Set` deduplication
- **TYPE SAFETY MAINTAINED**: Removed restrictive AccountId union type constraints while preserving TypeScript compilation and runtime safety
- **LOCATIONS FIXED**: endBalancesData pie chart (line 495), AddOneOffForm (lines 1100, 1503), AddPlannedForm (1584), EditPlannedDialog (1699)
- **HELPER FUNCTION**: Created `getAllDynamicAccounts()` with automatic deduplication: `[...new Set([...baseAccounts, ...goalAccounts])]`
- **GOALS PARAMETER INTEGRATION**: Updated AddOneOffForm component signature to accept and use goals parameter for dynamic account generation
- **PRODUCTION VERIFIED**: Frontend builds successfully, all account dropdowns now properly display goal accounts without duplicate key warnings

### v0.32 - Telemetry Aggregation (August 15, 2025)
- Migrated Cosmos DB telemetry from per-event documents to a single aggregate document containing an events array with sequential IDs for lower RU and faster reads.
- Added migration script `scripts/migrate-telemetry-aggregate.ts` (idempotent) to consolidate legacy telemetry documents and prune originals.
- Backend adapter updated with optimistic concurrency and event cap (5000) to keep document size bounded; frontend/Admin unchanged.
- Added persisted date range filter (`date_range`) stored in database (was in-memory); survives reloads & multi-device sessions
- Introduced new telemetry event `date_range_changed` (emitted only after initial full data load to avoid noise)
- Extended initial load gating & loading indicator to include date range dataset; prevents premature telemetry and UI flashes
- Updated Status/Loading components to treat date range alongside accounts / planned / oneoffs / goals / ui_preferences
- Documentation & agent guide updated to reflect new default tab and persistence change

### v0.31 - Date Range Null Initialization Fix (August 14, 2025)
- Fixed production flicker/infinite loading when `/api/userdata/date_range` returned null (no existing record)
- Memoized default date range object to maintain stable reference
- Auto-persist default date range to server on first load when missing (prevents repeated null cycles)
- Result: smooth initial load, single GET + queued PUT, clean telemetry gating
- Reordered main Planner navigation: Budgets (new default) → Goals → Planned → Settings (Editor) for more natural budgeting-first workflow

### v0.30 - Tab Order Reorder & Date Range Persistence (August 14, 2025)

### v0.29 - Conscious Spending Classification & Chart (August 14, 2025)
- Added conscious spending classes for recurring expenses: fixed / investments / savings / wants
- New selector in Add/Edit Recurring forms allows tagging a planned item with a spend class
- Simulation now propagates classification to each expanded occurrence
- Replaced previous Allocation pie panel with a stacked bar summarizing classified spending in the current date filter window
- Transfers to Invest automatically counted as Investments; transfers to travel/ski goal accounts counted as Savings
- Goals progress now exclusively in Goals tab (from v0.28); sidebar focuses on classification insight
- Lays groundwork for future ratio targets / optimization heuristics

### v0.28 - Goals Main Tab & Weekly Snapshot Removal (August 14, 2025)
- Added dedicated Goals main tab combining progress bars and goal editor in one location
- Removed deprecated Weekly snapshot tab and its aggregation logic (projection + budgets already cover timeframe analysis)
- Cleaned Planner editor panels (Goals panel removed; editing now lives in Goals tab)
- Relocated goals progress list from Allocation sidebar to Goals tab for clarity and reduced visual noise
- Documentation & change logs updated (README-AGENTS.md, README.md)

### v0.14 - Risk Detection & Dip Analysis Fix (August 14, 2025)
### Invitation & Monitoring Logs (Integrated)
- Aug 16 2025: Production deployment validation passed (invite + admin routes, asset MIME fix via `/assets/*` rule). Role invitations operational end‑to‑end.
- Aug 16 2025: Added explicit `/admin` rewrite with administrator restriction and SPA fallback for authenticated users; restored proper catch‑all rewrite for client routing.
- Aug 16 2025: Added Application Insights connection strings (frontend + backend) environment variable documentation (now merged here).

- **Fixed Critical Dip Detection Logic**: Resolved issue where "Next dip" showed incorrect dates (showing minimum balance date instead of first dip occurrence)
- **Enhanced Risk Detection**: "Next dip" now properly shows the first date the account balance goes below the guardrail threshold
- **Improved User Warning**: Users now get early warning of cashflow risks instead of only being alerted at the worst-case scenario
- **Debug Tooling**: Added comprehensive debug scripts to analyze and verify dip detection algorithms
- **Mathematical Accuracy**: All balance calculations and risk projections now mathematically verified and consistent with visual graph representations


