import { CosmosClient } from '@azure/cosmos'

const COSMOS_DB_ENDPOINT = process.env.COSMOS_DB_ENDPOINT || 'https://mailplandb.documents.azure.com:443/'
const COSMOS_DB_KEY = process.env.COSMOS_DB_KEY || 'KQeKupRDf2IkSSnfOWPiXAOfXBAVRloCAUdqO99QypMvqREE397qD0BUUgtRsBygpiyNygSI28DOACDbkHEsnQ=='

async function verify() {
  const client = new CosmosClient({ endpoint: COSMOS_DB_ENDPOINT, key: COSMOS_DB_KEY })
  const database = client.database('cashflow')
  const container = database.container('appdata')
  
  console.log('🔍 Querying all items in Cosmos DB...')
  
  const { resources } = await container.items.query('SELECT * FROM c').fetchAll()
  
  console.log(`📊 Found ${resources.length} items:`)
  
  for (const item of resources) {
    console.log(`- ${item.pk}/${item.id}:`, typeof item.data === 'object' ? JSON.stringify(item.data).substring(0, 100) + '...' : item.data)
  }
  
  // Specifically check for default_user data
  console.log('\n🔍 Checking for default_user accounts:')
  const userQuery = "SELECT * FROM c WHERE c.pk = 'user#default_user' AND c.dataType = 'accounts'"
  const { resources: userResources } = await container.items.query(userQuery).fetchAll()
  console.log('User accounts result:', JSON.stringify(userResources, null, 2))
}

verify().catch(console.error)
