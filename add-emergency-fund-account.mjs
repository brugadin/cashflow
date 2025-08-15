#!/usr/bin/env node
/**
 * Add Emergency Fund account to the local development data
 * This script fixes the issue where the Emergency Fund goal exists but the account doesn't
 */

import fetch from 'node-fetch';

const API_BASE = 'http://localhost:8787/api';

async function addEmergencyFundAccount() {
  try {
    console.log('🔍 Getting current accounts...');
    
    // Get current accounts
    const accountsResponse = await fetch(`${API_BASE}/userdata/accounts`);
    const currentAccounts = await accountsResponse.json();
    
    console.log('Current accounts:', currentAccounts);
    
    // Add emergency_funds account if it doesn't exist
    if (!currentAccounts.emergency_funds) {
      console.log('➕ Adding emergency_funds account...');
      
      const updatedAccounts = {
        ...currentAccounts,
        emergency_funds: 0  // Start with 0 balance
      };
      
      // Update accounts
      const updateResponse = await fetch(`${API_BASE}/userdata/accounts`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedAccounts)
      });
      
      if (updateResponse.ok) {
        console.log('✅ Successfully added emergency_funds account');
        
        // Verify the update
        const verifyResponse = await fetch(`${API_BASE}/userdata/accounts`);
        const verifiedAccounts = await verifyResponse.json();
        console.log('Updated accounts:', verifiedAccounts);
      } else {
        console.error('❌ Failed to update accounts:', await updateResponse.text());
      }
    } else {
      console.log('✅ emergency_funds account already exists');
    }
    
    // Also check goals
    console.log('🎯 Checking current goals...');
    const goalsResponse = await fetch(`${API_BASE}/userdata/goals`);
    const currentGoals = await goalsResponse.json();
    
    console.log('Current goals:', currentGoals?.map(g => ({ 
      id: g.id, 
      name: g.name, 
      accountId: g.accountId 
    })));
    
  } catch (error) {
    console.error('❌ Error:', error);
  }
}

addEmergencyFundAccount();
