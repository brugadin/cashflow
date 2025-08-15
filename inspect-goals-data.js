// Script to inspect actual goal data in the running app
import fs from 'fs';

console.log('🔍 Inspecting actual goal data...');

// Check if there's a data.json or any cached data
const possibleFiles = [
  'data.json',
  'data.json.backup.2025-08-15-08-08-09',
  'local-server/data.json'
];

for (const file of possibleFiles) {
  if (fs.existsSync(file)) {
    console.log(`\n📁 Found data file: ${file}`);
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      
      if (data.goals) {
        console.log('\n🎯 Goals data:');
        data.goals.forEach((goal, index) => {
          console.log(`  Goal ${index + 1}: ${goal.name || goal.title}`);
          console.log(`    ID: ${goal.id}`);
          console.log(`    Account ID: ${goal.accountId}`);
          console.log(`    Starting Balance: ${goal.startingBalance} (type: ${typeof goal.startingBalance})`);
          console.log(`    Target: ${goal.target}`);
          console.log('');
        });
      }

      if (data.accounts) {
        console.log('\n🏦 Available accounts:');
        console.log('Account keys:', Object.keys(data.accounts));
        
        // Check if emergency_funds exists
        if ('emergency_funds' in data.accounts) {
          console.log(`Emergency funds account value: ${data.accounts.emergency_funds}`);
        } else {
          console.log('❌ emergency_funds account NOT found in accounts');
        }
      }

    } catch (e) {
      console.log(`❌ Error reading ${file}:`, e.message);
    }
  }
}

// Also check if there's local server data
console.log('\n🔍 Checking for local server data structure...');
