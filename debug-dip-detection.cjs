/**
 * Debug script to test dip detection logic against production database
 * Run with: node debug-dip-detection.cjs
 */

const fs = require('fs');

// Simulate the dip detection logic from Planner.tsx
function debugDipDetection(projectionDays, settings) {
  console.log('=== DIP DETECTION DEBUG ===');
  console.log('Settings guardrailFloor:', settings.guardrailFloor);
  console.log('Total projection days:', projectionDays.length);
  
  // Show first few days
  console.log('\nFirst 10 days:');
  projectionDays.slice(0, 10).forEach(d => {
    console.log(`${d.date}: Personal=${d.personal}, Shared=${d.shared}, Invest=${d.invest}`);
  });
  
  // Find minimum personal balance and its date
  const minPersonal = Math.min(...projectionDays.map(d => d.personal));
  const minDay = projectionDays.find(d => d.personal === minPersonal);
  
  console.log('\n=== MINIMUM ANALYSIS ===');
  console.log('Minimum personal balance:', minPersonal);
  console.log('Date of minimum:', minDay?.date);
  console.log('Below guardrail floor?', minPersonal < settings.guardrailFloor);
  
  // Find first dip below guardrail
  const firstDipDay = projectionDays.find(d => d.personal < settings.guardrailFloor);
  console.log('\n=== FIRST DIP ANALYSIS ===');
  console.log('First day below guardrail:', firstDipDay?.date);
  console.log('Personal balance on first dip:', firstDipDay?.personal);
  
  // Show days around the minimum
  const minIndex = projectionDays.findIndex(d => d.personal === minPersonal);
  console.log('\n=== DAYS AROUND MINIMUM ===');
  const start = Math.max(0, minIndex - 3);
  const end = Math.min(projectionDays.length, minIndex + 4);
  
  projectionDays.slice(start, end).forEach((d, i) => {
    const actualIndex = start + i;
    const marker = actualIndex === minIndex ? ' <- MINIMUM' : '';
    console.log(`${d.date}: Personal=${d.personal}${marker}`);
  });
  
  // Current logic from Planner.tsx
  const nextDip = minPersonal < settings.guardrailFloor ? minDay?.date : null;
  console.log('\n=== CURRENT LOGIC RESULT ===');
  console.log('Next dip (current logic):', nextDip);
  
  return {
    minPersonal,
    minDate: minDay?.date,
    nextDip,
    firstDipDate: firstDipDay?.date
  };
}

// Test with mock data that matches the screenshots
function testWithMockData() {
  console.log('=== TESTING WITH MOCK DATA ===\n');
  
  // Mock settings - based on screenshots, the guardrail appears to be around 0
  const settings = {
    guardrailFloor: 0, 
    overdraftLimit: -4000 
  };
  
  // Mock projection data based on the screenshots
  // The graph shows the minimum around Sept 12 at about -2842.35
  const projectionDays = [
    { date: '2025-08-15', personal: 1500, shared: 100, invest: 2000 },
    { date: '2025-08-20', personal: 1000, shared: 100, invest: 2000 },
    { date: '2025-09-01', personal: -500, shared: 100, invest: 2000 }, // First dip below 0
    { date: '2025-09-10', personal: -2500, shared: 100, invest: 2000 },
    { date: '2025-09-12', personal: -2842.35, shared: 69.78, invest: 1363 }, // From screenshot - MINIMUM
    { date: '2025-09-15', personal: -2800, shared: 100, invest: 2000 },
    { date: '2025-10-01', personal: -2500, shared: 100, invest: 2000 },
    { date: '2025-12-21', personal: -1000, shared: 100, invest: 2000 },
    { date: '2025-12-24', personal: -3615.27, shared: 108.12, invest: 2113 }, // From screenshot
  ];
  
  const result = debugDipDetection(projectionDays, settings);
  
  console.log('\n=== EXPECTED VS ACTUAL ===');
  console.log('Expected first dip date: 2025-09-01 (first day below 0)');
  console.log('Actual first dip date:', result.firstDipDate);
  console.log('Expected minimum date: 2025-09-12');
  console.log('Actual minimum date:', result.minDate);
  console.log('Expected minimum value: -2842.35');
  console.log('Actual minimum value:', result.minPersonal);
  
  console.log('\n=== ANALYSIS ===');
  console.log('The issue: Current logic shows "next dip" as the minimum date, not the first dip date');
  console.log('Current "Next dip" shows:', result.nextDip);
  console.log('Should show first dip instead:', result.firstDipDate);
  
  return result;
}

// Load actual data if available
async function loadActualData() {
  try {
    console.log('=== ATTEMPTING TO LOAD ACTUAL DATA ===');
    
    console.log('Note: Local data.json no longer used - data now comes from Cosmos DB');
    
    // Check if local server is running and try to fetch data
    try {
      const response = await fetch('http://localhost:8787/api/config/test-projection');
      if (response.ok) {
        const data = await response.json();
        console.log('Loaded data from local API');
        return data;
      }
    } catch (e) {
      console.log('Local API not available:', e.message);
    }
    
    console.log('No local data found, using mock data');
    return null;
  } catch (error) {
    console.error('Error loading actual data:', error.message);
    return null;
  }
}

// Main execution
async function main() {
  console.log('DEBUG: Cashflow Dip Detection Logic\n');
  
  // Test with mock data first
  testWithMockData();
  
  // Try to load and test with actual data
  const actualData = await loadActualData();
  if (actualData && actualData.projection) {
    console.log('\n\n=== TESTING WITH ACTUAL DATA ===\n');
    const settings = actualData.settings || { guardrailFloor: 0, overdraftLimit: -4000 };
    debugDipDetection(actualData.projection.days, settings);
  }
  
  console.log('\n=== DEBUGGING COMPLETE ===');
  console.log('Check the output above for discrepancies between expected and actual values');
  console.log('\nPROBLEM IDENTIFIED:');
  console.log('The logic should show the FIRST dip below guardrail, not the MINIMUM dip');
  console.log('Current: nextDip = minPersonal < guardrailFloor ? minDate : null');
  console.log('Should be: nextDip = firstDipDate');
}

// Run the debug
main().catch(console.error);
