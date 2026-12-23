// Airport drill-downs retain the existing visit convention for type/family/
// aircraft entry, but airline counts are flights. Category drill-downs count
// distinct flight records, including only one flight for a same-airport loop.
const add=(map,key,count=1)=>map.set(key,(map.get(key)||0)+count);
const categoryFields={type:'aircraft_icao',family:'aircraft_family',airline:'airline'};
const group=(f,field)=>f[field]||'UNKNOWN';
export function detailData(rows,kind,id,endpoints=new Map()){
 const flights=[],types=new Map(),families=new Map(),aircraft=new Map(),airports=new Map(),airlines=new Map(),countries=new Map();
 let visits=0;
 for(const f of rows){
  const dep=f.visit_departure_icao,arr=f.visit_arrival_icao;
  if(kind==='country'){
   const [from,to]=endpoints.get(f)||['UNKNOWN','UNKNOWN'];
   const n=Number(from===id)+Number(to===id);if(!n)continue;
   flights.push(f);visits+=n;add(types,group(f,'aircraft_icao'),n);add(families,group(f,'aircraft_family'),n);add(aircraft,group(f,'aircraft_id'),n);add(airlines,group(f,'airline'),n);
   if(from===id)add(airports,dep||'Unknown airport');
   if(to===id)add(airports,arr||'Unknown airport');
   if(from!==id)add(countries,from);if(to!==id)add(countries,to);
  }else if(kind==='airport'){
   const n=Number(dep===id)+Number(arr===id);if(!n)continue;
   flights.push(f);visits+=n;add(types,group(f,'aircraft_icao'),n);add(families,group(f,'aircraft_family'),n);add(aircraft,group(f,'aircraft_id'),n);add(airlines,group(f,'airline'));
  }else if(kind==='aircraft'?f.aircraft_id===id:categoryFields[kind]&&group(f,categoryFields[kind])===id){
   flights.push(f);
   add(types,group(f,'aircraft_icao'));add(families,group(f,'aircraft_family'));add(aircraft,group(f,'aircraft_id'));add(airlines,group(f,'airline'));
   const endpoints=[dep,arr].filter(Boolean);visits+=endpoints.length;
   for(const code of kind==='aircraft'?endpoints:new Set(endpoints))add(airports,code);
  }
 }
 return {flights,types,families,aircraft,airports,airlines,countries,visits};
}
