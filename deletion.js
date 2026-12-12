// Deleted flights retain only their immutable ID. No flight content is retained in the active logbook.
export const isDeleted=f=>f?.deleted===true;
export const liveRecords=records=>Object.values(records||{}).filter(f=>!isDeleted(f));
export const deletedIds=records=>Object.entries(records||{}).filter(([,f])=>isDeleted(f)).map(([id])=>id);
export const tombstone=id=>({id,deleted:true});
export function deleteFlightRecord(records,id,expected,normalize){
 const old=records[id];
 if(!old||isDeleted(old)||JSON.stringify(normalize(old))!==JSON.stringify(expected))throw Error('This flight changed or was deleted on another device. Refresh cloud and try again.');
 return {...records,[id]:tombstone(id)};
}
export function mergeImportRecords(records,group,merge){
 const out={...records};
 for(const [id,f] of Object.entries(group)){
  if(isDeleted(out[id]))continue;
  // Backup markers are preserved when absent, but never delete an existing live record on import.
  if(isDeleted(f)){if(!out[id])out[id]=tombstone(id);continue;}
  out[id]=merge(out[id],f);
 }
 return out;
}
export const bucketCatalog=(meta,keys)=>[...new Set([...(meta.flightBuckets||[]),...keys])].filter(k=>/^y\d{4}_[0-9a-f]$/.test(k)).sort();
export function removeUnusedProfile(registry,id,expected,flights,link){
 const p=registry[id];if(!p||JSON.stringify(p)!==JSON.stringify(expected))throw Error('Aircraft profile changed or was deleted on another device. Refresh cloud and try again.');
 if(flights.some(f=>link(f,registry).aircraft_id===id))throw Error('Cannot delete an aircraft with linked flights. Delete or reassign those flights first.');
 const next={...registry};delete next[id];return next;
}

// Temporary bulk landing count confirmation; preserve original count and review evidence.
export function confirmLandingCounts(records,ids,normalize){
 const out={...records};let count=0;
 for(const id of ids){const f=out[id];if(!f||isDeleted(f))continue;const old=normalize(f);if(!old.landings_assumed)continue;out[id]=normalize({...old,landings_assumed:false,manual_fields:[...new Set([...old.manual_fields,'landings'])]});count++;}
 return {records:out,count};
}
