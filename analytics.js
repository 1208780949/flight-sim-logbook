// All analytics are derived from the current, chronologically ordered logbook.
export const validRate=f=>Number.isFinite(f.landing_rate)&&f.landings>0;
export function landingSeries(chronological,window=50){
 if(!Number.isSafeInteger(window)||window<1)throw Error('Running-average window must be a positive integer.');
 let sum=0,n=0;const x=[],rates=[],average=[],counts=[],ids=[];
 for(let i=0;i<chronological.length;i++){
  const f=chronological[i],v=validRate(f)?f.landing_rate:null;x.push(i+1);rates.push(v);ids.push(v!==null&&f.id!=null?String(f.id):null);
  if(v!==null){sum+=v;n++;}if(i>=window){const old=chronological[i-window];if(validRate(old)){sum-=old.landing_rate;n--;}}
  average.push(n?sum/n:null);counts.push(n);
 }
 return {x,rates,average,counts,ids};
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

// Country/territory statistical regions (UN M49), with the Americas split
// into North America (including Central America and the Caribbean) and South
// America. Alaska/Hawaii and transcontinental countries retain the country
// classification. Kosovo and Taiwan are mapped explicitly for airport data.
const continentGroups={
 'Africa':'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW IO TF',
 'Asia':'AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TJ TH TL TR TM AE UZ VN YE TW',
 'Europe':'AL AD AT BY BE BA BG HR CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB VA AX',
 'North America':'AI AG AW BS BB BZ BM BQ CA KY CR CU CW DM DO SV GL GD GP GT HT HN JM MQ MX MS NI PA PR BL KN LC MF PM VC SX TT TC US VG VI',
 'South America':'AR BO BR CL CO EC FK GF GY PY PE SR UY VE BV GS',
 'Oceania':'AS AU CC CK CX FJ PF GU KI MH FM NR NC NZ NU NF MP PW PG PN WS SB HM TK TO TV UM VU WF',
 'Antarctica':'AQ'
};
const countryContinents=new Map(Object.entries(continentGroups).flatMap(([continent,codes])=>codes.split(' ').map(code=>[code,continent])));
export function continentName(code){return countryContinents.get(countryCode(code))||'Unknown continent';}
export function continentVisits(countries){
 const counts=new Map();
 for(const [code,n] of countries){const continent=continentName(code);counts.set(continent,(counts.get(continent)||0)+n);}
 return counts;
}
