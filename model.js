import {parseStats,aggregate,duration,seconds,groupFlight} from './legacy-model.js';
export {parseStats,aggregate,duration,seconds,groupFlight};
const txt=(v,n=256)=>String(v??'').trim().slice(0,n), num=v=>typeof v==='number'&&Number.isFinite(v);
const missing=v=>!v||/^(?:N\/A|NA|UNKNOWN|UNRESOLVED|NULL|NONE|<BLANK>|\?|[-–—]+)$/i.test(String(v).trim());
const regValue=v=>missing(txt(v))?'':txt(v).toUpperCase();
export const issueLabels={missing_registration:'Missing registration',registration_format:'Unusual registration format',registration_models:'Registration used with multiple models',missing_callsign:'Missing callsign',missing_model:'Missing aircraft model',missing_family:'Missing aircraft family',missing_airline:'Missing airline / operation',missing_departure:'Missing departure airport',missing_arrival:'Missing arrival airport',zero_block:'Zero block time',invalid_flight_time:'Airborne time exceeds block time',missing_time:'Missing or inconsistent departure time',missing_rate:'Missing landing rate',multiple_rates:'Multiple recorded landing rates',nonnegative_rate:'Non-negative landing rate',rate_count_conflict:'Rate present with zero landings',provisional_count:'Provisional landing count',invalid_rate:'Invalid recorded landing-rate data',invalid_count:'Invalid recorded landing count',unmapped:'Unmapped route',origin_fallback:'Departure uses track-point coordinates',destination_fallback:'Arrival uses track-point coordinates',diversion:'Diverted flight'};
// Each acknowledgement is tied to the actual evidence, not a global reviewed boolean.
export function allIssues(f){const out=[];const add=(id,v)=>out.push({id,label:issueLabels[id],key:JSON.stringify(v)});
 if(missing(f.aircraft_registration))add('missing_registration',f.aircraft_registration||'');
 else if(!/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(f.aircraft_registration)||!/[A-Z]/.test(f.aircraft_registration)||f.aircraft_registration.length>20)add('registration_format',f.aircraft_registration);
 if(f.registration_models?.registration===f.aircraft_registration&&f.registration_models.models.includes(f.aircraft_icao))add('registration_models',f.registration_models);
 for(const [id,k] of [['missing_callsign','callsign'],['missing_model','aircraft_icao'],['missing_family','aircraft_family'],['missing_airline','airline'],['missing_departure','visit_departure_icao'],['missing_arrival','visit_arrival_icao']])if(missing(f[k]))add(id,f[k]||'');
 if(f.block_hours===0)add('zero_block',0);
 if(f.flight_seconds!=null&&f.flight_seconds>f.block_hours*3600+1)add('invalid_flight_time',[f.flight_seconds,f.block_hours]);
 if(!f.manual&&(!/^\d{4}-\d{2}-\d{2}[T ](?:[01]\d|2[0-3]):[0-5]\d/.test(f.departure_time)||!f.departure_time.startsWith(f.departure_date)))add('missing_time',f.departure_time||'');
 if(f.landings>0&&f.landing_rate==null)add('missing_rate',null);
 if(f.rate_candidates.length>1)add('multiple_rates',f.rate_candidates);
 if(f.landing_rate!=null&&f.landing_rate>=0)add('nonnegative_rate',f.landing_rate);
 if(f.landings===0&&f.landing_rate!=null)add('rate_count_conflict',[f.landings,f.landing_rate]);
 if(f.landings_assumed)add('provisional_count',f.landings);
 for(const id of ['invalid_rate','invalid_count'])if(f.source_issues?.[id])add(id,f.source_issues[id]);
 if(!f.mappable)add('unmapped',[f.visit_departure_icao,f.visit_arrival_icao]);
 if(/track/i.test(f.origin_source))add('origin_fallback',[f.visit_departure_icao,f.origin_lat,f.origin_lon]);
 if(/track/i.test(f.destination_source))add('destination_fallback',[f.visit_arrival_icao,f.destination_lat,f.destination_lon]);
 if(f.has_diverted)add('diversion',[f.visit_departure_icao,f.visit_arrival_icao]);
 return out;}
export const pendingIssues=f=>allIssues(f).filter(i=>f.review_ack?.[i.id]!==i.key);
export function updateReview(f){f.review_required=pendingIssues(f).length>0;return f;}
export function acknowledgeIssues(f,issues){f.review_ack={...f.review_ack};for(const i of issues)f.review_ack[i.id]=i.key;return updateReview(f);}

export const editable=['departure_date','callsign','aircraft_icao','aircraft_registration','aircraft_family','airline','visit_departure_icao','visit_arrival_icao','block_hours','landings','landing_rate','notes','review_required','aircraft_id'];
export function hash(s){let h=2166136261;for(const c of s){h=Math.imul(h^c.charCodeAt(0),16777619);}return (h>>>0).toString(16).padStart(8,'0');}
// Identity remains immutable when the user edits fields. Encode full tuple, not a lossy hash.
export function identity(r){const key=JSON.stringify([r.departure_time||r.departure_date,txt(r.callsign).toUpperCase(),txt(r.visit_departure_icao??r.from_icao).toUpperCase(),txt(r.visit_arrival_icao??r.to_icao).toUpperCase()]);return `${r.departure_date.slice(0,4)}_${Array.from(new TextEncoder().encode(key),b=>b.toString(16).padStart(2,'0')).join('')}`;}
export function bucket(id){return 'y'+id.slice(0,4)+'_'+(parseInt(hash(id),16)%16).toString(16);}
export function ordered(rows){return [...rows].sort((a,b)=>b.departure_date.localeCompare(a.departure_date)||b.departure_time.localeCompare(a.departure_time)||b.id.localeCompare(a.id));}
export function normalizeFlight(r,{legacy=false}={}){
 if(!r||!/^\d{4}-\d{2}-\d{2}$/.test(r.departure_date)||!num(r.block_hours)||r.block_hours<0||r.block_hours>1000)throw Error('Invalid flight date or block time.');
 const f={};for(const k of ['departure_date','departure_time','callsign','from_icao','to_icao','aircraft_icao','aircraft_family','airline','origin_name','destination_name','origin_source','destination_source'])f[k]=txt(r[k]);
 for(const k of ['callsign','from_icao','to_icao','aircraft_icao','aircraft_family','airline'])f[k]=f[k].toUpperCase();
 f.visit_departure_icao=txt(r.visit_departure_icao??r.from_icao).toUpperCase();f.visit_arrival_icao=txt(r.visit_arrival_icao??r.to_icao).toUpperCase();
 f.id=txt(r.id,1500)||identity(f);if(!/^\d{4}_[A-Za-z0-9_-]+$/.test(f.id))throw Error('Invalid record ID.');
 f.aircraft_id=typeof r.aircraft_id==='string'&&/^p_[a-f0-9]+$/.test(r.aircraft_id)?r.aircraft_id:'';
 f.aircraft_registration=regValue(r.aircraft_registration??r.registration??r.aircraft_tail??r.tail_number??(typeof r.tail==='string'?r.tail:r.tail?.number));f.notes=txt(r.notes,10000);
 f.has_diverted=r.has_diverted===true;f.block_hours=r.block_hours;f.flight_seconds=num(r.flight_seconds)&&r.flight_seconds>=0?r.flight_seconds:num(r.flight_hours)&&r.flight_hours>=0?r.flight_hours*3600:null;
 const raw=Array.isArray(r.landing_events)?r.landing_events:[];
 // Keep the source candidates for review only. Exactly one scalar rate is used by the logbook.
 f.rate_candidates=(Array.isArray(r.rate_candidates)?r.rate_candidates:raw.map(e=>e?.landingRate)).filter(num);
 f.rate_source_present=r.rate_source_present??(Object.hasOwn(r,'landingRate')||Object.hasOwn(r,'landing_rate')||Object.hasOwn(r,'landing_events'));
 f.landing_rate=Object.hasOwn(r,'landing_rate')?(num(r.landing_rate)?r.landing_rate:null):num(r.landingRate)?r.landingRate:f.rate_candidates.at(-1)??null;
 const count=r.landings??r.landing_count??r.landingCount;
 f.landings=Number.isSafeInteger(count)&&count>=0?count:1;
 f.landings_assumed=r.landings_assumed??!(Number.isSafeInteger(count)&&count>=0);
 f.review_required=false;
 f.manual_fields=Array.isArray(r.manual_fields)?r.manual_fields.filter(k=>editable.includes(k)):[];
 f.manual=r.manual===true;
 const lat=r.route_lats,lon=r.route_lons;f.mappable=r.mappable===true&&Array.isArray(lat)&&Array.isArray(lon)&&lat.length===lon.length&&lat.length>=2&&lat.length<=2000&&lat.every(x=>num(x)&&Math.abs(x)<=90)&&lon.every(x=>num(x)&&Math.abs(x)<=360);
 f.route_lats=f.mappable?lat:[];f.route_lons=f.mappable?lon:[];
 for(const [k,d] of [['origin_lat',f.route_lats[0]],['origin_lon',f.route_lons[0]],['destination_lat',f.route_lats.at(-1)],['destination_lon',f.route_lons.at(-1)]])f[k]=num(r[k])?r[k]:d??null;
 f.source_issues={};for(const id of ['invalid_rate','invalid_count'])if(typeof r.source_issues?.[id]==='string')f.source_issues[id]=txt(r.source_issues[id],500);
 if(!Object.hasOwn(r,'source_issues')){
  if(raw.some(e=>!num(e?.landingRate))||(r.landingRate!=null&&!num(r.landingRate))||(r.landing_rate!=null&&!num(r.landing_rate))||(num(r.landingRate)&&f.rate_candidates.length&&r.landingRate!==f.rate_candidates.at(-1)))f.source_issues.invalid_rate='Invalid event, invalid final rate or final rate disagrees with last event';
  if(count!=null&&(!Number.isSafeInteger(count)||count<0))f.source_issues.invalid_count=txt(count);
 }
 f.registration_models=r.registration_models&&Array.isArray(r.registration_models.models)?{registration:regValue(r.registration_models.registration),models:r.registration_models.models.filter(x=>typeof x==='string').sort()}:null;
 f.review_ack={};for(const [k,v] of Object.entries(r.review_ack||{}))if(Object.hasOwn(issueLabels,k)&&typeof v==='string')f.review_ack[k]=v;
 // v1.1's old checkbox only acknowledged the multiple-rate issue.
 if(!Object.hasOwn(r,'review_ack')&&r.review_required===false&&f.manual_fields.includes('review_required')&&f.rate_candidates.length>1)f.review_ack.multiple_rates=JSON.stringify(f.rate_candidates);
 return updateReview(f);
}
export function parseReport(html){
 const m=/\bconst\s+routes\s*=\s*/.exec(html);if(!m)throw Error('No Volanta Reader routes array found.');const start=m.index+m[0].length;let depth=0,q=false,esc=false,end=-1;
 if(html[start]!=='[')throw Error('Expected JSON routes array.');for(let i=start;i<html.length;i++){const c=html[i];if(q){if(esc)esc=false;else if(c==='\\')esc=true;else if(c==='"')q=false;}else if(c==='"')q=true;else if(c==='[')depth++;else if(c===']'&&--depth===0){end=i+1;break;}}if(end<0)throw Error('Incomplete routes array.');
 const p=html.match(/<pre\b[^>]*\bid\s*=\s*["']resultsText["'][^>]*>([\s\S]*?)<\/pre>/i);if(!p)throw Error('Missing report statistics.');
 const text=p[1].replace(/&(?:lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi,x=>{const k=x.slice(1,-1);return ({lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"})[k]??(k[0]==='#'?String.fromCodePoint(k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):+k.slice(1)):x);});
 return fromReport(JSON.parse(html.slice(start,end)),text);
}
const groupKey={type:'aircraft_icao',family:'aircraft_family',airline:'airline'};
export function signature(rows){return hash(JSON.stringify(rows.map(f=>[f.id,f.block_hours]).sort((a,b)=>a[0].localeCompare(b[0]))));}
export function fromReport(rows,text){const flights=rows.map(r=>normalizeFlight(r)),registrations=new Map();for(const f of flights)if(f.aircraft_registration&&!missing(f.aircraft_icao)){if(!registrations.has(f.aircraft_registration))registrations.set(f.aircraft_registration,new Set());registrations.get(f.aircraft_registration).add(f.aircraft_icao);}for(const f of flights){const models=registrations.get(f.aircraft_registration);if(models?.size>1)f.registration_models={registration:f.aircraft_registration,models:[...models].sort()};updateReview(f);}const s=parseStats(text),meta={airport:Object.fromEntries(s.airport),baseline:{total:{flight:s.flightSeconds,signature:signature(flights)},type:{},family:{},airline:{}}};
 for(const [kind,key] of Object.entries(groupKey))for(const [label,v] of s[kind])meta.baseline[kind][label]={...v,signature:signature(flights.filter(f=>(f[key]||'UNKNOWN')===label))};
 // Prefer full endpoint names over fixed-width report table names.
 for(const f of flights)for(const [code,name,lat,lon,source] of [[f.visit_departure_icao,f.origin_name,f.origin_lat,f.origin_lon,f.origin_source],[f.visit_arrival_icao,f.destination_name,f.destination_lat,f.destination_lon,f.destination_source]])if(code){const old=meta.airport[code]||{};meta.airport[code]={...old,name:name||old.name||'',...(source==='airports.json'&&num(lat)&&num(lon)?{lat,lon}:{})};}
 meta.richRates=flights.some(f=>f.rate_source_present);return {flights,meta};}
export function mergeFlight(old,incoming){if(!old)return incoming;old=normalizeFlight(old);if(old.manual)return old;const f={...incoming,manual_fields:old.manual_fields,manual:old.manual};
 // Missing fields in older reports must never erase richer data or completed reviews.
 for(const k of ['aircraft_registration','notes'])if(!incoming[k]&&old[k])f[k]=old[k];
 if(!incoming.rate_source_present&&old.rate_source_present)for(const k of ['rate_source_present','rate_candidates','landing_rate'])f[k]=old[k];
 if(incoming.landings_assumed&&!old.landings_assumed){f.landings=old.landings;f.landings_assumed=false;}
 if(!incoming.mappable&&old.mappable)for(const k of ['mappable','route_lats','route_lons','origin_lat','origin_lon','destination_lat','destination_lon','origin_name','destination_name','origin_source','destination_source'])f[k]=old[k];
 if(incoming.flight_seconds==null)f.flight_seconds=old.flight_seconds;
 for(const k of old.manual_fields)f[k]=old[k];
 if(old.manual_fields.includes('landings'))f.landings_assumed=old.landings_assumed;
 if(old.manual_fields.includes('departure_date'))f.departure_time=old.departure_time;
 if(!incoming.aircraft_registration&&old.aircraft_registration)f.registration_models=old.registration_models;
 f.source_issues={...incoming.source_issues};if(!incoming.rate_source_present&&old.source_issues.invalid_rate)f.source_issues.invalid_rate=old.source_issues.invalid_rate;
 if(incoming.landings_assumed&&old.source_issues.invalid_count)f.source_issues.invalid_count=old.source_issues.invalid_count;
 f.review_ack={...incoming.review_ack,...old.review_ack};
 if(!f.aircraft_id&&old.aircraft_id)f.aircraft_id=old.aircraft_id;
 if(!incoming.rate_source_present&&old.rate_source_present){for(const k of ['aircraft_family','aircraft_icao','airline','mappable','route_lats','route_lons','origin_lat','origin_lon','destination_lat','destination_lon','origin_name','destination_name','origin_source','destination_source'])f[k]=old[k];}
 if(old.manual_fields.some(k=>['visit_departure_icao','visit_arrival_icao'].includes(k)))for(const k of ['from_icao','to_icao','mappable','route_lats','route_lons','origin_lat','origin_lon','destination_lat','destination_lon','origin_name','destination_name','origin_source','destination_source'])f[k]=old[k];
 return updateReview(f);}
export function mergeMeta(old={},incoming={}){const stale=old.richRates&&!incoming.richRates;const airport={...old.airport};for(const [code,v] of Object.entries(incoming.airport||{})){const prior=airport[code]||{};airport[code]=stale?{...v,...prior}:{...prior,...v,name:v.name||prior.name||'',country:v.country||prior.country||''};}return {...old,airport,baseline:!stale&&incoming.baseline?.total?.flight!=null?incoming.baseline:old.baseline??null,richRates:!!(old.richRates||incoming.richRates)};}
export function filterFlights(rows,f){const q=(f.search||'').toUpperCase();return ordered(rows).filter(r=>(!f.from||r.departure_date>=f.from)&&(!f.to||r.departure_date<=f.to)&&(!f.type||r.aircraft_icao===f.type)&&(!f.family||r.aircraft_family===f.family)&&(!f.airline||r.airline===f.airline)&&(!f.registration||r.aircraft_registration===f.registration)&&(!f.profileFilter||r.aircraft_id===f.profileFilter)&&(!f.departure||r.visit_departure_icao===f.departure.toUpperCase().trim())&&(!f.arrival||r.visit_arrival_icao===f.arrival.toUpperCase().trim())&&(!f.review|| (f.review==='review'?pendingIssues(r).length>0:f.review==='missing'?r.landing_rate==null:f.review==='assumed'?r.landings_assumed:f.review==='clear'?pendingIssues(r).length===0:pendingIssues(r).some(i=>i.id===f.review)))&&(!q||[r.callsign,r.aircraft_model||'',r.aircraft_icao,r.aircraft_registration,r.visit_departure_icao,r.visit_arrival_icao,r.notes].some(v=>v.toUpperCase().includes(q))));}
export function airborne(rows,baseline){if(rows.every(f=>f.flight_seconds!=null))return rows.reduce((s,f)=>s+f.flight_seconds,0);return baseline?.signature===signature(rows)?baseline.flight:null;}
export function greatCircle(a,b){const rad=Math.PI/180;const v=p=>[Math.cos(p.lat*rad)*Math.cos(p.lon*rad),Math.cos(p.lat*rad)*Math.sin(p.lon*rad),Math.sin(p.lat*rad)];const x=v(a),y=v(b),omega=Math.acos(Math.max(-1,Math.min(1,x.reduce((s,n,i)=>s+n*y[i],0))));if(Math.abs(Math.PI-omega)<1e-8)return null;const lat=[],lon=[];for(let i=0;i<40;i++){const t=i/39,den=Math.sin(omega),z=omega<1e-8?x:x.map((n,j)=>(Math.sin((1-t)*omega)*n+Math.sin(t*omega)*y[j])/den);lat.push(Math.atan2(z[2],Math.hypot(z[0],z[1]))/rad);lon.push(Math.atan2(z[1],z[0])/rad);}return [lat,lon];}
export function remap(f,airports){const a=airports[f.visit_departure_icao],b=airports[f.visit_arrival_icao];f.from_icao=f.visit_departure_icao;f.to_icao=f.visit_arrival_icao;f.origin_name=a?.name||'';f.destination_name=b?.name||'';f.origin_lat=a?.lat??null;f.origin_lon=a?.lon??null;f.destination_lat=b?.lat??null;f.destination_lon=b?.lon??null;f.origin_source=f.destination_source='';const route=a&&b&&[a.lat,a.lon,b.lat,b.lon].every(num)?greatCircle(a,b):null;f.mappable=!!route;[f.route_lats,f.route_lons]=route||[[],[]];return f;}
export function encodePayload(data){const payload=JSON.stringify(data);if(new TextEncoder().encode(payload).length>850000)throw Error('Storage bucket exceeds safe size; contact developer to repartition. Nothing in this bucket was written.');return payload;}
