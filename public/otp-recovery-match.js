const norm=v=>String(v??'').trim().normalize('NFKC').toLowerCase();
export const recoveryKey=a=>JSON.stringify([norm(a.label),norm(a.issuer),norm(a.owner_name),norm(a.algorithm),Number(a.digits||6),Number(a.period||30)]);
export function matchRecoveryAccounts(entries,accounts){
 const byKey=new Map(),seen=new Map();
 for(const row of accounts){const key=recoveryKey(row);if(!byKey.has(key))byKey.set(key,[]);byKey.get(key).push(row);}
 for(const entry of entries){const key=recoveryKey(entry);seen.set(key,(seen.get(key)||0)+1);}
 return entries.map(entry=>{
  const key=recoveryKey(entry),matches=byKey.get(key)||[];
  return {...entry,id:matches.length===1?matches[0].id:null,status:seen.get(key)>1?'duplicate':matches.length===1?'matched':matches.length?'ambiguous':'missing'};
 });
}
