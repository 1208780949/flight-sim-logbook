// Temporary historical correction importer. Never creates flights or changes immutable IDs.
import {normalizeFlight,bucket,encodePayload} from './model.js';
import {liveRecords} from './deletion.js';
const key=(date,dep,arr)=>JSON.stringify([date,String(dep??'').trim().toUpperCase(),String(arr??'').trim().toUpperCase()]);
const flightKey=f=>key(f.departure_date,f.visit_departure_icao,f.visit_arrival_icao);
const sourceKey=r=>key(r.date,r.departure,r.arrival);
// Airline guard compares the first three characters of the two callsigns, not the aircraft profile.
const airlinePrefix=c=>String(c??'').trim().toUpperCase().match(/^[A-Z]{3}/)?.[0]??null;
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function parseCorrections(text){
 const d=JSON.parse(text);if(d?.schema!=='flight-logbook-landing-corrections-v1'||!Array.isArray(d.rows)||!d.rows.length||d.rows.length>10000)throw Error('Select the extracted landing_corrections.json file (not a Volanta report or backup).');
 return d.rows.map((r,i)=>{if(!r||!validDate(r.date)||!['departure','arrival'].every(k=>typeof r[k]==='string'&&/^[A-Z0-9-]{2,12}$/.test(r[k]))||typeof r.callsign!=='string'||!r.callsign.trim()||r.callsign.length>256||!Number.isSafeInteger(r.block_seconds)||r.block_seconds<0||r.block_seconds>3600000||typeof r.landing_rate!=='number'||!Number.isFinite(r.landing_rate))throw Error(`Invalid correction row ${i+1}. No changes made.`);return {date:r.date,departure:r.departure,arrival:r.arrival,callsign:r.callsign.trim().toUpperCase(),block_seconds:r.block_seconds,landing_rate:r.landing_rate,page:r.page??null};});
}
export function planCorrections(all,source){
 const flights=new Map(),sources=new Map();
 for(const [k,records] of all)for(const original of liveRecords(records)){const f=normalizeFlight(original);if(bucket(f.id)!==k)throw Error('Unexpected flight storage location. No corrections applied.');const key=flightKey(f);if(!flights.has(key))flights.set(key,[]);flights.get(key).push({f,original,k});}
 for(const r of source)sources.set(sourceKey(r),(sources.get(sourceKey(r))||0)+1);
 const counts={source:source.length,matched:0,unmatched:0,ambiguous:0,protected:0,filled:0,blockChanged:0,callsignChanged:0,callsignSkipped:0,updated:0,unchanged:0},details=[],changes=new Map();
 for(const r of source){const k=sourceKey(r),matches=flights.get(k)||[],detail={...r,status:'',id:null,oldCall:null,newCall:null,oldBlock:null,newBlock:null,oldRate:null,newRate:null};
  if(!matches.length){counts.unmatched++;detail.status='No matching flight';details.push(detail);continue;}
  if(matches.length!==1||sources.get(k)!==1){counts.ambiguous++;detail.status=`Ambiguous (${matches.length} logbook, ${sources.get(k)} source rows)`;details.push(detail);continue;}
  const {f,original,k:bk}=matches[0];counts.matched++;const patch={},fields=[];
  detail.id=f.id;detail.oldCall=f.callsign;detail.oldBlock=f.block_hours*3600;detail.oldRate=f.landing_rate;
  // Zero is a real recorded rate. Never replace an existing numeric rate or its block time.
  if(f.landing_rate==null){patch.landing_rate=r.landing_rate;patch.block_hours=r.block_seconds/3600;fields.push('landing_rate','block_hours');counts.filled++;if(patch.block_hours!==f.block_hours)counts.blockChanged++;}else counts.protected++;
  const oldPrefix=airlinePrefix(f.callsign),newPrefix=airlinePrefix(r.callsign);
  const skipCall=f.callsign!==r.callsign&&(!oldPrefix||oldPrefix!==newPrefix);
  if(f.callsign!==r.callsign){if(skipCall)counts.callsignSkipped++;else{patch.callsign=r.callsign;fields.push('callsign');counts.callsignChanged++;}}
  detail.newCall=patch.callsign??f.callsign;detail.newBlock=(patch.block_hours??f.block_hours)*3600;detail.newRate=patch.landing_rate??f.landing_rate;
  if(fields.length){const next={...original,...patch,manual_fields:[...new Set([...f.manual_fields,...fields])]};next.review_required=normalizeFlight(next).review_required;const records=changes.get(bk)||{...all.get(bk)};records[f.id]=next;changes.set(bk,records);counts.updated++;detail.status=fields.join(', ');}else{counts.unchanged++;detail.status='Unchanged (rate protected)';}
  if(skipCall)detail.status+=`; callsign skipped: ${f.callsign||'—'} → ${r.callsign} (airline prefix mismatch or missing)`;
  details.push(detail);
 }
 let bytes=0;for(const records of changes.values())bytes+=new TextEncoder().encode(encodePayload(records)).length;
 if(changes.size>500||bytes>8*1024*1024)throw Error('Correction exceeds safe atomic transaction size. No changes made.');
 return {counts,details,changes};
}
// Compare decisions against the preview; reject stale or newly ambiguous matches.
export const correctionPreviewKey=p=>JSON.stringify(p.details);
