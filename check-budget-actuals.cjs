const { CosmosClient } = require('@azure/cosmos');

// Try to load environment variables
require('dotenv').config();

const endpoint = process.env.COSMOS_ENDPOINT || process.env.AZURE_COSMOS_ENDPOINT;
const key = process.env.COSMOS_KEY || process.env.AZURE_COSMOS_KEY;

if (!endpoint || !key) {
  console.log('Environment variables:');
  console.log('COSMOS_ENDPOINT:', !!process.env.COSMOS_ENDPOINT);
  console.log('AZURE_COSMOS_ENDPOINT:', !!process.env.AZURE_COSMOS_ENDPOINT);
  console.log('COSMOS_KEY:', !!process.env.COSMOS_KEY ? 'Present' : 'Not found');
  console.log('AZURE_COSMOS_KEY:', !!process.env.AZURE_COSMOS_KEY ? 'Present' : 'Not found');
  process.exit(1);
}

console.log('Connecting to Cosmos DB...');
const client = new CosmosClient({ endpoint, key });
const database = client.database('cashflow-db');
const container = database.container('user-data');

async function checkBudgetActuals() {
  try {
    const query = 'SELECT * FROM c WHERE c.dataType = "budget_actuals"';
    const { resources } = await container.items.query(query).fetchAll();
    
    console.log('Budget actuals found:', resources.length);
    resources.forEach(item => {
      console.log('User:', item.userId);
      console.log('Data:', JSON.stringify(item.data, null, 2));
      console.log('---');
    });
    
    if (resources.length === 0) {
      console.log('No budget actuals found in database');
      console.log('Let me check all data types available:');
      
      const allQuery = 'SELECT DISTINCT c.dataType FROM c';
      const { resources: allTypes } = await container.items.query(allQuery).fetchAll();
      console.log('Available dataTypes:', allTypes.map(t => t.dataType));
    }
  } catch (error) {
    console.error('Error:', error.message);
  }
}

checkBudgetActuals();
