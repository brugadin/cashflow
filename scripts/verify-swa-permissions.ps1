# Azure Role Invitations System - Permissions Verification Script
# This script verifies that the app identity has necessary permissions

param(
    [string]$SubscriptionId = $env:AZURE_SUBSCRIPTION_ID,
    [string]$ResourceGroupName = $env:AZURE_RESOURCE_GROUP,
    [string]$StaticWebAppName = $env:AZURE_SWA_NAME,
    [string]$CosmosAccountName = $env:COSMOS_DB_ACCOUNT,
    [switch]$Apply
)

if (!$ResourceGroupName -or !$StaticWebAppName -or !$CosmosAccountName) {
    throw 'Set the resource group, Static Web App and Cosmos DB account parameters.'
}

Write-Host "🔐 Verifying Azure Role Invitations System Permissions" -ForegroundColor Cyan
Write-Host ""

# Get current Azure context
$currentContext = az account show --query "{subscriptionId:id,tenantId:tenantId}" -o json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Please login to Azure CLI first: az login" -ForegroundColor Red
    exit 1
}

if (!$SubscriptionId) {
    $SubscriptionId = $currentContext.subscriptionId
}

Write-Host "📋 Configuration:" -ForegroundColor Yellow
Write-Host "  Subscription ID: $SubscriptionId"
Write-Host "  Resource Group: $ResourceGroupName"
Write-Host "  Static Web App: $StaticWebAppName"
Write-Host "  Cosmos Account: $CosmosAccountName"
Write-Host ""

# Check if Static Web App exists
Write-Host "🔍 Checking Static Web App..." -ForegroundColor Blue
$swa = az staticwebapp show --name $StaticWebAppName --resource-group $ResourceGroupName --subscription $SubscriptionId -o json 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Static Web App '$StaticWebAppName' not found in resource group '$ResourceGroupName'" -ForegroundColor Red
    exit 1
}
$swaInfo = $swa | ConvertFrom-Json
Write-Host "  ✅ Static Web App found: $($swaInfo.defaultHostname)"

# Get Static Web App managed identity
Write-Host "🔍 Checking managed identity..." -ForegroundColor Blue
$identity = az staticwebapp identity show --name $StaticWebAppName --resource-group $ResourceGroupName --subscription $SubscriptionId -o json 2>$null
if ($LASTEXITCODE -ne 0) {
    if (!$Apply) { throw 'No managed identity found. Check the subscription and identity settings.' }
    Write-Host "❌ No managed identity found. Creating system-assigned managed identity..." -ForegroundColor Yellow
    $identityResult = az staticwebapp identity assign --name $StaticWebAppName --resource-group $ResourceGroupName --subscription $SubscriptionId -o json
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ Failed to create managed identity" -ForegroundColor Red
        exit 1
    }
    $identity = $identityResult
}
$identityInfo = $identity | ConvertFrom-Json
$principalId = $identityInfo.principalId
Write-Host "  ✅ Managed identity found: $principalId"

# Check Static Web App Contributor role
Write-Host "🔍 Checking Static Web App permissions..." -ForegroundColor Blue
$swaResourceId = "/subscriptions/$SubscriptionId/resourceGroups/$ResourceGroupName/providers/Microsoft.Web/staticSites/$StaticWebAppName"
$contributorRoleId = "b24988ac-6180-42a0-ab88-20f7382dd24c" # Contributor role

$existingRoles = az role assignment list --assignee $principalId --scope $swaResourceId --query "[?roleDefinitionId=='/subscriptions/$SubscriptionId/providers/Microsoft.Authorization/roleDefinitions/$contributorRoleId']" -o json
$existingRolesParsed = $existingRoles | ConvertFrom-Json

if ($existingRolesParsed.Count -eq 0) {
    if (!$Apply) { throw 'Static Web App Contributor assignment was not found. Review the required invitation permissions.' }
    Write-Host "  ⚠️ Missing Contributor role on Static Web App. Assigning..." -ForegroundColor Yellow
    $roleAssignment = az role assignment create --assignee $principalId --role "Contributor" --scope $swaResourceId -o json
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ Failed to assign Contributor role to Static Web App" -ForegroundColor Red
        exit 1
    }
    Write-Host "  ✅ Contributor role assigned to Static Web App"
} else {
    Write-Host "  ✅ Contributor role already assigned to Static Web App"
}

# Check Cosmos DB permissions
Write-Host "🔍 Checking Cosmos DB permissions..." -ForegroundColor Blue
$cosmosResourceId = "/subscriptions/$SubscriptionId/resourceGroups/$ResourceGroupName/providers/Microsoft.DocumentDB/databaseAccounts/$CosmosAccountName"
$cosmosDataContributorRoleId = "b24988ac-6180-42a0-ab88-20f7382dd24c" # Using Contributor for now, can be refined

$existingCosmosRoles = az role assignment list --assignee $principalId --scope $cosmosResourceId --query "[?roleDefinitionId=='/subscriptions/$SubscriptionId/providers/Microsoft.Authorization/roleDefinitions/$cosmosDataContributorRoleId']" -o json
$existingCosmosRolesParsed = $existingCosmosRoles | ConvertFrom-Json

if ($existingCosmosRolesParsed.Count -eq 0) {
    if (!$Apply) { throw 'Cosmos Contributor assignment was not found. Review database permissions.' }
    Write-Host "  ⚠️ Missing Contributor role on Cosmos DB. Assigning..." -ForegroundColor Yellow
    $cosmosRoleAssignment = az role assignment create --assignee $principalId --role "Contributor" --scope $cosmosResourceId -o json
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ Failed to assign Contributor role to Cosmos DB" -ForegroundColor Red
        exit 1
    }
    Write-Host "  ✅ Contributor role assigned to Cosmos DB"
} else {
    Write-Host "  ✅ Contributor role already assigned to Cosmos DB"
}

if (!$Apply) {
    Write-Host "Verification completed without changing identities, access or app settings."
    return
}

# Generate environment variables
Write-Host "📝 Environment Variables (add to Azure Static Web App settings):" -ForegroundColor Green
Write-Host "AZURE_SWA_RESOURCE_ID=""$swaResourceId""" -ForegroundColor Gray
Write-Host "AZURE_TENANT_ID=""$($currentContext.tenantId)""" -ForegroundColor Gray
Write-Host "AZURE_SUBSCRIPTION_ID=""$SubscriptionId""" -ForegroundColor Gray
Write-Host "AZURE_RESOURCE_GROUP=""$ResourceGroupName""" -ForegroundColor Gray
Write-Host "AZURE_SWA_NAME=""$StaticWebAppName""" -ForegroundColor Gray
Write-Host "SWA_PRIMARY_DOMAIN=""$($swaInfo.defaultHostname)""" -ForegroundColor Gray
Write-Host ""

# Add environment variables to Static Web App
Write-Host "🔧 Adding environment variables to Static Web App..." -ForegroundColor Blue
$envVars = @{
    "AZURE_SWA_RESOURCE_ID" = $swaResourceId
    "AZURE_TENANT_ID" = $currentContext.tenantId
    "AZURE_SUBSCRIPTION_ID" = $SubscriptionId
    "AZURE_RESOURCE_GROUP" = $ResourceGroupName
    "AZURE_SWA_NAME" = $StaticWebAppName
    "SWA_PRIMARY_DOMAIN" = $swaInfo.defaultHostname
}

foreach ($key in $envVars.Keys) {
    $value = $envVars[$key]
    az staticwebapp appsettings set --subscription $SubscriptionId --name $StaticWebAppName --resource-group $ResourceGroupName --setting-names "$key=$value" > $null
    if ($LASTEXITCODE -eq 0) {
        Write-Host "  ✅ Set $key" -ForegroundColor Green
    } else {
        Write-Host "  ⚠️ Failed to set $key" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "🎉 Permissions verification complete!" -ForegroundColor Green
Write-Host "Your Azure Static Web App is ready for the role invitations system." -ForegroundColor Green
