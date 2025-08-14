// Test script for local server endpoints
const BASE_URL = 'http://localhost:8787/api'

async function testEndpoint(endpoint, method = 'GET', body = null) {
  try {
    const options = {
      method,
      headers: { 'Content-Type': 'application/json' }
    }
    
    if (body) {
      options.body = JSON.stringify(body)
    }

    const response = await fetch(`${BASE_URL}${endpoint}`, options)
    const data = await response.json()
    
    console.log(`✅ ${method} ${endpoint} - Status: ${response.status}`)
    console.log('Response:', JSON.stringify(data, null, 2))
    console.log('---')
  } catch (error) {
    console.log(`❌ ${method} ${endpoint} - Error:`, error.message)
    console.log('---')
  }
}

async function runTests() {
  console.log('🧪 Testing Local Server API Endpoints')
  console.log('====================================')
  
  // Test health endpoint
  await testEndpoint('/health')
  
  // Test config endpoint
  await testEndpoint('/config/planner_settings')
  
  // Test user data endpoint
  await testEndpoint('/userdata/accounts')
  
  // Test telemetry endpoint
  await testEndpoint('/telemetry', 'POST', { event: 'test_event', data: 'test' })
  
  // Test suggestions endpoint
  await testEndpoint('/suggestions')
  
  // Test optimizer endpoint
  await testEndpoint('/optimizer/simulate', 'POST', {
    start: '2025-08-14',
    end: '2025-09-14',
    settings: { overdraftLimit: -2000 },
    plannedCount: 5
  })
  
  console.log('🎉 Testing completed!')
}

// Run tests
runTests().catch(console.error)
