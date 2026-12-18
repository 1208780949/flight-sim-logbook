// Purchase ledger: accounting prices are integer minor units in a common reporting currency.
// Foreign purchases retain their original amount, currency and fixed manual exchange rate.
export const currencies=['GBP','USD','EUR','CAD','AUD','NZD','CHF','SEK','NOK','DKK','PLN','HKD','SGD'];
// Store defaults apply only to new purchases; saved or explicitly chosen currencies take precedence.
export function storePurchaseCurrency(store,reportingCurrency){
 const name=String(store??'').trim().toLowerCase();
 return name==='orbx'?'AUD':name==='simmarket'?'EUR':reportingCurrency;
}
export const currencyLabel=c=>`${c} — ${new Intl.DisplayNames(['en'],{type:'currency'}).of(c)}`;
const code=v=>String(v??'').trim().toUpperCase();
export function airportCodes(v){const a=Array.isArray(v)?v:String(v??'').split(/[\s,;]+/);const out=[...new Set(a.map(code).filter(Boolean))].sort();if(!out.length||out.length>200||out.some(x=>!/^[A-Z0-9-]{1,16}$/.test(x)))throw Error('Enter 1–200 valid airport identifiers.');return out;}
export function validDate(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;}
export function priceMinor(v){const s=String(v??'').trim();if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(s))throw Error('Enter a non-negative price with at most two decimal places.');const [whole,frac='']=s.split('.');return Number(whole)*100+Number(frac.padEnd(2,'0'));}
function text(v,label){const s=String(v??'').trim();if(!s||s.length>128)throw Error(`Enter ${label} (1–128 characters).`);return s;}
function amount(v){if(!Number.isSafeInteger(v)||v<0||v>9999999999)throw Error('Invalid purchase price.');return v;}
// Rate is reporting-currency units per one source-currency unit. Round once, half up.
export function purchaseAmount(sourcePrice,sourceCurrency,exchangeRate,reportingCurrency){
 const price=amount(sourcePrice);if(!currencies.includes(sourceCurrency)||!currencies.includes(reportingCurrency))throw Error('Choose a supported currency.');
 if(sourceCurrency===reportingCurrency)return {price};
 const rate=String(exchangeRate??'').trim();if(!/^\d{1,6}(?:\.\d{1,8})?$/.test(rate)||Number(rate)<=0)throw Error('Enter a positive exchange rate (up to 8 decimal places).');
 const [whole,frac='']=rate.split('.'),den=10n**BigInt(frac.length),num=BigInt(whole+frac),converted=amount(Number((BigInt(price)*num+den/2n)/den));
 return {price:converted,sourceCurrency,sourcePrice:price,exchangeRate:rate};
}
function eventAmount(e,currency){if(e.sourceCurrency==null){if(e.sourcePrice!=null||e.exchangeRate!=null)throw Error('Incomplete original currency data.');return {price:amount(e.price)};}
 const a=purchaseAmount(e.sourcePrice,e.sourceCurrency,e.exchangeRate,currency);if(a.price!==e.price)throw Error('Converted price does not match saved exchange rate.');return a;
}
export function originalMoney(e,reportingCurrency){return e.sourceCurrency?`${money(e.sourcePrice,e.sourceCurrency)} ${e.sourceCurrency} → ${money(e.price,reportingCurrency)} ${reportingCurrency}`:money(e.price,reportingCurrency);}
export function validatePurchase(p,currency='GBP'){if(!p||typeof p.id!=='string'||!/^p-[a-z0-9-]{1,80}$/.test(p.id)||!validDate(p.date))throw Error('Invalid purchase ID or date.');const airports=airportCodes(p.airports);if(!Array.isArray(p.upgrades)||p.upgrades.length>100)throw Error('Invalid upgrade list (maximum 100).');const upgrades=p.upgrades.map(u=>{if(!validDate(u.date)||u.date<p.date)throw Error('Upgrade date must be on or after the purchase date.');const subset=airportCodes(u.airports);if(subset.some(a=>!airports.includes(a)))throw Error('Upgrade airports must belong to the original purchase.');return {date:u.date,...eventAmount(u,currency),airports:subset};});return {id:p.id,airports,date:p.date,store:text(p.store,'purchase store'),developer:text(p.developer,'developer'),...eventAmount(p,currency),upgrades};}
export function ledger(raw){if(raw==null)return {currency:'GBP',purchases:[]};if(!currencies.includes(raw.currency)||!Array.isArray(raw.purchases))throw Error('Invalid payware ledger.');const purchases=raw.purchases.map(p=>validatePurchase(p,raw.currency));if(new Set(purchases.map(p=>p.id)).size!==purchases.length)throw Error('Duplicate purchase IDs.');return {currency:raw.currency,purchases};}
// Only used to attribute wholly unused spend to table rows, not to calculate rates.
export function shares(event){const a=airportCodes(event.airports),q=Math.floor(event.price/a.length),r=event.price%a.length;return a.map((airport,i)=>({airport,date:event.date,price:q+Number(i<r)}));}
// A purchase or upgrade is a single cost pool. Each eligible flight-airport
// pair uses one share (both ends at the same airport count once). All members
// of that pool have the same rate, including airports with no visits yet.
export function calculatePayware(data,flights){
 const l=ledger(data),visits=new Map(),flightCosts=new Map(),airports=new Map();
 let total=0,allocated=0,unallocated=0;
 for(const f of flights){
  if(!validDate(f.departure_date))continue;
  for(const a of new Set([code(f.visit_departure_icao),code(f.visit_arrival_icao)])){
   if(!a)continue;if(!visits.has(a))visits.set(a,new Map());
   visits.get(a).set(f.id,f);
  }
 }
 for(const p of l.purchases)for(const e of [p,...p.upgrades]){
  total+=e.price;
  const members=e.airports.map(airport=>({airport,eligible:[...(visits.get(airport)?.values()||[])].filter(f=>f.departure_date>=e.date)}));
  const count=members.reduce((n,m)=>n+m.eligible.length,0);
  const rate=e.price/Math.max(1,count);
  if(count)allocated+=e.price;else unallocated+=e.price;
  // Attribute used spend by actual activity. For a wholly unused pool,
  // distribute unallocated spend once across member rows (not the rates).
  const unusedShares=count?null:new Map(shares(e).map(s=>[s.airport,s.price]));
  for(const {airport,eligible} of members){
   let a=airports.get(airport);
   if(!a){a={airport,spent:0,costPerFlight:0,allocated:0,unallocated:0,firstDate:e.date,flightIds:new Set(),events:[]};airports.set(airport,a);}
   const used=eligible.length*rate,unused=unusedShares?.get(airport)||0;
   a.spent+=used+unused;a.allocated+=used;a.unallocated+=unused;a.costPerFlight+=rate;
   if(e.date<a.firstDate)a.firstDate=e.date;
   a.events.push({airport,date:e.date,price:used+unused,poolPrice:e.price,poolCount:count,count:eligible.length,rate});
   for(const f of eligible){
    a.flightIds.add(f.id);const c=flightCosts.get(f.id)||{total:0,airports:new Map()};
    c.total+=rate;c.airports.set(airport,(c.airports.get(airport)||0)+rate);flightCosts.set(f.id,c);
   }
  }
 }
 return {currency:l.currency,purchases:l.purchases,total,allocated,unallocated,flightCosts,airports:[...airports.values()].map(a=>({...a,flights:a.flightIds.size})).sort((a,b)=>b.costPerFlight-a.costPerFlight||a.airport.localeCompare(b.airport))};
}
export function money(minor,currency='GBP'){return new Intl.NumberFormat(undefined,{style:'currency',currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(minor/100);}
export function replacePurchase(raw,prior,next,currency){const l=ledger(raw);if(l.purchases.length&&currency!==l.currency)throw Error('Ledger currency changed or differs. Refresh cloud.');if(!currencies.includes(currency))throw Error('Choose a ledger currency.');const existing=prior&&l.purchases.find(p=>p.id===prior.id);if(prior&&JSON.stringify(existing)!==JSON.stringify(prior))throw Error('Purchase changed on another device. Refresh cloud and try again.');if(!prior&&next&&l.purchases.some(p=>p.id===next.id))throw Error('Purchase ID already exists.');const purchases=l.purchases.filter(p=>p.id!==prior?.id);if(next)purchases.push(validatePurchase(next,currency));return ledger({currency,purchases});}
