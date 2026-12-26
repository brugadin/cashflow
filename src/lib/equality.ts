// Compare values as transmitted, ignoring object field order but preserving array order.
export function sameJSON(a:unknown,b:unknown):boolean {
  function stable(value:unknown){
    return JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v)
  }
  return stable(a)===stable(b)
}
