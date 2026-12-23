import {countryCode} from './analytics.js';

// Spherical distance to country-tagged reference airports. Track endpoints
// normally lie on or near an airport; this is not a political-boundary lookup.
const rad=Math.PI/180, chord=km=>2*Math.sin(km/(2*6371));
const vector=(lat,lon)=>[Math.cos(lat*rad)*Math.cos(lon*rad),Math.cos(lat*rad)*Math.sin(lon*rad),Math.sin(lat*rad)];
const valid=(lat,lon)=>Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=360;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const km=d=>12742*Math.asin(Math.min(1,d/2));
export function createCountryResolver(airports={}){
 const refs=Object.values(airports).filter(p=>countryCode(p?.country)&&valid(p.lat,p.lon)).map(p=>({code:countryCode(p.country),v:vector(p.lat,p.lon)}));
 const cache=new Map();
 function byCoordinates(lat,lon){
  if(!valid(lat,lon))return '';
  const key=lat+','+lon;if(cache.has(key))return cache.get(key);
  const v=vector(lat,lon),limit=chord(50);let best=Infinity,second=Infinity,code='';
  for(const p of refs){
   const d=distance(v,p.v);
   if(p.code===code){if(d<best)best=d;continue;}
   if(d<best){second=best;best=d;code=p.code;}else if(d<second)second=d;
  }
  // Require an airport within 50 km, and avoid ambiguous border matches.
  // A virtually exact airport match can be accepted unless another country
  // has an equally close reference (e.g. duplicate/mislabeled coordinates).
  const result=best<=limit&&(second===Infinity||km(second)-km(best)>= (km(best)<=2?1:10))?code:'';
  cache.set(key,result);return result;
 }
 function endpoint(f,arrival=false){
  const airport=arrival?f.visit_arrival_icao:f.visit_departure_icao,known=countryCode(airports[airport]?.country),prefix=arrival?'destination':'origin';
  // Explicit country-tagged airport records take precedence unless the
  // endpoint explicitly comes from a track. Track-derived and unclassified
  // endpoints use the recorded position first, then any known country.
  const trackSource=/track/i.test(f[prefix+'_source']||'');
  if(known&&!trackSource)return known;
  const lat=f[prefix+'_lat'],lon=f[prefix+'_lon'];
  const trackLat=arrival?f.route_lats?.at(-1):f.route_lats?.[0],trackLon=arrival?f.route_lons?.at(-1):f.route_lons?.[0];
  const point=valid(lat,lon)?[lat,lon]:valid(trackLat,trackLon)?[trackLat,trackLon]:[airports[airport]?.lat,airports[airport]?.lon];
  return byCoordinates(...point)||known||'UNKNOWN';
 }
 return {endpoint,byCoordinates};
}
export function flightCountryVisits(rows,resolver){
 const countries=new Map(),airportCountries=new Map(),endpoints=new Map();
 const add=(map,key)=>map.set(key,(map.get(key)||0)+1);
 for(const f of rows){
  const dep=resolver.endpoint(f),arr=resolver.endpoint(f,true);endpoints.set(f,[dep,arr]);
  for(const [airport,country] of [[f.visit_departure_icao,dep],[f.visit_arrival_icao,arr]]){
   add(countries,country);
   if(airport){let groups=airportCountries.get(airport);if(!groups){groups=new Map();airportCountries.set(airport,groups);}add(groups,country);}
  }
 }
 return {countries,airportCountries,endpoints};
}
