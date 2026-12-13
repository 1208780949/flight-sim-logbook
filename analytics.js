// All analytics are derived from the current, chronologically ordered logbook.
export const validRate=f=>Number.isFinite(f.landing_rate)&&f.landings>0;
export function landingSeries(chronological,window=50){
 if(!Number.isSafeInteger(window)||window<1)throw Error('Running-average window must be a positive integer.');
 let sum=0,n=0;const x=[],rates=[],average=[],counts=[];
 for(let i=0;i<chronological.length;i++){
  const f=chronological[i],v=validRate(f)?f.landing_rate:null;x.push(i+1);rates.push(v);
  if(v!==null){sum+=v;n++;}if(i>=window){const old=chronological[i-window];if(validRate(old)){sum-=old.landing_rate;n--;}}
  average.push(n?sum/n:null);counts.push(n);
 }
 return {x,rates,average,counts};
}
export function landingGroups(rows,key){
 const groups=new Map();for(const f of rows){const name=f[key]||'UNKNOWN',r=groups.get(name)||{name,flights:0,rates:0,sum:0};r.flights++;if(validRate(f)){r.rates++;r.sum+=f.landing_rate;}groups.set(name,r);}
 return [...groups.values()].map(r=>({...r,average:r.rates?r.sum/r.rates:null})).sort((a,b)=>a.average===null?(b.average===null?a.name.localeCompare(b.name):1):b.average===null?-1:b.average-a.average||a.name.localeCompare(b.name));
}
export function cumulativeBlock(chronological,key){
 const groups=new Map();for(const f of chronological){const name=f[key]||'UNKNOWN';if(!groups.has(name))groups.set(name,{name,seconds:[0],total:0});}
 const x=[0];for(let i=0;i<chronological.length;i++){const f=chronological[i],name=f[key]||'UNKNOWN';groups.get(name).total+=f.block_hours*3600;for(const g of groups.values())g.seconds.push(g.total);x.push(i+1);}
 return {x,groups:[...groups.values()].sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name))};
}
export function countryCode(value){const s=String(value??'').trim().toUpperCase();return s==='KS'?'XK':/^[A-Z]{2}$/.test(s)&&!['ZZ','XX'].includes(s)?s:'';}
const names=new Intl.DisplayNames(['en'],{type:'region',fallback:'code'});
export function countryName(code){return code==='UNKNOWN'?'Unknown country':code==='XK'?'Kosovo':names.of(code)||code;}
export function countryVisits(airportCounts,airportMeta){
 const counts=new Map();for(const [airport,n] of airportCounts){const code=countryCode(airportMeta[airport]?.country)||'UNKNOWN';counts.set(code,(counts.get(code)||0)+n);}return counts;
}
