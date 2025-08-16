# Troubleshooting 405 Method Not Allowed Errors

## Problem Description
API endpoints in production were returning `405 Method Not Allowed` errors instead of processing PUT/POST requests. The `Allow` header showed only `GET, HEAD, OPTIONS`, indicating that other HTTP methods were being rejected.

## Root Cause
Azure Static Web Apps routing configuration in `public/staticwebapp.config.json` was missing explicit API route definitions. The catch-all route `{ "route": "/*", "rewrite": "/index.html" }` was intercepting API calls before they could reach the Azure Functions.

## Solution
Added explicit API route definitions to `staticwebapp.config.json` **before** the catch-all route:

```json
{
  "routes": [
    { "route": "/api/health", "allowedRoles": ["anonymous"], "statusCode": 200 },
    { "route": "/api/config/*", "allowedRoles": ["anonymous"], "methods": ["GET", "PUT"] },
    { "route": "/api/telemetry", "allowedRoles": ["anonymous"], "methods": ["GET", "POST"] },
    { "route": "/api/invites/*", "allowedRoles": ["anonymous"], "methods": ["GET", "POST"] },
    { "route": "/api/userdata/*", "allowedRoles": ["anonymous"], "methods": ["GET", "PUT"] },
    { "route": "/api/optimizer/*", "allowedRoles": ["anonymous"], "methods": ["GET", "POST"] },
    { "route": "/api/suggestions/*", "allowedRoles": ["anonymous"], "methods": ["GET", "POST"] },
    { "route": "/api/debug-auth", "allowedRoles": ["anonymous"], "methods": ["GET"] },
    // ... other routes
    { "route": "/*", "rewrite": "/index.html", "allowedRoles": ["authenticated", "anonymous"] }
  ]
}
```

## Key Points
1. **Route Order Matters**: API routes must be defined before the catch-all route
2. **HTTP Methods**: Specify allowed methods in the `methods` array for each endpoint
3. **Wildcard Support**: Use `/*` for endpoints with dynamic parameters (e.g., `/api/config/*`)

## Testing Commands
```bash
# Test config endpoint (PUT/GET)
curl -X PUT -H "Content-Type: application/json" -d '{"value": {"test": true}}' https://cashflow.brugadin.com/api/config/test_key
curl -s https://cashflow.brugadin.com/api/config/test_key

# Test telemetry endpoint (POST)
curl -X POST -H "Content-Type: application/json" -d '{"event": "test", "payload": {}}' https://cashflow.brugadin.com/api/telemetry

# Test health endpoint (GET)
curl -s https://cashflow.brugadin.com/api/health
```

## Important Note
For config endpoints, the request body must wrap data in a `value` property:
```json
// Correct format
{ "value": { "setting1": "value1", "setting2": "value2" } }

// Incorrect format (will cause issues)
{ "setting1": "value1", "setting2": "value2" }
```

## Resolution Timeline
- **Issue**: PUT/POST requests returned 405 Method Not Allowed
- **Diagnosis**: Azure Static Web Apps routing intercepting API calls
- **Fix**: Added explicit API routes with proper HTTP methods
- **Result**: All API endpoints now working correctly (200 OK responses)

## Prevention
Always define API routes explicitly in Azure Static Web Apps configuration before any catch-all routes that rewrite to HTML pages.
