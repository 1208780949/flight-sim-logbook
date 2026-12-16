import {currencies,validDate} from './payware.js';
const API='https://api.frankfurter.dev/v2/providers/ecb/rates';
const cache=new Map(), pending=new Map();
export function rateRequest(date,source,target,today=new Date().toISOString().slice(0,10)){
 if(!validDate(date)||date>today||date<'1999-01-04')throw Error('Choose a purchase date from 4 January 1999 through today, or enter the rate manually.');
 if(!currencies.includes(source)||!currencies.includes(target))throw Error('Unsupported currency.');
 const start=new Date(date+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-10);
 const from=start.toISOString().slice(0,10)<'1999-01-04'?'1999-01-04':start.toISOString().slice(0,10);
 return {from,date,source,target,url:`${API}?${new URLSearchParams({base:source,quotes:target,from,to:date})}`};
}
export function selectHistoricalRate(rows,request){
 if(!Array.isArray(rows))throw Error('Unexpected exchange-rate response.');
 const matches=rows.filter(r=>validDate(r?.date)&&r.date>=request.from&&r.date<=request.date&&String(r.base).toUpperCase()===request.source&&String(r.quote).toUpperCase()===request.target&&typeof r.rate==='number'&&Number.isFinite(r.rate)&&r.rate>0).sort((a,b)=>b.date.localeCompare(a.date));
 if(!matches.length)throw Error('No historical rate available. Enter the rate manually.');
 const rate=matches[0].rate.toFixed(8).replace(/0+$/,'').replace(/\.$/,'');
 if(!/^\d{1,6}(?:\.\d{1,8})?$/.test(rate)||Number(rate)<=0)throw Error('Rate outside supported range. Enter it manually.');
 return {rate,date:matches[0].date};
}
export async function historicalRate(date,source,target,fetcher=globalThis.fetch){
 const request=rateRequest(date,source,target);if(source===target)return {rate:'1',date};
 const key=request.url, cached=cache.get(key);if(cached&&Date.now()-cached.at<3600000)return cached.result;
 if(pending.has(key))return pending.get(key);
 const task=(async()=>{const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),10000);try{
 const response=await fetcher(key,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!response.ok)throw Error(`Exchange-rate service returned HTTP ${response.status}.`);
 const result=selectHistoricalRate(await response.json(),request);cache.set(key,{at:Date.now(),result});if(cache.size>256)cache.delete(cache.keys().next().value);return result;
 }finally{clearTimeout(timeout);}})();pending.set(key,task);try{return await task;}finally{pending.delete(key);}
}
// Independent row controller. Stale responses cannot replace manual edits or newer requests.
export function createRateController({read,write,status,isActive,lookup=historicalRate}){
 let generation=0;
 const reset=()=>{generation++;status('');};
 const manual=()=>{generation++;status('Manual rate — verify against your receipt.');};
 async function update({clear=false,force=false}={}){
  const token=++generation, snapshot=read();
  if(clear)write('');
  if(snapshot.source===snapshot.target){status('');return;}
  if(!snapshot.date){status('Select a purchase date to look up a rate.');return;}
  if(!force&&!clear&&snapshot.rate){status('Saved rate retained.');return;}
  status('Looking up ECB historical rate…');
  const current=()=>{const now=read();return generation===token&&isActive()&&now.date===snapshot.date&&now.source===snapshot.source&&now.target===snapshot.target;};
  try{const result=await lookup(snapshot.date,snapshot.source,snapshot.target);if(!current())return;write(result.rate);status(`ECB via Frankfurter · ${result.date}${result.date!==snapshot.date?' (previous available day)':''}. Editable.`);}
  catch(e){if(current())status(`Rate lookup failed: ${e.message||'network error'}. Enter a rate manually or retry.`);}
 }
 return {reset,manual,update};
}
