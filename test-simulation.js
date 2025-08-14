// Test the simulation logic to debug the missing transactions

// Simple test to validate expandPlanned function logic
const testPlanned = [
  {
    id: 'salary',
    active: true,
    type: 'income',
    amount: 5130,
    account: 'personal',
    label: 'Salary (net)',
    start: '2025-08-25',
    recurrence: { kind: 'monthly_fixed', day: 25 }
  }
];

function iso(d) {
  return d.toISOString().slice(0, 10);
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

// Simulate the expandPlanned logic for monthly_fixed with detailed debug
function testExpandPlanned(p, start, end) {
  console.log(`Testing ${p.label} (${p.id})`);
  console.log(`- Planned start: ${p.start}`);
  console.log(`- Simulation window: ${iso(start)} to ${iso(end)}`);
  
  const out = [];
  const rec = p.recurrence;
  const until = end;
  
  if (rec.kind === 'monthly_fixed') {
    const planStart = new Date(p.start);
    console.log(`- planStart parsed as: ${planStart.toISOString()}`);
    console.log(`- planStart year: ${planStart.getFullYear()}, month: ${planStart.getMonth()}, day: ${planStart.getDate()}`);
    
    let iter = new Date(planStart.getFullYear(), planStart.getMonth(), 1);
    console.log(`- Starting iteration from: ${iso(iter)} (year: ${iter.getFullYear()}, month: ${iter.getMonth()})`);
    
    let iteration = 0;
    while (iter <= until && iteration < 5) {
      console.log(`\\n--- Iteration ${iteration} ---`);
      console.log(`iter: ${iso(iter)} (year: ${iter.getFullYear()}, month: ${iter.getMonth()})`);
      
      const d = new Date(iter.getFullYear(), iter.getMonth(), rec.day || 1);
      console.log(`Generated date d: ${iso(d)}`);
      console.log(`d >= planStart? ${d >= planStart} (${d.getTime()} >= ${planStart.getTime()})`);
      console.log(`d >= start? ${d >= start}`);
      console.log(`d <= end? ${d <= end}`);
      
      if (d >= planStart && d >= start && d <= end) {
        out.push({
          id: \`\${p.id}-\${iso(d)}\`,
          date: iso(d),
          type: p.type,
          amount: p.amount,
          account: p.account,
          label: p.label,
        });
        console.log(`    ✅ INCLUDED: ${iso(d)} - ${p.label} - ${p.amount}`);
      } else {
        console.log(`    ❌ EXCLUDED: ${iso(d)}`);
      }
      
      iter.setMonth(iter.getMonth() + 1, 1);
      console.log(`Next iter will be: ${iso(iter)}`);
      iteration++;
    }
  }
  
  console.log(`\\n- Generated ${out.length} transactions`);
  out.forEach(tx => console.log(`  ${tx.date}: ${tx.label} ${tx.amount}`));
  console.log('');
  return out;
}

console.log('🧪 DETAILED TESTING SIMULATION LOGIC');
console.log('====================================');

// Test with the current date range from the screenshot  
const simulationStart = new Date('2025-08-14'); // Today's date
const simulationEnd = new Date('2025-11-14');   // 3 months ahead

console.log(`Simulation window: ${iso(simulationStart)} to ${iso(simulationEnd)}`);
console.log('');

testPlanned.forEach(p => {
  testExpandPlanned(p, simulationStart, simulationEnd);
});
