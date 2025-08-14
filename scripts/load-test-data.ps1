# PowerShell script to load test data into production API
# Usage: .\scripts\load-test-data.ps1 [json-file-path] [base-url]

param(
    [string]$JsonFilePath = "test-plan.json",
    [string]$BaseUrl = "https://cashflow.brugadin.com"
)

if (-not (Test-Path $JsonFilePath)) {
    Write-Error "JSON file not found: $JsonFilePath"
    exit 1
}

Write-Host "Loading test data from: $JsonFilePath" -ForegroundColor Green

try {
    $testData = Get-Content $JsonFilePath | ConvertFrom-Json
    
    # Load planned transactions
    if ($testData.planned) {
        Write-Host "Loading planned transactions..." -ForegroundColor Yellow
        $plannedJson = $testData.planned | ConvertTo-Json -Depth 10 -Compress
        $response = curl -X PUT -H "Content-Type: application/json" -d "{`"data`": $plannedJson}" "$BaseUrl/api/userdata/planned" 2>$null | ConvertFrom-Json
        Write-Host "✅ Planned: $($response.message)" -ForegroundColor Green
    }
    
    # Load account balances  
    if ($testData.accounts) {
        Write-Host "Loading account balances..." -ForegroundColor Yellow
        $accountsJson = $testData.accounts | ConvertTo-Json -Depth 10 -Compress
        $response = curl -X PUT -H "Content-Type: application/json" -d "{`"data`": $accountsJson}" "$BaseUrl/api/userdata/accounts" 2>$null | ConvertFrom-Json
        Write-Host "✅ Accounts: $($response.message)" -ForegroundColor Green
    }
    
    # Load goals
    if ($testData.goals) {
        Write-Host "Loading goals..." -ForegroundColor Yellow
        $goalsJson = $testData.goals | ConvertTo-Json -Depth 10 -Compress  
        $response = curl -X PUT -H "Content-Type: application/json" -d "{`"data`": $goalsJson}" "$BaseUrl/api/userdata/goals" 2>$null | ConvertFrom-Json
        Write-Host "✅ Goals: $($response.message)" -ForegroundColor Green
    }
    
    # Load one-offs (handle empty array)
    $oneoffs = if ($testData.oneOffs) { $testData.oneOffs } else { @() }
    Write-Host "Loading one-off transactions..." -ForegroundColor Yellow
    $oneoffsJson = $oneoffs | ConvertTo-Json -Depth 10 -Compress
    $response = curl -X PUT -H "Content-Type: application/json" -d "{`"data`": $oneoffsJson}" "$BaseUrl/api/userdata/oneoffs" 2>$null | ConvertFrom-Json
    Write-Host "✅ One-offs: $($response.message)" -ForegroundColor Green
    
    Write-Host "`n🎉 All data loaded successfully!" -ForegroundColor Green
    Write-Host "Visit: $BaseUrl to see the loaded data" -ForegroundColor Cyan
    
} catch {
    Write-Error "Failed to load data: $_"
    exit 1
}
