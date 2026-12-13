import {greatCircle,updateReview} from './model.js';
import {countryCode} from './analytics.js';

// The static database contains ICAO keys, coordinates and optional country codes. Imported report
// metadata takes precedence when it has a valid coordinate pair.
export function validCoordinates(p){return !!p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;}
export function validateAirportDatabase(data){
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid airport database.');
 const out=Object.create(null);
 for(const [code,p] of Object.entries(data)){
  if(!/^[A-Z0-9-]{1,16}$/.test(code)||!validCoordinates(p))throw Error('Invalid airport coordinates for '+code);
  out[code]={lat:p.lat,lon:p.lon,...(/^[A-Z]{2}$/.test(p.country||'')?{country:p.country}:{})};
 }
 if(!Object.keys(out).length)throw Error('Airport database is empty.');
 return out;
}
export async function loadAirportDatabase(fetcher=fetch){
 const response=await fetcher(new URL('./airports.json',import.meta.url));
 if(!response.ok)throw Error('Airport database HTTP '+response.status);
 return validateAirportDatabase(await response.json());
}
export function airportLookup(staticAirports={},importedAirports={}){
 const out=Object.create(null);
 for(const [code,p] of Object.entries(staticAirports))if(validCoordinates(p))out[code]={...p,source:'static-airports.json'};
 for(const [code,p] of Object.entries(importedAirports)){
  if(!p||typeof p!=='object')continue;
  const prior=out[code]||{};
  out[code]={...prior,name:p.name||prior.name||'',country:countryCode(p.country)||countryCode(prior.country)||'',...(validCoordinates(p)?{lat:p.lat,lon:p.lon,source:'airports.json'}:{})};
 }
 return out;
}
// No changes to identity, planned destination, diversion status, flight times or
// historical valid routes. A failed lookup leaves the original record untouched.
export function recoverRoute(f,airports){
 if(f.mappable)return f;
 const a=airports[f.visit_departure_icao],b=airports[f.visit_arrival_icao];
 if(!validCoordinates(a)||!validCoordinates(b))return f;
 const route=greatCircle(a,b);if(!route)return f;
 return updateReview({...f,mappable:true,route_lats:route[0],route_lons:route[1],origin_lat:a.lat,origin_lon:a.lon,destination_lat:b.lat,destination_lon:b.lon,origin_name:a.name||f.origin_name||'',destination_name:b.name||f.destination_name||'',origin_source:a.source||'airport-lookup',destination_source:b.source||'airport-lookup'});
}
