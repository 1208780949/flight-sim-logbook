// Pure parsing and aggregation functions, shared with the regression tests.
export const duration = sec => sec == null ? '—' : `${Math.floor(Math.round(sec)/3600)}:${String(Math.floor(Math.round(sec)/60)%60).padStart(2,'0')}:${String(Math.round(sec)%60).padStart(2,'0')}`;
export const seconds = str => { const m=String(str).match(/^(\d+):(\d{2}):(\d{2})$/); return m ? +m[1]*3600 + +m[2]*60 + +m[3] : null; };
const decode = s => s.replace(/&(?:lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi,x=>{const k=x.slice(1,-1);return ({lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"})[k]??(k[0]==='#'?String.fromCodePoint(k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):+k.slice(1)):x);});
export function parseReport(html){
 const match=/\bconst\s+routes\s*=\s*/.exec(html); if(!match)throw Error('No Volanta Reader routes array found.');
 const start=match.index+match[0].length; let depth=0,quoted=false,escaped=false,end=-1;
 if(html[start]!=='[')throw Error('Expected JSON routes array.');
 for(let i=start;i<html.length;i++){const c=html[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;}else if(c==='"')quoted=true;else if(c==='[')depth++;else if(c===']'&&--depth===0){end=i+1;break;}}
 if(end<0)throw Error('Incomplete routes array.');
 const pre=html.match(/<pre\b[^>]*\bid\s*=\s*["']resultsText["'][^>]*>([\s\S]*?)<\/pre>/i); if(!pre)throw Error('Missing original report statistics.');
 return normalize({flights:JSON.parse(html.slice(start,end)),reportText:decode(pre[1])});
}
const clean=(x,max=256)=>String(x??'').trim().slice(0,max);
const numeric=(x)=>typeof x==='number'&&Number.isFinite(x);
export function normalize(data){
 if(!Array.isArray(data.flights)||typeof data.reportText!=='string')throw Error('Invalid logbook data.');
 if(data.reportText.length>700000)throw Error('Report statistics exceed the storage limit.');
 const flights=data.flights.map((r,i)=>{
  if(!r||typeof r!=='object'||!numeric(r.block_hours)||r.block_hours<0||r.block_hours>1000)throw Error(`Invalid block time at flight ${i+1}.`);
  const f={};for(const k of ['departure_time','departure_date','callsign','from_icao','to_icao','aircraft_icao','aircraft_family','airline','origin_name','destination_name','origin_source','destination_source'])f[k]=clean(r[k]);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(f.departure_date))throw Error(`Invalid departure date at flight ${i+1}.`);
  f.aircraft_family=f.aircraft_family.toUpperCase();
  f.has_diverted=r.has_diverted===true;
  f.visit_departure_icao=clean(r.visit_departure_icao??r.from_icao); f.visit_arrival_icao=clean(r.visit_arrival_icao??r.to_icao);
  f.block_hours=r.block_hours; f.flight_seconds=numeric(r.flight_seconds)&&r.flight_seconds>=0?r.flight_seconds:numeric(r.flight_hours)&&r.flight_hours>=0?r.flight_hours*3600:null;
  const lat=r.route_lats,lon=r.route_lons; f.mappable=r.mappable===true&&Array.isArray(lat)&&Array.isArray(lon)&&lat.length===lon.length&&lat.length>=2&&lat.length<=2000&&lat.every(x=>numeric(x)&&Math.abs(x)<=90)&&lon.every(x=>numeric(x)&&Math.abs(x)<=360);
  f.route_lats=f.mappable?lat:[];f.route_lons=f.mappable?lon:[];
  for(const [k,def] of [['origin_lat',f.route_lats[0]],['origin_lon',f.route_lons[0]],['destination_lat',f.route_lats.at(-1)],['destination_lon',f.route_lons.at(-1)]])f[k]=numeric(r[k])?r[k]:def??null;
  return f;
 }).sort((a,b)=>a.departure_time.localeCompare(b.departure_time));
 return {flights,reportText:data.reportText,source:clean(data.source||'Volanta Reader report'),schema:1};
}
export function parseStats(text){
 const result={type:new Map(),family:new Map(),airline:new Map(),airport:new Map(),flightSeconds:null,blockSeconds:null};let section='';
 for(const line of text.split(/\r?\n/)){
  let m=line.match(/^Total (flight|block) time:\s+(\d+:\d{2}:\d{2})/);if(m)result[m[1]+'Seconds']=seconds(m[2]);
  if(/^Totals by aircraft ICAO/.test(line)){section='type';continue;}if(/^Totals by aircraft family/.test(line)){section='family';continue;}if(/^Totals by airline/.test(line)){section='airline';continue;}if(/^Airport visits\s*$/.test(line)){section='airport';continue;}if(/^(Airport-visit sanity check|Aggregation sanity checks|Flights skipped on map|Aircraft ICAO types missing)/.test(line)){section='';continue;}
  if(['type','family','airline'].includes(section)){m=line.match(/^(.+?)\s+(\d[\d,]*)\s+(\d+:\d{2}:\d{2})\s+(\d+:\d{2}:\d{2})\s+[\d,.]+\s*$/);if(m)result[section].set(m[1].trim(),{count:+m[2].replaceAll(',',''),flight:seconds(m[3]),block:seconds(m[4])});}
  if(section==='airport'){m=line.match(/^(\S+)\s+(\d[\d,]*)\s*(.*)$/);if(m&&m[1]!=='TOTAL'&&m[1]!=='Airport')result.airport.set(m[1],{count:+m[2].replaceAll(',',''),name:line.slice(22,72).trim(),country:line.slice(72).trim()});}
 }return result;
}
export function aggregate(flights){
 const out={type:new Map(),family:new Map(),airline:new Map(),airport:new Map(),block:0,flight:0,known:0,mapped:0,diverted:0,visits:0};
 for(const f of flights){const b=f.block_hours*3600;out.block+=b;if(f.flight_seconds!=null){out.flight+=f.flight_seconds;out.known++;}if(f.mappable)out.mapped++;if(f.has_diverted)out.diverted++;
  for(const [key,value] of [['type',f.aircraft_icao],['family',f.aircraft_family],['airline',f.airline]]){const name=value||'UNKNOWN';const row=out[key].get(name)||{count:0,block:0,flight:0,known:0};row.count++;row.block+=b;if(f.flight_seconds!=null){row.flight+=f.flight_seconds;row.known++;}out[key].set(name,row);}
  for(const code of [f.visit_departure_icao,f.visit_arrival_icao])if(code){out.visits++;out.airport.set(code,(out.airport.get(code)||0)+1);}
 }return out;
}
export function groupFlight(row,original,full){return row.known===row.count?row.flight:original&&full&&original.count===row.count&&Math.abs(original.block-row.block)<2?original.flight:null;}
export function selectFlights(flights,filters){const q=filters.search.trim().toUpperCase();return flights.filter(f=>(!filters.from||f.departure_date>=filters.from)&&(!filters.to||f.departure_date<=filters.to)&&(!filters.type||f.aircraft_icao===filters.type)&&(!filters.family||f.aircraft_family===filters.family)&&(!filters.airline||f.airline===filters.airline)&&(!q||[f.callsign,f.visit_departure_icao,f.visit_arrival_icao,f.from_icao,f.to_icao].some(x=>x.toUpperCase().includes(q))));}
