// Within a calendar date, use recorded departure times until a flight is explicitly
// positioned. An opaque fractional key permits insertion without rewriting neighbours.
const hex=s=>Array.from(new TextEncoder().encode(String(s??'')),b=>b.toString(16).padStart(2,'0')).join('');
const cmp=(a,b)=>a<b?-1:a>b?1:0;
export const validDayOrder=s=>typeof s==='string'&&s.length<=10000&&/^[0-9a-f]*[1-9a-e]$/.test(s);
export function chronologicalKey(f){
 const suffix=hex(f.id)+'8';
 return validDayOrder(f.day_order)?f.day_order+'8'+suffix:hex(f.departure_time||f.departure_date)+'00'+suffix;
}
export function orderFlights(rows){
 return rows.map(f=>({f,key:chronologicalKey(f)})).sort((a,b)=>cmp(b.f.departure_date,a.f.departure_date)||cmp(b.key,a.key)).map(x=>x.f);
}
// Return a finite prefix strictly inside the interval, with room for an ID suffix.
// The sentinel ensures actual keys never end in zero, so an interval always exists.
export function betweenKeys(lower,upper){
 if(lower!=null&&upper!=null&&lower>=upper)throw Error('Invalid flight order interval. Refresh and try again.');
 let out='',bounded=upper!=null;
 for(let i=0;i<10000;i++){
  const lo=lower!=null&&i<lower.length?parseInt(lower[i],16):0;
  const hi=bounded&&i<upper.length?parseInt(upper[i],16):15;
  if(hi-lo>1)return out+Math.floor((lo+hi)/2).toString(16);
  out+=lo.toString(16);
  if(hi>lo)bounded=false;
 }
 throw Error('Same-day order key is too long. No changes saved.');
}
export function daySequence(rows,date,editingId=''){
 const day=orderFlights(rows.filter(f=>f.departure_date===date)).reverse();
 const index=day.findIndex(f=>f.id===editingId);
 const peers=day.filter(f=>f.id!==editingId);
 return {position:index<0?peers.length+1:index+1,max:peers.length+1,peers};
}
export function placeInDay(rows,f,position,old=null){
 const day=daySequence(rows,f.departure_date,f.id);
 if(!Number.isSafeInteger(position)||position<1||position>day.max)throw Error(`Flight in the same day must be a whole number from 1 to ${day.max}.`);
 if(old&&old.departure_date===f.departure_date&&day.position===position)return {...f};
 const lower=day.peers[position-2],upper=day.peers[position-1];
 const key=betweenKeys(lower?chronologicalKey(lower):null,upper?chronologicalKey(upper):null);
 return {...f,day_order:key};
}
