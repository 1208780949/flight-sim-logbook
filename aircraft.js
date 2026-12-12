import {normalizeFlight,updateReview} from './model.js';
const text=(v,n=128)=>String(v??'').trim().slice(0,n), upper=v=>text(v).toUpperCase();
const clean=v=>/^(?:N\/A|NA|UNKNOWN|UNRESOLVED|NULL|NONE|\?|[-–—]+)$/i.test(upper(v))?'':upper(v);
export const profileKey=(icao,registration,airline)=>JSON.stringify([clean(icao),clean(registration),clean(airline)]);
export const flightKey=f=>profileKey(f.aircraft_icao,f.aircraft_registration,f.airline);
export const currentKey=p=>profileKey(p.icao,p.registration,p.airline);
export const profileId=key=>'p_'+Array.from(new TextEncoder().encode(key),b=>b.toString(16).padStart(2,'0')).join('');
export function normalizeProfile(p){if(!p||!/^p_[a-f0-9]+$/.test(p.id))throw Error('Invalid aircraft profile ID.');const icao=clean(p.icao),registration=clean(p.registration),airline=clean(p.airline);return {id:p.id,model:text(p.model)||icao||'Unknown aircraft',icao,registration,airline,family:upper(p.family)||icao||'UNKNOWN',aliases:[...new Set([...(Array.isArray(p.aliases)?p.aliases.filter(x=>typeof x==='string'):[]),profileKey(icao,registration,airline)])].sort()};}
export function profileIndex(profiles){const index=new Map();for(const p of Object.values(profiles||{}))for(const key of p.aliases){if(index.has(key)&&index.get(key)!==p.id)throw Error('Two aircraft profiles claim the same ICAO / registration / airline identity.');index.set(key,p.id);}return index;}
export function normalizeProfiles(raw={}){const out={};for(const [id,p] of Object.entries(raw)){const n=normalizeProfile(p);if(id!==n.id)throw Error('Aircraft profile key mismatch.');out[id]=n;}profileIndex(out);return out;}
export function mergeProfiles(old={},incoming={}){const out=normalizeProfiles(old);for(const [id,p] of Object.entries(normalizeProfiles(incoming)))if(!out[id])out[id]=p;profileIndex(out);return out;}
export function createProfile(values,profiles={},existing=null){const icao=clean(values.icao),registration=clean(values.registration),airline=clean(values.airline),model=text(values.model);if(!icao||!registration||!airline||!model)throw Error('Aircraft model, ICAO code, registration and airline are required. Use GA for private operations.');if(!/^[A-Z0-9]{2,8}$/.test(icao))throw Error('Enter a valid ICAO designator (2–8 letters/numbers).');const key=profileKey(icao,registration,airline),id=existing?.id||profileId(key),index=profileIndex(profiles);if(index.has(key)&&index.get(key)!==existing?.id)throw Error('An aircraft profile already exists for this ICAO / registration / airline (including a previous identity).');if(!existing&&profiles[id])throw Error('Aircraft profile already exists.');return normalizeProfile({id,model,icao,registration,airline,family:values.family||existing?.family||icao,aliases:existing?.aliases||[]});}
// Infer only a provisional identity when the source is missing registration; never assign it to a known tail.
export function ensureProfiles(raw,flights){const profiles=normalizeProfiles(raw),index=profileIndex(profiles);for(const f of flights){const key=flightKey(f);if(f.aircraft_id&&profiles[f.aircraft_id]&&(f.manual_fields?.includes('aircraft_id')||profiles[f.aircraft_id].aliases.includes(key)))continue;if(index.has(key))continue;const id=profileId(key);if(profiles[id])throw Error('Aircraft profile ID collision.');profiles[id]=normalizeProfile({id,model:clean(f.aircraft_icao)||'Unknown aircraft',icao:f.aircraft_icao,registration:f.aircraft_registration,airline:f.airline,family:f.aircraft_family,aliases:[key]});index.set(key,id);}return profiles;}
export function linkFlight(f,profiles,index=profileIndex(profiles)){const key=flightKey(f);const selected=f.aircraft_id&&profiles[f.aircraft_id];const id=selected&&(f.manual_fields?.includes('aircraft_id')||selected.aliases.includes(key))?selected.id:index.get(key);if(!id)throw Error('No aircraft profile for flight '+f.id);return {...f,aircraft_id:id};}
export function projectFlight(f,profiles,index=profileIndex(profiles)){const linked=linkFlight(f,profiles,index),p=profiles[linked.aircraft_id];return {...updateReview({...linked,aircraft_icao:p.icao,aircraft_registration:p.registration,airline:p.airline,aircraft_family:p.family}),aircraft_model:p.model};}
export function profileTotals(profiles,flights){const totals=Object.fromEntries(Object.keys(profiles).map(id=>[id,{flights:0,block:0,landings:0,rates:0,rateSum:0,provisional:0}]));for(const f of flights){const t=totals[f.aircraft_id];if(!t)throw Error('Flight has no aircraft profile.');t.flights++;t.block+=f.block_hours*3600;t.landings+=f.landings;t.provisional+=Number(f.landings_assumed);if(f.landings>0&&Number.isFinite(f.landing_rate)){t.rates++;t.rateSum+=f.landing_rate;}}for(const t of Object.values(totals))t.average=t.rates?t.rateSum/t.rates:null;return totals;}
export const completeProfile=p=>!!(p.icao&&p.registration&&p.airline);
export const profileLabel=p=>`${p.model} (${p.icao||'no ICAO'}) · ${p.registration||'missing registration'} · ${p.airline||'missing airline'}`;

// All filters and sorts use the local registry and computed numeric totals.
export const profileColumns=['model','icao','registration','airline','block','landings','average'];
export function selectProfiles(profiles,totals,filters={},sort='model',direction=1){
 const q=(filters.search||'').trim().toUpperCase();
 if(!profileColumns.includes(sort))sort='model';
 const numeric=['block','landings','average'].includes(sort);
 const tie=(a,b)=>a.model.localeCompare(b.model)||a.registration.localeCompare(b.registration)||a.airline.localeCompare(b.airline)||a.id.localeCompare(b.id);
 return Object.values(profiles).filter(p=>{const t=totals[p.id];return (!q||[p.model,p.icao,p.registration,p.airline,p.family].some(v=>v.toUpperCase().includes(q)))&&['model','icao','registration','airline','family'].every(k=>!filters[k]||p[k]===filters[k])&&(!filters.status||(filters.status==='complete'?completeProfile(p):!completeProfile(p)))&&(!filters.activity||(filters.activity==='used'?t.flights>0:t.flights===0))&&(!filters.rate||(filters.rate==='available'?t.average!=null:t.average==null));}).sort((a,b)=>{const av=numeric?totals[a.id][sort]:a[sort],bv=numeric?totals[b.id][sort]:b[sort];if(av==null||bv==null)return av==null&&bv==null?tie(a,b):av==null?1:-1;return direction*(numeric?av-bv:av.localeCompare(bv,undefined,{numeric:true,sensitivity:'base'}))||tie(a,b);});
}

// Search by all identity fields; whitespace-separated terms may match different fields.
export function searchAircraft(profiles,query='',{includeId='',excludeId=''}={}){
 const terms=String(query).trim().toUpperCase().split(/\s+/).filter(Boolean);
 const compact=s=>s.replace(/[^A-Z0-9]/g,'');
 return Object.values(profiles).filter(p=>p.id!==excludeId&&(completeProfile(p)||p.id===includeId)&&terms.every(term=>[p.model,p.icao,p.registration,p.airline,p.family].some(v=>v.toUpperCase().includes(term)||(compact(term)&&compact(v.toUpperCase()).includes(compact(term)))))).sort((a,b)=>profileLabel(a).localeCompare(profileLabel(b),undefined,{numeric:true})||a.id.localeCompare(b.id));
}
// Reassign persisted and implicit links; preserve every non-aircraft field and review evidence.
export function reassignAircraftRecords(records,profiles,sourceId,targetId,index=profileIndex(profiles)){
 const source=profiles[sourceId],target=profiles[targetId];
 if(!source||!target||sourceId===targetId||!completeProfile(target))throw Error('Select a different, complete destination aircraft.');
 const out={...records},ids=[];
 for(const [id,record] of Object.entries(records)){
  if(record.deleted===true)continue;
  const f=normalizeFlight(record);
  if(linkFlight(f,profiles,index).aircraft_id!==sourceId)continue;
  const identityFields=['aircraft_id','aircraft_icao','aircraft_registration','aircraft_family','airline'];
  out[id]=normalizeFlight({...f,aircraft_id:targetId,aircraft_icao:target.icao,aircraft_registration:target.registration,aircraft_family:target.family,airline:target.airline,manual_fields:[...new Set([...f.manual_fields,...identityFields])]});
  ids.push(id);
 }
 return {records:out,ids};
}
// Plan all changes before writing; reject stale source membership rather than moving unexpected flights.
export function planAircraftTransfer(shards,profiles,sourceId,targetId,expectedIds){
 const index=profileIndex(profiles),changes=new Map(),ids=[];
 for(const [key,records] of shards){const result=reassignAircraftRecords(records,profiles,sourceId,targetId,index);if(result.ids.length){changes.set(key,result.records);ids.push(...result.ids);}}
 const expected=[...expectedIds].sort();if(JSON.stringify(ids.sort())!==JSON.stringify(expected))throw Error('Linked flights changed on another device. Refresh cloud and try again.');
 return {changes,count:ids.length};
}
