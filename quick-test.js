// Quick test to verify health endpoint
fetch('http://localhost:8787/api/health')
  .then(res => res.json())
  .then(data => {
    console.log('✅ Health endpoint test successful:', data)
  })
  .catch(err => {
    console.log('❌ Health endpoint test failed:', err.message)
  })

// Test config endpoint
fetch('http://localhost:8787/api/config/planner_settings')
  .then(res => res.json())
  .then(data => {
    console.log('✅ Config endpoint test successful:', data)
  })
  .catch(err => {
    console.log('❌ Config endpoint test failed:', err.message)
  })
