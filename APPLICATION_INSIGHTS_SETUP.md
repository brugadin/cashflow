# Azure Application Insights Environment Variable Configuration

This guide explains how to configure the Application Insights connection string using environment variables for both local development and Azure production deployment.

## Environment Variables

### Frontend (Static Web App)
- **Variable Name**: `VITE_APPLICATIONINSIGHTS_CONNECTION_STRING`
- **Purpose**: Configures Application Insights monitoring for the React frontend

### Backend (Azure Functions)
- **Variable Name**: `APPLICATIONINSIGHTS_CONNECTION_STRING`
- **Purpose**: Configures OpenTelemetry monitoring for Azure Functions API

## Local Development Setup

### 1. Frontend Environment Variable
The connection string is already configured in `.env`:
```bash
VITE_APPLICATIONINSIGHTS_CONNECTION_STRING=InstrumentationKey=171bea5e-ad68-47a3-b5d0-17e5aafe0c97;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/;LiveEndpoint=https://westeurope.livediagnostics.monitor.azure.com/;ApplicationId=cb21185d-e466-48b1-adc3-a345500c7edb
```

### 2. Backend Environment Variable
The connection string is already configured in `api/local.settings.json`:
```json
{
  "Values": {
    "APPLICATIONINSIGHTS_CONNECTION_STRING": "InstrumentationKey=171bea5e-ad68-47a3-b5d0-17e5aafe0c97;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/;LiveEndpoint=https://westeurope.livediagnostics.monitor.azure.com/;ApplicationId=cb21185d-e466-48b1-adc3-a345500c7edb"
  }
}
```

## Azure Production Configuration

### 1. Configure Static Web App Environment Variables
1. Open your Static Web App in the [Azure Portal](https://portal.azure.com)
2. Navigate to **Configuration** → **Environment variables**
3. Select **+ Add** to add a new environment variable
4. Configure:
   - **Name**: `VITE_APPLICATIONINSIGHTS_CONNECTION_STRING`
   - **Value**: `InstrumentationKey=171bea5e-ad68-47a3-b5d0-17e5aafe0c97;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/;LiveEndpoint=https://westeurope.livediagnostics.monitor.azure.com/;ApplicationId=cb21185d-e466-48b1-adc3-a345500c7edb`
5. Click **Apply** and **Save**

### 2. Configure Azure Functions Environment Variables
The Azure Functions environment variables are typically configured automatically when the Functions app is linked to Application Insights, but you can also set them manually:

1. Open your Function App in the [Azure Portal](https://portal.azure.com)
2. Navigate to **Configuration** → **Application settings**
3. Verify or add:
   - **Name**: `APPLICATIONINSIGHTS_CONNECTION_STRING`
   - **Value**: `InstrumentationKey=171bea5e-ad68-47a3-b5d0-17e5aafe0c97;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/;LiveEndpoint=https://westeurope.livediagnostics.monitor.azure.com/;ApplicationId=cb21185d-e466-48b1-adc3-a345500c7edb`
4. Click **Save**

### 3. Alternative: Using Azure CLI
You can also configure the environment variables using Azure CLI:

```bash
# Configure Static Web App environment variable
az staticwebapp appsettings set --name <your-static-web-app-name> --setting-names "VITE_APPLICATIONINSIGHTS_CONNECTION_STRING=InstrumentationKey=171bea5e-ad68-47a3-b5d0-17e5aafe0c97;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/;LiveEndpoint=https://westeurope.livediagnostics.monitor.azure.com/;ApplicationId=cb21185d-e466-48b1-adc3-a345500c7edb"

# Configure Function App environment variable
az functionapp config appsettings set --name <your-function-app-name> --resource-group <your-resource-group> --settings "APPLICATIONINSIGHTS_CONNECTION_STRING=InstrumentationKey=171bea5e-ad68-47a3-b5d0-17e5aafe0c97;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/;LiveEndpoint=https://westeurope.livediagnostics.monitor.azure.com/;ApplicationId=cb21185d-e466-48b1-adc3-a345500c7edb"
```

## Verification

### Local Development
1. Start the development server: `npm run dev`
2. Check the browser console for: "Application Insights initialized for production" (only appears in production build)
3. For backend, check Azure Functions logs for: "Application Insights initialized for Azure Functions backend"

### Production
1. Deploy your application to Azure
2. Check the Application Insights Live Metrics Stream in the Azure Portal
3. Navigate through your app to generate telemetry data
4. View the Application Insights dashboard for performance and error data

## Security Notes

- **Never commit** `.env` files with real connection strings to version control
- Use different Application Insights instances for development, staging, and production environments
- The connection string contains sensitive information - treat it like a password
- Consider using Azure Key Vault for additional security in production environments

## Troubleshooting

1. **Frontend monitoring not working**: Verify `VITE_APPLICATIONINSIGHTS_CONNECTION_STRING` is set in Azure Static Web App configuration
2. **Backend monitoring not working**: Verify `APPLICATIONINSIGHTS_CONNECTION_STRING` is set in Azure Functions application settings
3. **No data in Application Insights**: Check that the connection string format is correct and the instrumentation key is valid
4. **Development vs Production**: Remember that Application Insights only initializes in production mode to avoid development noise
