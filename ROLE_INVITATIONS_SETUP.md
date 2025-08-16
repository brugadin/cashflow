# Role Invitations Setup Guide

This document provides complete setup instructions for the Azure Static Web Apps role invitation system for the Cashflow Planner application.

## 🎯 System Overview

The role invitation system allows administrators to:
- Generate secure invitation links for new users
- Manage user roles and permissions via Azure ARM API
- Accept invitations through a streamlined public page
- Track invitation status and manage users through the admin interface

## 🔧 Current Environment Configuration

**Production Application:** https://cashflow.brugadin.com/  
**Azure Subscription:** `1d916945-7fa6-427f-bef7-a3624b769cd8`  
**Tenant ID:** `dac595c6-a830-403d-a2a6-94702142e300`  
**Resource Group:** `mealplan`  
**Static Web App:** `cashflow-swa`  
**Default Domain:** `ambitious-beach-0a7bda503.2.azurestaticapps.net`  
**Custom Domain:** `cashflow.brugadin.com`

## 📋 Prerequisites

### Required Azure Resources
- ✅ **Azure Static Web App** - Already configured at `cashflow-swa`
- ✅ **Cosmos DB Account** - Already configured at `mailplandb.documents.azure.com:443/`
- ✅ **Azure Functions** - Already configured in `api/` folder
- ✅ **Custom Domain** - Already configured with `cashflow.brugadin.com`

### Required Permissions
- **Static Web App Contributor** role on the Static Web App resource
- **Cosmos DB Data Contributor** role on the Cosmos DB account
- **Application Administrator** or **Global Administrator** role for user invitation management

## 🚀 Deployment Steps

### 1. Verify Environment Variables

The following environment variables should be configured in your Azure Static Web App settings:

```bash
# Core Configuration
AZURE_CLIENT_ID=<your-client-id>
AZURE_CLIENT_SECRET=<your-client-secret>  
AZURE_TENANT_ID=dac595c6-a830-403d-a2a6-94702142e300
AZURE_SUBSCRIPTION_ID=1d916945-7fa6-427f-bef7-a3624b769cd8

# Static Web App Configuration  
SWA_RESOURCE_GROUP=mealplan
SWA_RESOURCE_NAME=cashflow-swa
SWA_SUBSCRIPTION_ID=1d916945-7fa6-427f-bef7-a3624b769cd8

# Cosmos DB Configuration
COSMOSDB_CONNECTION_STRING=<your-cosmos-connection-string>
COSMOSDB_DATABASE_NAME=appdata
COSMOSDB_CONTAINER_NAME=appdata

# Application Configuration
NODE_ENV=production
FUNCTIONS_WORKER_RUNTIME=node
```

### 2. Deploy via Azure Static Web Apps

The application is automatically deployed via GitHub Actions when changes are pushed to the `main` branch.

**GitHub Repository:** https://github.com/brugadin/cashflow

### 3. Verify Permissions Script

Run this PowerShell script to verify all necessary permissions are configured:

```powershell
# scripts/verify-swa-permissions.ps1
$subscriptionId = "1d916945-7fa6-427f-bef7-a3624b769cd8"
$resourceGroup = "mealplan" 
$staticWebAppName = "cashflow-swa"

# Set the subscription context
az account set --subscription $subscriptionId

# Check current user permissions
Write-Host "Checking permissions for Static Web App: $staticWebAppName" -ForegroundColor Green
az role assignment list --scope "/subscriptions/$subscriptionId/resourceGroups/$resourceGroup/providers/Microsoft.Web/staticSites/$staticWebAppName" --output table

# Check if user can list Static Web App users  
Write-Host "Testing user management permissions..." -ForegroundColor Yellow
az staticwebapp users list --name $staticWebAppName --resource-group $resourceGroup --output table

Write-Host "Permission verification complete!" -ForegroundColor Green
```

## 🔗 Key Endpoints

### Public Endpoints
- **Invitation Acceptance:** `https://cashflow.brugadin.com/invite?i=<encoded-invitation>`
- **Admin Interface:** `https://cashflow.brugadin.com/admin` (requires authentication)

### API Endpoints
- **Health Check:** `/api/health`
- **User Data:** `/api/userdata` (authenticated)
- **Invitation Management:** `/api/invitations/*` (admin only)

## 🧪 Testing the System

### 1. Test Admin Access
1. Navigate to: `https://cashflow.brugadin.com/admin`
2. Sign in with an administrator account
3. Verify the "Role Invitations" section appears

### 2. Test Invitation Creation
1. In the admin interface, scroll to "Role Invitations"
2. Enter an email address and select provider (GitHub/Azure AD)
3. Click "Create Invitation"
4. Verify the share link and ARM URL are generated correctly

### 3. Test Invitation Acceptance
1. Copy the generated share link
2. Open in an incognito/private browser window
3. Verify the invitation details display correctly
4. Click "Accept Invitation" and verify redirect to Azure ARM

## 🔍 Monitoring and Troubleshooting

### Application Insights
The application uses Azure Application Insights for monitoring:
- **Resource:** `/subscriptions/1d916945-7fa6-427f-bef7-a3624b769cd8/resourceGroups/mealplan/providers/microsoft.insights/components/cashflow-ai`

### Common Issues

#### Issue: "Invalid Invitation" Error
**Cause:** Base64url decoding failed or URL validation failed  
**Solution:** Regenerate the invitation link and ensure no characters were corrupted

#### Issue: "Authentication Required" for Admin Functions
**Cause:** User lacks administrator role  
**Solution:** Verify user has the correct role assignment in Azure Static Web Apps

#### Issue: ARM API Errors
**Cause:** Insufficient permissions for user management  
**Solution:** Ensure the application identity has required permissions for the Static Web App resource

## 📚 Architecture Summary

### Frontend Components
- **Admin Interface** (`src/pages/Admin.tsx`) - Role invitation management
- **Invite Page** (`public/invite.html`) - Self-contained invitation acceptance

### Backend Components  
- **Invitations API** (`api/invitations/`) - CRUD operations for invitations
- **User Management** - Azure ARM API integration for role assignments
- **Database Layer** - Cosmos DB for invitation persistence

### Security Features
- Azure AD authentication integration
- Role-based access control (admin-only invitation management)
- Base64url encoding for secure invitation links
- Direct ARM API integration for user role management

---

**Last Updated:** August 16, 2025  
**Production URL:** https://cashflow.brugadin.com/  
**Status:** ✅ Ready for Production Deployment
