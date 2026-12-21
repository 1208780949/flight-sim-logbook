// Detail views reuse the logbook's definition of a visit: each matching
// departure or actual arrival is one visit, including both ends of a loop.
const add=(map,key,count)=>map.set(key,(map.get(key)||0)+count);
export function detailData(rows,kind,id){
 const flights=[],types=new Map(),families=new Map(),aircraft=new Map(),airports=new Map();
 let visits=0;
 for(const f of rows){
  const dep=f.visit_departure_icao,arr=f.visit_arrival_icao;
  if(kind==='airport'){
   const n=Number(dep===id)+Number(arr===id);if(!n)continue;
   flights.push(f);visits+=n;add(types,f.aircraft_icao||'UNKNOWN',n);add(families,f.aircraft_family||'UNKNOWN',n);add(aircraft,f.aircraft_id||'UNKNOWN',n);
  }else if(kind==='aircraft'&&f.aircraft_id===id){
   flights.push(f);for(const code of [dep,arr])if(code){add(airports,code,1);visits++;}
  }
 }
 return {flights,types,families,aircraft,airports,visits};
}
