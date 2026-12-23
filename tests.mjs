import assert from 'node:assert/strict';import fs from 'node:fs';
import {parseReport,normalizeFlight,mergeFlight,aggregate,filterFlights,airborne,bucket,ordered,duration,remap,encodePayload,mergeMeta,pendingIssues,acknowledgeIssues} from './model.js';
const source=process.argv[2];if(!source)throw Error('Usage: node tests.mjs PATH_TO_REPORT.html [PATH_TO_OLD_REPORT.html]');
const d=parseReport(fs.readFileSync(source,'utf8')),a=aggregate(d.flights);assert.equal(d.flights.length,1260);assert.equal(a.mapped,1260);assert.equal(a.diverted,1);assert.equal(a.visits,2518);assert.equal(a.airport.size,502);assert.equal(duration(a.block),'2848:57:42');assert.equal(duration(airborne(d.flights,d.meta.baseline.total)),'2506:52:41');assert.equal(d.flights.filter(f=>f.review_required).length,209);assert.equal(d.flights.filter(f=>f.aircraft_registration).length,1241);assert.equal(d.flights.filter(f=>pendingIssues(f).some(i=>i.id==='multiple_rates')).length,110);assert.equal(d.flights.filter(f=>f.landing_rate==null).length,138);assert.equal(d.flights.reduce((s,f)=>s+f.landings,0),1260);assert.equal(new Set(d.flights.map(f=>f.id)).size,1260);assert.equal(d.meta.airport.KCLT.country,'US');assert.equal(d.meta.airport.KCLT.name,'Charlotte Douglas International Airport');
for(const [kind,key] of Object.entries({type:'aircraft_icao',family:'aircraft_family',airline:'airline'})){let total=0;for(const [label,v] of Object.entries(d.meta.baseline[kind])){const rows=d.flights.filter(f=>f[key]===label);assert.equal(rows.length,v.count);assert.ok(Math.abs(rows.reduce((s,f)=>s+f.block_hours*3600,0)-v.block)<1);assert.equal(airborne(rows,v),v.flight);total+=v.flight;}assert.ok(Math.abs(total-9024761)<=2);}
const many=d.flights.find(f=>f.rate_candidates.length>1);assert.equal(many.rate_candidates.length>1,true);const edited=acknowledgeIssues(normalizeFlight({...many,notes:'test',landings:2,landings_assumed:false,landing_rate:many.rate_candidates[0],aircraft_registration:'N123AB',manual_fields:['notes','landings','landing_rate','aircraft_registration']}),pendingIssues(many).filter(i=>i.id==='multiple_rates'));assert.deepEqual(mergeFlight(edited,many),edited);assert.equal(filterFlights(d.flights,{review:'review'}).length,209);assert.equal(filterFlights(d.flights,{review:'multiple_rates'}).length,110);assert.equal(filterFlights(d.flights,{review:'missing_registration'}).length,19);assert.equal(filterFlights(d.flights,{review:'missing'}).length,138);
const counts={};for(const f of d.flights)for(const i of pendingIssues(f))counts[i.id]=(counts[i.id]||0)+1;
assert.deepEqual(counts,{missing_registration:19,multiple_rates:110,origin_fallback:10,destination_fallback:9,registration_models:28,diversion:1,registration_format:45,missing_callsign:1,missing_departure:1,missing_arrival:1,zero_block:1});
const raw=JSON.parse(fs.readFileSync(source,'utf8').match(/const routes\s*=\s*(\[[^\n]*\]);/)[1]);for(let i=0;i<raw.length;i++)assert.equal(d.flights[i].aircraft_registration,raw[i].registration??'');
const missingReg=d.flights.find(f=>!f.aircraft_registration);const corrected=normalizeFlight({...missingReg,aircraft_registration:'N123AB'});assert.ok(!pendingIssues(corrected).some(i=>i.id==='missing_registration'));const ack=acknowledgeIssues({...missingReg},pendingIssues(missingReg).filter(i=>i.id==='missing_registration'));assert.ok(!pendingIssues(ack).some(i=>i.id==='missing_registration'));assert.ok(!pendingIssues(ack).some(i=>i.id==='provisional_count'));assert.deepEqual(mergeFlight(ack,missingReg),ack);
const changed=normalizeFlight({...many,rate_candidates:[...many.rate_candidates,-999]});assert.ok(pendingIssues(mergeFlight(edited,changed)).some(i=>i.id==='multiple_rates'));
const legacy={...many,review_required:false,manual_fields:['review_required','landing_rate']};delete legacy.review_ack;assert.ok(!pendingIssues(normalizeFlight(legacy)).some(i=>i.id==='multiple_rates'));assert.ok(!pendingIssues(normalizeFlight(legacy)).some(i=>i.id==='provisional_count'));
assert.ok(pendingIssues(normalizeFlight({...many,aircraft_registration:'N/A'})).some(i=>i.id==='missing_registration'));
assert.ok(!pendingIssues(normalizeFlight({...many,landings:0})).some(i=>i.id==='rate_count_conflict'));
assert.equal(ordered(d.flights)[0].departure_date,'2026-07-26');assert.equal(airborne(d.flights.slice(1),d.meta.baseline.total),null);assert.equal(airborne(d.flights.map(f=>({...f,notes:'x'})),d.meta.baseline.total),9024761);
const route=remap({...many,visit_departure_icao:'EGLL',visit_arrival_icao:'EGLL'},d.meta.airport);assert.equal(route.mappable,true);assert.equal(route.route_lats.length,40);assert.equal(aggregate([route]).airport.get('EGLL'),2);const diversion=d.flights.find(f=>f.has_diverted);assert.equal(diversion.visit_arrival_icao,'KRNO');assert.equal(aggregate([diversion]).airport.get('KRNO'),1);
const groups=new Map();for(const f of d.flights){assert.deepEqual(mergeFlight(f,f),f);assert.deepEqual(normalizeFlight(f),f);const key=bucket(f.id);if(!groups.has(key))groups.set(key,{});groups.get(key)[f.id]=f;}assert.equal(groups.size,64);let max=0;for(const v of groups.values())max=Math.max(max,Buffer.byteLength(encodePayload(v)));assert.ok(max<850000);assert.throws(()=>encodePayload({notes:'x'.repeat(850001)}));assert.deepEqual(mergeMeta(d.meta,d.meta),d.meta);
if(process.argv[3]){const old=parseReport(fs.readFileSync(process.argv[3],'utf8')),by=new Map(old.flights.map(f=>[f.id,f]));assert.equal(by.size,1260);for(const f of d.flights){assert.ok(by.has(f.id));assert.deepEqual(mergeFlight(by.get(f.id),f),f);const oldAgain=mergeFlight(f,by.get(f.id));assert.equal(oldAgain.landing_rate,f.landing_rate);assert.equal(oldAgain.mappable,f.mappable);assert.equal(oldAgain.aircraft_family,f.aircraft_family);assert.equal(oldAgain.aircraft_registration,f.aircraft_registration);}}
console.log(`PASS: 1,260 flights; 1,241 registrations; 110 multi-rate reviews; 138 missing rates; all review categories verified; 64 buckets; largest ${max} bytes; all aggregates, identity matching and edit preservation verified.`);

// Aircraft registry and referential integrity tests.
const {ensureProfiles,profileIndex,linkFlight,projectFlight,profileTotals,completeProfile,createProfile,mergeProfiles,profileKey}=await import('./aircraft.js');
const profiles=ensureProfiles({},d.flights),index=profileIndex(profiles),linked=d.flights.map(f=>linkFlight(f,profiles,index)),projected=linked.map(f=>projectFlight(f,profiles,index));
assert.equal(Object.keys(profiles).length,185);assert.equal(Object.values(profiles).filter(p=>!completeProfile(p)).length,14);
assert.equal(new Set(Object.values(profiles).map(p=>p.registration).filter(Boolean)).size,154);
assert.equal(projected.filter(f=>!f.aircraft_registration).length,19);assert.equal(projected.filter(f=>f.aircraft_id&&profiles[f.aircraft_id]).length,1260);
for(let i=0;i<linked.length;i++){assert.equal(projected[i].aircraft_icao,d.flights[i].aircraft_icao);assert.equal(projected[i].aircraft_family,d.flights[i].aircraft_family);assert.equal(projected[i].airline,d.flights[i].airline);assert.deepEqual(pendingIssues(projected[i]),pendingIssues(d.flights[i]));assert.equal(JSON.stringify(linkFlight(mergeFlight(linked[i],d.flights[i]),profiles,index)),JSON.stringify(linked[i]));}
const totals=profileTotals(profiles,projected);assert.equal(duration(Object.values(totals).reduce((s,t)=>s+t.block,0)),'2848:57:42');assert.equal(Object.values(totals).reduce((s,t)=>s+t.landings,0),1260);assert.equal(Object.values(totals).reduce((s,t)=>s+t.rates,0),1122);assert.equal(Object.values(totals).reduce((s,t)=>s+t.flights,0),1260);
const target=projected.find(f=>f.aircraft_registration==='OK-TVS'),original=profiles[target.aircraft_id];const changedProfile=createProfile({...original,model:'Airbus A320neo',registration:'OK-NEW'},profiles,original),editedProfiles={...profiles,[original.id]:changedProfile};assert.equal(projectFlight(target,editedProfiles).aircraft_registration,'OK-NEW');assert.equal(projectFlight(target,editedProfiles).aircraft_model,'Airbus A320neo');assert.equal(linkFlight(d.flights.find(f=>f.id===target.id),editedProfiles).aircraft_id,original.id);assert.equal(ensureProfiles(editedProfiles,d.flights)[original.id].registration,'OK-NEW');assert.throws(()=>createProfile(original,profiles));assert.throws(()=>createProfile({...original,registration:''},profiles));
const unused=createProfile({model:'Test aircraft',icao:'C172',registration:'NTEST',airline:'GA'},profiles),extended={...profiles,[unused.id]:unused};assert.equal(profileTotals(extended,projected)[unused.id].average,null);assert.equal(profileTotals(extended,projected)[unused.id].landings,0);assert.throws(()=>linkFlight({...target,aircraft_id:'',aircraft_registration:'UNMATCHED'},profiles));
const reassigned=normalizeFlight({...target,aircraft_id:unused.id,aircraft_icao:unused.icao,aircraft_registration:unused.registration,aircraft_family:unused.family,airline:unused.airline,manual_fields:['aircraft_id','aircraft_icao','aircraft_registration','aircraft_family','airline']});const reimport=linkFlight(mergeFlight(reassigned,d.flights.find(f=>f.id===target.id)),extended);assert.equal(reimport.aircraft_id,unused.id);
const testRate=profileTotals(profiles,[{...target,landings:4,landing_rate:-100},{...target,landings:1,landing_rate:-300},{...target,landings:1,landing_rate:null},{...target,landings:0,landing_rate:0}])[target.aircraft_id];assert.equal(testRate.average,-200);assert.equal(testRate.rates,2);assert.equal(testRate.landings,6);
const legacyRows=d.flights.map(f=>normalizeFlight({...f,aircraft_registration:'',aircraft_id:''})),legacyProfiles=ensureProfiles({},legacyRows),legacyLinked=legacyRows.map(f=>linkFlight(f,legacyProfiles));const enriched=legacyLinked.map((f,i)=>mergeFlight(f,d.flights[i])),enrichedProfiles=ensureProfiles(legacyProfiles,enriched);for(const f of enriched){const link=linkFlight(f,enrichedProfiles);assert.equal(enrichedProfiles[link.aircraft_id].registration,f.aircraft_registration);}
assert.deepEqual(mergeProfiles(profiles,profiles),profiles);assert.equal(filterFlights(projected,{profileFilter:target.aircraft_id}).length,totals[target.aircraft_id].flights);assert.ok(Buffer.byteLength(encodePayload({...d.meta,profiles}))<850000);
console.log(`PASS: ${Object.keys(profiles).length} aircraft profiles, 14 provisional; 1,260 linked flights; profile totals, single-rate averaging, duplicate protection, reimport idempotence, profile edits, manual reassignment and legacy enrichment verified. Registry + metadata: ${Buffer.byteLength(encodePayload({...d.meta,profiles}))} bytes.`);

// v1.4: missing explicit landing count is informational, not a review issue.
const clean=d.flights.find(f=>f.landings_assumed&&f.rate_candidates.length===1&&!pendingIssues(f).length);assert.ok(clean);assert.equal(clean.landings,1);assert.equal(clean.review_required,false);assert.equal(normalizeFlight({...clean,review_required:true}).review_required,false);assert.equal(filterFlights(d.flights,{review:'clear'}).length,1051);assert.ok(d.flights.every(f=>!pendingIssues(f).some(i=>i.id==='provisional_count')));
const multi=normalizeFlight({...clean,rate_candidates:[-100,-200],landing_rate:-200});assert.deepEqual(pendingIssues(multi).map(i=>i.id),['multiple_rates']);assert.equal(acknowledgeIssues(multi,pendingIssues(multi)).review_required,false);assert.equal(normalizeFlight({...clean,landings:3,landings_assumed:false}).landings,3);
const prevAck=normalizeFlight({...clean,review_ack:{provisional_count:'1'}});assert.equal(prevAck.review_ack.provisional_count,'1');assert.equal(prevAck.review_required,false);
console.log('PASS: provisional counts no longer require review; 1,051 clean entries, 209 with remaining issues, including 110 multiple-rate entries; legacy acknowledgements and manual counts preserved.');

const {selectProfiles,profileColumns}=await import('./aircraft.js');
for(const k of profileColumns)for(const direction of [1,-1]){const list=selectProfiles(profiles,totals,{},k,direction);assert.equal(list.length,185);const numeric=['block','landings','average'].includes(k);const values=list.map(p=>numeric?totals[p.id][k]:p[k]);for(let i=1;i<values.length;i++){const x=values[i-1],y=values[i];if(y==null)continue;assert.notEqual(x,null);assert.ok(direction*(numeric?x-y:x.localeCompare(y,undefined,{numeric:true,sensitivity:'base'}))<=0);}}
for(const k of ['model','icao','registration','airline','family']){const value=Object.values(profiles).find(p=>p[k])[k];const list=selectProfiles(profiles,totals,{[k]:value});assert.equal(list.length,Object.values(profiles).filter(p=>p[k]===value).length);assert.ok(list.every(p=>p[k]===value));}
assert.equal(selectProfiles(profiles,totals,{status:'incomplete'}).length,14);assert.equal(selectProfiles(profiles,totals,{status:'complete'}).length,171);assert.equal(selectProfiles(extended,profileTotals(extended,projected),{activity:'unused'})[0].id,unused.id);assert.ok(selectProfiles(profiles,totals,{rate:'missing'}).every(p=>totals[p.id].average===null));assert.ok(selectProfiles(profiles,totals,{search:'ok-tvs',icao:'A20N'}).every(p=>p.registration==='OK-TVS'&&p.icao==='A20N'));
for(const v of [null,0,50,-100]){const f=normalizeFlight({...clean,landing_rate:v,rate_candidates:v==null?[]:[v],landings:0,source_issues:{invalid_rate:'x',invalid_count:'x'}});assert.equal(f.review_required,false);}
console.log('PASS: all seven sort columns both directions; combined registry filters; missing averages last; only multiple rates trigger landing review.');

// v1.5 minute display, compact entry formatting, deletion and bulk count confirmation.
const {formatBlock,parseBlock,editedBlockHours}=await import('./block-time.js');
const {isDeleted,liveRecords,deletedIds,tombstone,deleteFlightRecord,mergeImportRecords,bucketCatalog,removeUnusedProfile,confirmLandingCounts}=await import('./deletion.js');
for(const [input,expected] of [['45','0:45'],['5','0:05'],['130','1:30'],['1234','12:34'],['2:5','2:05'],['2:15','2:15'],['1:59:40','2:00'],['2h 15m','2:15'],['0','0:00'],['1000:00','1000:00']])assert.equal(formatBlock(parseBlock(input)),expected);
for(const input of ['','1:60','160','abc','-1','2.5','1000:01','1:99:00'])assert.equal(parseBlock(input),null);
assert.equal(formatBlock(null),'—');assert.equal(formatBlock(a.block),'2848:58');assert.equal(formatBlock(59*60+30),'1:00');assert.equal(editedBlockHours('2:15',2.251),2.251);assert.equal(editedBlockHours('216',2.251),136/60);assert.equal(editedBlockHours('45'),.75);
const sample=normalizeFlight(clean),initial={[sample.id]:sample};
const removed=deleteFlightRecord(initial,sample.id,sample,normalizeFlight);assert.deepEqual(removed[sample.id],tombstone(sample.id));assert.equal(liveRecords(removed).length,0);assert.deepEqual(deletedIds(removed),[sample.id]);assert.equal(isDeleted(removed[sample.id]),true);assert.deepEqual(mergeImportRecords(removed,initial,mergeFlight),removed);assert.deepEqual(mergeImportRecords(initial,removed,mergeFlight),initial);assert.deepEqual(mergeImportRecords({},removed,mergeFlight),removed);assert.throws(()=>deleteFlightRecord(initial,sample.id,{...sample,notes:'stale'},normalizeFlight));assert.throws(()=>deleteFlightRecord(removed,sample.id,sample,normalizeFlight));
assert.throws(()=>removeUnusedProfile(profiles,original.id,original,linked,linkFlight));const reduced=removeUnusedProfile(extended,unused.id,unused,linked,linkFlight);assert.deepEqual(reduced,profiles);assert.throws(()=>removeUnusedProfile(extended,unused.id,{...unused,model:'stale'},linked,linkFlight));assert.deepEqual(bucketCatalog({flightBuckets:['y2024_0','invalid']},['y2023_2','y2024_0']),['y2023_2','y2024_0']);
let confirmed=0;const allConfirmed=[];for(const rec of groups.values()){const c=confirmLandingCounts(rec,new Set(Object.keys(rec)),normalizeFlight);confirmed+=c.count;allConfirmed.push(...liveRecords(c.records));assert.equal(confirmLandingCounts(c.records,new Set(Object.keys(rec)),normalizeFlight).count,0);for(const [id,f] of Object.entries(c.records)){assert.equal(f.landings,rec[id].landings);assert.equal(f.landing_rate,rec[id].landing_rate);assert.deepEqual(f.review_ack,rec[id].review_ack);assert.deepEqual(pendingIssues(f),pendingIssues(rec[id]));assert.equal(mergeFlight(f,rec[id]).landings_assumed,false);assert.ok(f.manual_fields.includes('landings'));}}
assert.equal(confirmed,1260);assert.equal(allConfirmed.reduce((s,f)=>s+f.landings,0),1260);assert.equal(allConfirmed.filter(f=>f.landings_assumed).length,0);assert.ok(Math.abs(aggregate(allConfirmed).block-a.block)<1e-6);assert.equal(confirmLandingCounts(removed,new Set([sample.id]),normalizeFlight).count,0);
console.log('PASS: minute formatting and input validation; raw imported precision retained; deleted-flight suppression and backup marker merge; aircraft reference protection; 1,260 counts confirmed with no changes to numerical counts, rates, or review issues.');

// v1.6: searchable assignment and atomic bulk transfer planning.
const {searchAircraft,planAircraftTransfer,reassignAircraftRecords}=await import('./aircraft.js');
assert.equal(searchAircraft(profiles,'').length,171);
assert.ok(searchAircraft(profiles,'ok tvs a20n').some(p=>p.id===original.id));
assert.ok(searchAircraft(profiles,'OKTVS TVS').some(p=>p.id===original.id));
assert.equal(searchAircraft(profiles,'nonsense nonexistent').length,0);
const provisional=Object.values(profiles).find(p=>!p.registration);assert.ok(searchAircraft(profiles,'',{includeId:provisional.id}).some(p=>p.id===provisional.id));assert.ok(!searchAircraft(profiles,'',{excludeId:original.id}).some(p=>p.id===original.id));
const sourceIds=projected.filter(f=>f.aircraft_id===original.id).map(f=>f.id);
const transferBuckets=new Map();for(const f of linked){const k=bucket(f.id),r=transferBuckets.get(k)||{};r[f.id]=f;transferBuckets.set(k,r);}
// Legacy implicit links, tombstones and manually edited unrelated fields are handled.
const first=sourceIds[0],key=bucket(first);transferBuckets.get(key)[first]=normalizeFlight({...transferBuckets.get(key)[first],aircraft_id:'',notes:'retained',landings:3,landings_assumed:false,review_ack:{multiple_rates:'old evidence'},manual_fields:['notes','landings']});
const deleted='2023_test_deleted';transferBuckets.get(key)[deleted]=tombstone(deleted);
const transfer=planAircraftTransfer(transferBuckets,extended,original.id,unused.id,sourceIds);assert.equal(transfer.count,sourceIds.length);assert.ok(transfer.changes.size>0);assert.throws(()=>planAircraftTransfer(transferBuckets,extended,original.id,unused.id,sourceIds.slice(1)),/Linked flights changed/);assert.throws(()=>reassignAircraftRecords({},extended,original.id,original.id));assert.throws(()=>reassignAircraftRecords({},extended,original.id,provisional.id));
const movedBuckets=new Map([...transferBuckets,...transfer.changes]);const movedRaw=[...movedBuckets.values()].flatMap(liveRecords),moved=movedRaw.map(f=>projectFlight(f,extended));assert.equal(moved.length,1260);assert.equal(moved.filter(f=>f.aircraft_id===original.id).length,0);assert.equal(moved.filter(f=>f.aircraft_id===unused.id).length,sourceIds.length);assert.deepEqual(movedBuckets.get(key)[deleted],tombstone(deleted));
const originalById=new Map([...transferBuckets.values()].flatMap(liveRecords).map(f=>[f.id,f]));for(const f of movedRaw){const before=originalById.get(f.id);if(sourceIds.includes(f.id)){for(const k of ['departure_date','departure_time','callsign','visit_departure_icao','visit_arrival_icao','block_hours','landings','landings_assumed','landing_rate','notes','review_ack','rate_candidates','route_lats','route_lons'])assert.deepEqual(f[k],before[k]);assert.equal(linkFlight(mergeFlight(f,d.flights.find(x=>x.id===f.id)),extended).aircraft_id,unused.id);assert.ok(f.manual_fields.includes('aircraft_id'));}else assert.deepEqual(f,before);}
assert.equal(profileTotals(extended,moved)[original.id].flights,0);assert.equal(removeUnusedProfile(extended,original.id,original,movedRaw,linkFlight)[original.id],undefined);assert.equal(planAircraftTransfer(movedBuckets,extended,original.id,unused.id,[]).changes.size,0);assert.equal(aggregate(moved).visits,a.visits);assert.ok(Math.abs(aggregate(moved).block-a.block)<1e-6);
console.log(`PASS: searchable profile picker, provisional selection, ${sourceIds.length} flights reassigned across ${transfer.changes.size} buckets, legacy links, stale membership rejection, deletion marker preservation, unchanged flight details, reimport protection, registry totals and unused-source deletion.`);

// v1.7: the entire date, not the filtered page, determines the next position.
const {daySequence,placeInDay,chronologicalKey,betweenKeys}=await import('./flight-order.js');
const oldOrder=[...d.flights].sort((a,b)=>b.departure_date.localeCompare(a.departure_date)||b.departure_time.localeCompare(a.departure_time)||b.id.localeCompare(a.id));
assert.deepEqual(ordered(d.flights).map(f=>f.id),oldOrder.map(f=>f.id));
const testDate='2023-09-02',day=daySequence(d.flights,testDate),firstDay=day.peers;
assert.equal(day.position,5);assert.equal(day.max,5);assert.equal(daySequence(d.flights,'2030-01-01').position,1);
const manualBase=normalizeFlight({...firstDay[0],id:'2023_manual_test',manual:true,departure_time:testDate,manual_fields:[],callsign:'TEST'});
for(let pos=1;pos<=day.max;pos++){
 const f=normalizeFlight(placeInDay(d.flights,manualBase,pos));const withNew=[...d.flights,f];
 assert.equal(daySequence(withNew,testDate,f.id).position,pos);
 assert.deepEqual(daySequence(withNew,testDate,f.id).peers.map(x=>x.id),firstDay.map(x=>x.id));
 assert.equal(f.departure_time,testDate);assert.deepEqual(normalizeFlight(JSON.parse(JSON.stringify(f))),f);
 assert.deepEqual(placeInDay(withNew,f,pos,f),f);
 assert.equal(ordered(withNew).filter(x=>x.departure_date===testDate).reverse()[pos-1].id,f.id);
}
const movedOriginal=firstDay[0],reordered=normalizeFlight({...placeInDay(d.flights,movedOriginal,firstDay.length,movedOriginal),manual_fields:[...movedOriginal.manual_fields,'day_order']});
assert.equal(reordered.departure_time,movedOriginal.departure_time);assert.equal(reordered.id,movedOriginal.id);
const updatedRows=d.flights.map(f=>f.id===reordered.id?reordered:f);
assert.equal(daySequence(updatedRows,testDate,reordered.id).position,firstDay.length);
assert.deepEqual(mergeFlight(reordered,movedOriginal),reordered);
assert.equal(JSON.stringify(mergeFlight(reordered,movedOriginal)),JSON.stringify(reordered));
assert.equal(mergeFlight(movedOriginal,reordered).day_order,reordered.day_order);
assert.equal(daySequence(updatedRows.filter(f=>f.id!==firstDay[1].id),testDate,reordered.id).position,firstDay.length-1);
assert.equal(daySequence(updatedRows,'2030-01-01',reordered.id).position,1);
assert.throws(()=>placeInDay(d.flights,manualBase,0));assert.throws(()=>placeInDay(d.flights,manualBase,day.max+1));assert.throws(()=>placeInDay(d.flights,manualBase,1.5));
assert.throws(()=>normalizeFlight({...manualBase,day_order:'invalid'}));
// Repeated insertion in a narrow interval and multiple identical recorded times.
let synthetic=firstDay.map(f=>({...f,departure_time:testDate+'T12:00:00'}));
for(let n=0;n<200;n++){
 const f=placeInDay(synthetic,{...manualBase,id:'2023_insert_'+n},2);synthetic.push(f);
 assert.equal(daySequence(synthetic,testDate,f.id).position,2);
}
const concurrentA=placeInDay(firstDay,{...manualBase,id:'2023_concurrent_a'},2),concurrentB=placeInDay(firstDay,{...manualBase,id:'2023_concurrent_b'},2);
assert.notEqual(chronologicalKey(concurrentA),chronologicalKey(concurrentB));
const concurrentRows=[...firstDay,concurrentA,concurrentB];assert.equal(daySequence(concurrentRows,testDate).position,7);
const insertBetween=placeInDay(concurrentRows,{...manualBase,id:'2023_between'},3);assert.equal(daySequence([...concurrentRows,insertBetween],testDate,insertBetween.id).position,3);
const newDate='2030-01-01';const dateMoved=placeInDay(updatedRows,{...reordered,departure_date:newDate},1,reordered);assert.equal(daySequence([...updatedRows.filter(f=>f.id!==reordered.id),dateMoved],newDate,dateMoved.id).position,1);
assert.throws(()=>createProfile({model:'Test',icao:'B738',registration:'N123TEST',airline:''},profiles),/required/);
console.log('PASS: original 1,260-flight chronology unchanged; next position, arbitrary insertion/reorder, date changes, deletion, repeat import, backup persistence, equal timestamps and concurrent-key uniqueness; explicit airline required.');

// Static airport lookup: source validation, fallback, preservation and no writes.
const {validateAirportDatabase,airportLookup,recoverRoute,loadAirportDatabase}=await import('./airport-lookup.js');
const staticDb=validateAirportDatabase(JSON.parse(fs.readFileSync(new URL('./airports.json',import.meta.url),'utf8')));
assert.equal(Object.keys(staticDb).length,12542);
assert.deepEqual(staticDb.EGLL,{lat:51.470748,lon:-0.459909,country:'GB'});
assert.throws(()=>validateAirportDatabase({BAD:{lat:91,lon:0}}));
assert.throws(()=>validateAirportDatabase({BAD:{lat:0,lon:'1'}}));
assert.throws(()=>validateAirportDatabase({}));
let fetchCalls=0;const loadedDb=await loadAirportDatabase(async url=>{fetchCalls++;assert.ok(url.pathname.endsWith('/airports.json'));return {ok:true,json:async()=>({EGLL:staticDb.EGLL})};});assert.equal(fetchCalls,1);assert.deepEqual(loadedDb.EGLL,staticDb.EGLL);
await assert.rejects(loadAirportDatabase(async()=>({ok:false,status:404})),/404/);
const lookup=airportLookup(staticDb,d.meta.airport);
assert.deepEqual([lookup.EGLL.lat,lookup.EGLL.lon],[d.meta.airport.EGLL.lat,d.meta.airport.EGLL.lon]);
const override=airportLookup(staticDb,{EGLL:{name:'Heathrow',lat:NaN,lon:0},ZZZZ:{lat:1,lon:2}});
assert.equal(override.EGLL.lat,staticDb.EGLL.lat);assert.equal(override.EGLL.name,'Heathrow');assert.equal(override.ZZZZ.lon,2);
for(const f of d.flights)assert.equal(recoverRoute(f,lookup),f);
const unmapped=normalizeFlight({...d.flights[0],mappable:false,route_lats:[],route_lons:[],visit_departure_icao:'EGLL',visit_arrival_icao:'KJFK',has_diverted:true,to_icao:'KORD'});
const snapshot=JSON.stringify(unmapped),recovered=recoverRoute(unmapped,lookup);
assert.equal(JSON.stringify(unmapped),snapshot);assert.equal(recovered.mappable,true);assert.equal(recovered.to_icao,'KORD');assert.equal(recovered.visit_arrival_icao,'KJFK');assert.equal(recovered.has_diverted,true);assert.equal(recovered.id,unmapped.id);assert.equal(recovered.block_hours,unmapped.block_hours);assert.ok(!pendingIssues(recovered).some(i=>i.id==='unmapped'));
const unknown=normalizeFlight({...unmapped,visit_arrival_icao:'UNKNOWN-TEST'});assert.equal(recoverRoute(unknown,lookup),unknown);assert.ok(pendingIssues(unknown).some(i=>i.id==='unmapped'));
const newRoute=remap({...unmapped,visit_departure_icao:'EGLL',visit_arrival_icao:'KJFK'},airportLookup(staticDb,{}));assert.equal(newRoute.mappable,true);assert.equal(newRoute.origin_source,'static-airports.json');
if(process.argv[3]){const oldReport=parseReport(fs.readFileSync(process.argv[3],'utf8')),oldLookup=airportLookup(staticDb,oldReport.meta.airport);const repaired=oldReport.flights.map(f=>recoverRoute(f,oldLookup));assert.equal(aggregate(oldReport.flights).mapped,1178);assert.equal(aggregate(repaired).mapped,1260);assert.equal(aggregate(repaired).visits,aggregate(oldReport.flights).visits);assert.equal(aggregate(repaired).block,aggregate(oldReport.flights).block);assert.deepEqual(repaired.map(f=>f.id),oldReport.flights.map(f=>f.id));}
console.log('PASS: 12,542 static identifiers, coordinate validation, relative fetch, HTTP failure, imported-coordinate precedence, valid route preservation, actual diversion destination, unmapped recovery, unknown identifier handling and 82 historical route repairs (when old report supplied).');

// Vector map geometry and state-machine checks (MapLibre API test double).
const {splitRoute,mapData,filterMapRows,routeTouchesAirport,labelKind,renderFlightMap,retryFlightMap,resetFlightMap,replayWindow,replayBounds,routeThickness,routeKey,clickedFlightIds,cameraOutsideTolerance,createFlightMapController}=await import('./flight-map.js');
assert.deepEqual(splitRoute([10,20],[170,-170]),[[[170,10],[180,15]],[[-180,15],[-170,20]]]);
assert.deepEqual(splitRoute([10,20],[-170,170]),[[[-170,10],[-180,15]],[[180,15],[170,20]]]);
assert.deepEqual(splitRoute([0,1,NaN,3,4],[1,2,3,4,5]),[[[1,0],[2,1]],[[4,3],[5,4]]]);
assert.ok(splitRoute([89,90],[0,1])[0].every(p=>p[1]<=85.051129));
assert.equal(labelKind({type:'symbol',id:'place_city', 'source-layer':'place'}),'major');
assert.equal(labelKind({type:'symbol',id:'poi', 'source-layer':'poi'}),'hidden');
const chronological=[...d.flights].reverse(),mapResult=mapData(chronological);
assert.equal(mapResult.routes.features.length,new Set(chronological.map(routeKey)).size);assert.equal(mapResult.routes.features.reduce((n,f)=>n+f.properties.count,0),1260);assert.equal(mapResult.recent.features.length,1);
assert.equal(mapResult.airports.features.reduce((s,f)=>s+f.properties.visits,0),2520);
assert.equal(mapData([]).airports.features.length,0);
for(const f of mapResult.routes.features)for(const line of f.geometry.coordinates)for(let i=1;i<line.length;i++)assert.ok(Math.abs(line[i][0]-line[i-1][0])<=180);
// Camera framing uses whole flights, includes the most recent mapped leg,
// does not mutate flight data, and handles international date-line crossings.
const frameFlights=Array.from({length:20},(_,i)=>({id:i,mappable:true,route_lats:[10,11],route_lons:[i,i+1]}));
assert.deepEqual(replayWindow(frameFlights,10,5).map(f=>f.id),[9,10,11,12,13,14]);
assert.deepEqual(replayWindow(frameFlights,10,10,0.2,0.3).map(f=>f.id),[8,9,10,11,12]);
assert.deepEqual(replayWindow(frameFlights,0,5,0.5,1).map(f=>f.id),[0,1,2,3,4]);
assert.deepEqual(replayWindow(frameFlights,20,5,0,1).map(f=>f.id),[19]);
assert.deepEqual(replayWindow(frameFlights,0,5,0,0),[]);
assert.equal(replayBounds([{mappable:false}]),null);
assert.deepEqual(replayBounds([{mappable:true,route_lats:[10,20,30],route_lons:[170,179,-170]}],180),[[170,10],[190,30]]);
assert.deepEqual(replayBounds([{mappable:true,route_lats:[10,30],route_lons:[170,-170]}],-180),[[-190,10],[-170,30]]);
const singleBounds=replayBounds([{mappable:true,route_lats:[80,80],route_lons:[15,15]}]);assert.ok(singleBounds[0][0]<15&&singleBounds[1][0]>15&&singleBounds[0][1]<80&&singleBounds[1][1]>80);
assert.deepEqual(mapData([frameFlights[0],{mappable:false}]).recent.features,mapData([frameFlights[0]]).recent.features);
// Reverse directions share the same route and sum count; selection contains IDs.
const pairRows=[{...frameFlights[0],id:'out',visit_departure_icao:'EGLL',visit_arrival_icao:'EHAM'},{...frameFlights[1],id:'back',visit_departure_icao:'EHAM',visit_arrival_icao:'EGLL'},{...frameFlights[2],id:'unmapped',mappable:false,visit_departure_icao:'EGLL',visit_arrival_icao:'EHAM'}];
assert.equal(routeThickness(1),1);assert.equal(routeThickness(2),2);assert.equal(routeThickness(4),3);assert.equal(routeThickness(8),4);
assert.equal(filterMapRows(pairRows,null),pairRows);assert.deepEqual(filterMapRows(pairRows,' egll ').map(f=>f.id),['out','back','unmapped']);assert.equal(filterMapRows(pairRows,'KJFK').length,0);
const pairMap=mapData(pairRows,false);assert.equal(pairMap.routes.features.length,1);assert.equal(pairMap.routes.features[0].properties.count,3);assert.equal(pairMap.recent.features.length,0);assert.deepEqual(clickedFlightIds(pairMap.routes.features),['out','back','unmapped']);
const prev={center:{lng:179,lat:0},zoom:3},size={width:800,height:500};
assert.equal(cameraOutsideTolerance(prev,{center:{lng:-179,lat:0},zoom:3.1},size,.35,12),false);
assert.equal(cameraOutsideTolerance(prev,{center:{lng:179,lat:0},zoom:3.5},size,.35,12),true);
assert.equal(cameraOutsideTolerance(prev,{center:{lng:150,lat:0},zoom:3},size,.35,12),true);
assert.equal(cameraOutsideTolerance(prev,{center:{lng:179,lat:20},zoom:3},size,.35,12),true);
const {detailData}=await import('./detail-data.js');
const detailRows=[{id:'1',visit_departure_icao:'EGLL',visit_arrival_icao:'EGLL',aircraft_icao:'B738',aircraft_family:'737',aircraft_id:'a'},{id:'2',visit_departure_icao:'EGLL',visit_arrival_icao:'EHAM',aircraft_icao:'A320',aircraft_family:'A320',aircraft_id:'b'},{id:'3',visit_departure_icao:'EHAM',visit_arrival_icao:'KJFK',aircraft_icao:'B738',aircraft_family:'737',aircraft_id:'a'}];
const airportDetail=detailData(detailRows,'airport','EGLL');assert.equal(airportDetail.flights.length,2);assert.equal(airportDetail.visits,3);assert.equal(airportDetail.types.get('B738'),2);assert.equal(airportDetail.families.get('A320'),1);assert.equal(airportDetail.aircraft.get('a'),2);
const aircraftDetail=detailData(detailRows,'aircraft','a');assert.equal(aircraftDetail.flights.length,2);assert.equal(aircraftDetail.visits,4);assert.equal(aircraftDetail.airports.get('EGLL'),2);assert.equal(aircraftDetail.airports.get('KJFK'),1);
assert.equal(detailData(detailRows,'aircraft','none').flights.length,0);
// A same-airport flight is one flight in the new category and airline tables,
 // whereas the pre-existing airport visit reports continue counting both endpoints.
const categorised=[{...detailRows[0],airline:'SAS'},{...detailRows[1],airline:'SAS'},{...detailRows[2],airline:'GA'},{id:'4',visit_departure_icao:'EGLL',visit_arrival_icao:'',aircraft_icao:'B739',aircraft_family:'737',aircraft_id:'c',airline:'SAS'},{id:'5',visit_departure_icao:'',visit_arrival_icao:'KJFK',aircraft_icao:'',aircraft_family:'',aircraft_id:'d',airline:''}];
const byType=detailData(categorised,'type','B738');assert.deepEqual(byType.flights.map(f=>f.id),['1','3']);assert.equal(byType.airports.get('EGLL'),1);assert.equal(byType.airlines.get('SAS'),1);assert.equal(byType.airlines.get('GA'),1);assert.equal(byType.aircraft.get('a'),2);
const byFamily=detailData(categorised,'family','737');assert.equal(byFamily.flights.length,3);assert.equal(byFamily.types.get('B738'),2);assert.equal(byFamily.types.get('B739'),1);assert.equal(byFamily.airports.get('EGLL'),2);assert.equal(byFamily.airlines.get('SAS'),2);
const byAirline=detailData(categorised,'airline','SAS');assert.equal(byAirline.flights.length,3);assert.equal(byAirline.airports.get('EGLL'),3);assert.equal(byAirline.families.get('737'),2);assert.equal(byAirline.types.get('A320'),1);assert.equal(byAirline.aircraft.get('b'),1);assert.equal(byAirline.airports.has(''),false);
const airportAirlines=detailData(categorised,'airport','EGLL');assert.equal(airportAirlines.visits,4);assert.equal(airportAirlines.flights.length,3);assert.equal(airportAirlines.airlines.get('SAS'),3);
for(const kind of ['type','family','airline'])assert.equal(detailData(categorised,kind,'UNKNOWN').flights[0].id,'5');
const allProjected=aggregate(projected);
for(const kind of ['type','family','airline'])for(const [label,stats] of allProjected[kind]){
 const view=detailData(projected,kind,label);assert.equal(view.flights.length,stats.count);
 for(const map of [view.types,view.families,view.aircraft,view.airlines])assert.equal([...map.values()].reduce((n,count)=>n+count,0),stats.count);
 for(const [code,n] of view.airports)assert.equal(n,view.flights.filter(f=>f.visit_departure_icao===code||f.visit_arrival_icao===code).length);
}

const sampleAirport=[...aggregate(d.flights).airport.keys()][0],sampleAirportDetail=detailData(d.flights,'airport',sampleAirport);
assert.equal(sampleAirportDetail.visits,aggregate(d.flights).airport.get(sampleAirport));for(const m of [sampleAirportDetail.types,sampleAirportDetail.families,sampleAirportDetail.aircraft])assert.equal([...m.values()].reduce((n,v)=>n+v,0),sampleAirportDetail.visits);

const nodes=Object.fromEntries(['mapVector','mapClassic','basemapStatus','basemap','majorLabels','vectorMapKey'].map(id=>[id,{}]));nodes.basemap.value='dark';nodes.majorLabels.checked=true;
globalThis.document={getElementById:id=>nodes[id]};
let instance,classicCalls=0;const classic=async rows=>{classicCalls++;assert.ok(Array.isArray(rows));};
class FakeMap{
 constructor(options){this.options=options;this.events={};this.sources={};this.layers=[];this.visibility={};instance=this;}
 addControl(){} once(event,cb){this.events[event]=cb;} on(event,...rest){this.events[event+':'+(rest.length>1?rest[0]:'')]=rest.at(-1);}
 getStyle(){return {layers:[{id:'place_city',type:'symbol','source-layer':'place'},{id:'poi',type:'symbol','source-layer':'poi'},{id:'building',type:'fill'}]};}
 setLayoutProperty(id,key,value){this.visibility[id]=value;} addSource(id,s){this.sources[id]={data:s.data,setData(data){this.data=data;}};} getSource(id){return this.sources[id];} addLayer(l){this.layers.push(l);}
 setFilter(id,value){this.filters??={};this.filters[id]=value;}getCanvas(){return this.canvas??={style:{}};}getCenter(){return {lng:12,lat:45};}getZoom(){return 4;}resize(){}fitBounds(bounds,options){this.fitted=true;this.fits??=[];this.fits.push({bounds,options});}stop(){this.stopped=true;}remove(){this.removed=true;}isStyleLoaded(){return true;}
}
class FakePopup{remove(){} }
globalThis.window={maplibregl:{Map:FakeMap,NavigationControl:class{},ScaleControl:class{},Popup:FakePopup}};
await renderFlightMap(chronological.slice(0,1),classic);const firstMap=instance;
await renderFlightMap(chronological.slice(0,2),classic);assert.equal(instance,firstMap);firstMap.events.load();
assert.equal(firstMap.sources['logbook-routes'].data.features.reduce((n,f)=>n+f.properties.count,0),2);assert.equal(firstMap.visibility.poi,'none');assert.equal(firstMap.visibility.building,'none');assert.equal(firstMap.visibility.place_city,'visible');
nodes.majorLabels.checked=false;await renderFlightMap(chronological.slice(0,3),classic);assert.equal(firstMap.visibility.place_city,'none');assert.equal(firstMap.sources['logbook-routes'].data.features.reduce((n,f)=>n+f.properties.count,0),3);
nodes.basemap.value='light';await renderFlightMap(chronological,classic);assert.equal(firstMap.removed,true);assert.deepEqual(instance.options.center,[12,45]);assert.equal(instance.options.zoom,4);instance.events.load();assert.equal(instance.sources['logbook-routes'].data.features.reduce((n,f)=>n+f.properties.count,0),1260);
const tracked={rows:frameFlights,position:10,speed:5,back:0.5,ahead:1};
const activeMap=instance;activeMap.cameraForBounds=(bounds,options)=>{activeMap.targetBounds=bounds;activeMap.targetOptions=options;return {center:{lng:(bounds[0][0]+bounds[1][0])/2,lat:(bounds[0][1]+bounds[1][1])/2},zoom:3};};
activeMap.easeTo=options=>{activeMap.eases??=[];activeMap.eases.push(options);};activeMap.getContainer=()=>({clientWidth:800,clientHeight:500});
let picked=[];activeMap.queryRenderedFeatures=()=>pairMap.routes.features;
await renderFlightMap(frameFlights.slice(0,10),classic,tracked,{onFlight:ids=>picked=ids});
assert.equal(instance.sources['logbook-routes'].data.features.length,10);assert.deepEqual(activeMap.targetBounds,[[7,10],[15,11]]);
assert.equal(activeMap.targetOptions.maxZoom,8);assert.equal(instance.layers.find(l=>l.id==='logbook-recent').paint['line-width'],5);
activeMap.events['click:']({point:{x:1,y:1}});assert.deepEqual(picked,['out','back','unmapped']);
assert.equal(activeMap.eases.length,1);
let airportPicked=null;
const hoverRows=[...pairRows,{...pairRows[0],id:'inbound',visit_departure_icao:'KJFK',visit_arrival_icao:'EGLL'},{...pairRows[0],id:'outbound',visit_departure_icao:'EGLL',visit_arrival_icao:'EDDF'},{...pairRows[0],id:'unrelated',visit_departure_icao:'KJFK',visit_arrival_icao:'KLAX'}];
const hoverRoutes=mapData(hoverRows,false).routes.features;
assert.equal(hoverRoutes.length,4);
assert.deepEqual(clickedFlightIds(hoverRoutes.filter(f=>routeTouchesAirport(f,' egll '))),['out','back','unmapped','inbound','outbound']);
assert.deepEqual(clickedFlightIds(hoverRoutes.filter(f=>routeTouchesAirport(f,'KJFK'))),['inbound','unrelated']);
const hoveredRoute=pairMap.routes.features[0],airportFeature={properties:{code:'EGLL'}};
activeMap.queryRenderedFeatures=(point,{layers})=>layers[0]==='logbook-airports'?(point.marker?[airportFeature]:[]):[hoveredRoute];
await renderFlightMap(hoverRows,classic,null,{dataset:hoverRows,onFlight:ids=>picked=ids,onAirport:code=>airportPicked=code});
picked=[];activeMap.events['mousemove:']({point:{}});assert.deepEqual(activeMap.filters['logbook-route-hover'],['==',['get','routeKey'],hoveredRoute.properties.routeKey]);
activeMap.events['click:']({point:{marker:true}});assert.equal(airportPicked,'EGLL');assert.deepEqual(picked,[]);
activeMap.events['mousemove:']({point:{marker:true}});assert.deepEqual(activeMap.filters['logbook-route-hover'],['any',['==',['get','departure'],'EGLL'],['==',['get','arrival'],'EGLL']]);
airportFeature.properties.code='KJFK';activeMap.events['mousemove:']({point:{marker:true}});assert.deepEqual(activeMap.filters['logbook-route-hover'],['any',['==',['get','departure'],'KJFK'],['==',['get','arrival'],'KJFK']]);
activeMap.events['mousemove:']({point:{}});assert.deepEqual(activeMap.filters['logbook-route-hover'],['==',['get','routeKey'],hoveredRoute.properties.routeKey]);
activeMap.events['click:']({point:{}});assert.deepEqual(picked,['out','back','unmapped']);
activeMap.events['mousemove:']({point:{}});activeMap.events['mouseout:']();assert.deepEqual(activeMap.filters['logbook-route-hover'],['==',['get','routeKey'],'']);
const alternate=[{...pairRows[0],id:'alternate',visit_departure_icao:'KJFK',visit_arrival_icao:'KLAX'}],dataset=[...pairRows,...alternate];
await renderFlightMap(pairRows.slice(0,1),classic,tracked,{dataset,airportFilter:'EGLL'});
await renderFlightMap(alternate,classic,tracked,{dataset,airportFilter:'KJFK'});assert.deepEqual(clickedFlightIds(activeMap.sources['logbook-routes'].data.features),['alternate']);
await renderFlightMap(frameFlights.slice(0,10),classic,tracked);activeMap.eases.length=1;
await renderFlightMap(frameFlights.slice(0,11),classic,{...tracked,position:11},{highlight:false});assert.equal(activeMap.eases.length,1);assert.equal(activeMap.sources['logbook-recent'].data.features.length,0);
await renderFlightMap(frameFlights.slice(0,11),classic,{...tracked,position:11,panTolerance:0});assert.equal(activeMap.eases.length,2);
await renderFlightMap(frameFlights.slice(0,11),classic);assert.ok(instance.stopped);
resetFlightMap();assert.ok(instance.fitted);nodes.basemap.value='classic';await renderFlightMap(chronological,classic);assert.equal(classicCalls,1);assert.equal(nodes.mapClassic.hidden,false);
retryFlightMap();nodes.basemap.value='dark';delete window.maplibregl;await renderFlightMap(chronological,classic);assert.equal(classicCalls,2);assert.match(nodes.basemapStatus.textContent,/fallback/);
retryFlightMap();globalThis.window.maplibregl={Map:FakeMap,NavigationControl:class{},ScaleControl:class{},Popup:FakePopup};
const detailController=createFlightMapController({},true);await detailController.render(pairRows,classic,tracked,{highlight:true});instance.events.load();
assert.equal(instance.sources['logbook-routes'].data.features.length,1);assert.equal(instance.sources['logbook-recent'].data.features.length,0);assert.equal(instance.fits.length,1);const detailInstance=instance;detailController.dispose();assert.equal(detailInstance.removed,true);
delete globalThis.window;delete globalThis.document;
console.log('PASS: vector map 1,260 flights grouped into connections and 2,520 mapped endpoints, date-line splitting both directions, polar bounds, label suppression, animation updates, style switching, camera retention, reset, classic fallback, latest-leg highlight and speed-dependent replay camera framing (mocked MapLibre API).');

const {classicMap,landingTrendPlot}=await import('./plots.js');
const classicElement={on(name,callback){this[name]=callback;}};let classicTraces,classicLayout,classicSelected=[],classicAirport,classicRestyle;
globalThis.document={getElementById:()=>classicElement};
globalThis.Plotly={react:async(el,traces,layout)=>{assert.equal(el,classicElement);classicTraces=traces;classicLayout=layout;},restyle:(el,updates,indices)=>{classicRestyle={updates,indices};}};
await classicMap(pairRows,null,{highlight:false,onFlight:ids=>classicSelected=ids});
assert.equal(classicTraces[0].line.width,routeThickness(3));assert.equal(classicTraces.some(t=>t.name==='Latest flight'),false);
classicElement.plotly_click({points:[{customdata:classicTraces[0].customdata[0]}]});assert.deepEqual(classicSelected,['out','back','unmapped']);
await classicMap(hoverRows,null,{highlight:false,onFlight:ids=>classicSelected=ids,onAirport:code=>classicAirport=code});
classicSelected=[];classicElement.plotly_click({points:[{customdata:{airport:'EGLL'}},{customdata:classicTraces[0].customdata[0]}]});assert.equal(classicAirport,'EGLL');assert.deepEqual(classicSelected,[]);
classicElement.plotly_hover({points:[{customdata:classicTraces[0].customdata[0]}]});assert.ok(classicRestyle.updates.lat[0].length>0);classicElement.plotly_unhover();assert.deepEqual(classicRestyle.updates.lat,[[]]);
const highlightedIds=()=>clickedFlightIds(classicRestyle.updates.customdata[0].filter(Boolean).map(flightIds=>({properties:{flightIds}})));
classicElement.plotly_hover({points:[{customdata:{airport:'EGLL'}},{customdata:classicTraces[0].customdata[0]}]});assert.deepEqual(highlightedIds(),['out','back','unmapped','inbound','outbound']);
classicElement.plotly_hover({points:[{customdata:{airport:'KJFK'}}]});assert.deepEqual(highlightedIds(),['inbound','unrelated']);
classicElement.plotly_hover({points:[{customdata:classicTraces[0].customdata[0]}]});assert.deepEqual(highlightedIds(),['out','back','unmapped']);
classicElement.plotly_unhover();assert.deepEqual(classicRestyle.updates.lat,[[]]);
await landingTrendPlot({x:[1,2,3],rates:[-400,-100,5],average:[-400,-250,-165],counts:[1,2,3]},50,true);
assert.deepEqual(classicLayout.yaxis.range,[-300,0]);assert.equal(classicLayout.yaxis.title,'Landing rate (FPM)');assert.deepEqual(classicTraces[0].y,[-400,-100,5]);assert.match(classicTraces[1].hovertemplate,/FPM/);
// Separate chart element; click handlers must survive redraws exactly once.
const landingElement={listeners:[],on(name,callback){this.listeners.push([name,callback]);}};
globalThis.document={getElementById:()=>landingElement};
globalThis.Plotly={react:async(el,traces,layout)=>{assert.equal(el,landingElement);classicTraces=traces;classicLayout=layout;}};
const {landingSeries:clickSeries}=await import('./analytics.js');
const equalRates=[{id:'earlier',landing_rate:-100,landings:1},{id:'missing',landing_rate:null,landings:1},{id:'later',landing_rate:-100,landings:1},{id:'zero',landing_rate:0,landings:1},{id:'no-landing',landing_rate:-60,landings:0}];
let landingClicks=[];
await landingTrendPlot(clickSeries(equalRates,2),2,true,ids=>landingClicks.push(ids));
assert.deepEqual(classicTraces[0].customdata,['earlier',null,'later','zero',null]);assert.match(classicTraces[0].hovertemplate,/Click for flight details/);
assert.equal(landingElement.listeners.length,1);assert.equal(landingElement.listeners[0][0],'plotly_click');
const landingClick=landingElement.listeners[0][1];
landingClick({points:[{curveNumber:0,customdata:classicTraces[0].customdata[2]}]});assert.deepEqual(landingClicks,[['later']]);
landingClick({points:[{curveNumber:1,customdata:2}]});landingClick({points:[{curveNumber:0,customdata:null}]});landingClick({points:[]});assert.equal(landingClicks.length,1);
landingClick({points:[{curveNumber:0,customdata:'zero'},{curveNumber:0,customdata:'zero'}]});assert.deepEqual(landingClicks.at(-1),['zero']);
await landingTrendPlot(clickSeries(equalRates.slice().reverse(),3),3,false,ids=>landingClicks.push(['redrawn',...ids]));
assert.equal(landingElement.listeners.length,1);assert.equal(classicTraces.length,1);
landingClick({points:[{curveNumber:0,customdata:classicTraces[0].customdata[2]}]});assert.deepEqual(landingClicks.at(-1),['redrawn','later']);
await landingTrendPlot(clickSeries([],3),3,false);landingClick({points:[{curveNumber:0,customdata:'earlier'}]});assert.equal(landingClicks.length,3);
console.log('PASS: clickable landing-rate points identify immutable flight IDs despite missing/equal rates, reorder, running-average toggles and redraws; average clicks ignored.');

console.log('PASS: airport filter, marker priority, multi-route airport hover highlighting and clear, equal-size filter cache, classic hover/click and default FPM axis without clipping source data.');
// Pie clicks retain raw category keys, update callbacks without attaching
// another listener, and do not affect the airport analytics pies.
const {pie}=await import('./plots.js');
const pieElements=new Map();globalThis.document={getElementById:id=>{if(!pieElements.has(id))pieElements.set(id,{listeners:[],on(event,callback){this.listeners.push([event,callback]);}});return pieElements.get(id);}};
let pieTrace;globalThis.Plotly={react:async(el,traces)=>{pieTrace=traces[0];}};
const pieMap=new Map([['B738',{block:7200}],['UNKNOWN',{block:3600}]]);
let selected=[];await pie('typePie',pieMap,false,id=>selected.push(['type',id]));
assert.deepEqual(pieTrace.labels,['B738','UNKNOWN']);assert.deepEqual(pieTrace.values,[2,1]);
const pieEl=pieElements.get('typePie');assert.equal(pieEl.listeners.length,1);assert.equal(pieEl.listeners[0][0],'plotly_click');
pieEl.listeners[0][1]({points:[{label:'UNKNOWN'}]});assert.deepEqual(selected,[['type','UNKNOWN']]);
await pie('typePie',pieMap,false,id=>selected.push(['new',id]));assert.equal(pieEl.listeners.length,1);
pieEl.listeners[0][1]({points:[{label:'B738'}]});assert.deepEqual(selected.at(-1),['new','B738']);
pieEl.listeners[0][1]({points:[]});assert.equal(selected.length,2);
for(const kind of ['family','airline']){await pie(kind+'Pie',pieMap,false,id=>selected.push([kind,id]));pieElements.get(kind+'Pie').listeners[0][1]({points:[{label:'B738'}]});assert.deepEqual(selected.at(-1),[kind,'B738']);}
await pie('airportPie',new Map([['EGLL',3]]),true);assert.equal(pieElements.get('airportPie').listeners.length,0);assert.deepEqual(pieTrace.values,[3]);
await pie('airportPie',new Map([['EGLL',3]]),true,id=>selected.push(['airport',id]));pieElements.get('airportPie').listeners[0][1]({points:[{label:'EGLL',pointNumber:0}]});assert.deepEqual(selected.at(-1),['airport','EGLL']);assert.match(pieTrace.hovertemplate,/Click for details/);
await pie('countryPie',new Map([['GB',3],['US',5],['UNKNOWN',1]]),true,id=>selected.push(['country',id]),id=>({GB:'United Kingdom',US:'United States',UNKNOWN:'Unknown country'}[id]));
assert.deepEqual(pieTrace.labels,['United States','United Kingdom','Unknown country']);pieElements.get('countryPie').listeners[0][1]({points:[{label:'United Kingdom',pointNumber:1}]});assert.deepEqual(selected.at(-1),['country','GB']);
pieElements.get('countryPie').listeners[0][1]({points:[{label:'Unknown country'}]});assert.deepEqual(selected.at(-1),['country','UNKNOWN']);

// Zoom uses a larger real chart layout, not a scaled image. Independent
// controls, cursor anchoring, limits and data redraws preserve slice clicks.
const {renderZoomablePie,pieZoomDimensions,pieZoomAnchor,PIE_ZOOM_LEVELS}=await import('./pie-zoom.js');
assert.deepEqual(pieZoomDimensions(400,300,4),{width:1600,height:1200});assert.equal(pieZoomAnchor(100,80,400,800),280);
function makeZoomPie(){
 const eventTarget=()=>({events:{},addEventListener(name,fn){this.events[name]=fn;}});
 const buttons=['out','in','reset'].map(key=>({...eventTarget(),dataset:{pieZoom:key},disabled:false}));
 const label={textContent:''},group={querySelectorAll:()=>buttons,querySelector:()=>label};
 const viewport={...eventTarget(),offsetWidth:400,offsetHeight:300,clientWidth:400,clientHeight:300,scrollLeft:0,scrollTop:0,closest:()=>group,getBoundingClientRect:()=>({left:10,top:20}),classList:{add(){},remove(){}}};
 const el={style:{},closest:()=>viewport};
 return {el,buttons:Object.fromEntries(buttons.map(b=>[b.dataset.pieZoom,b])),viewport,label};
}
const zoom1=makeZoomPie(),zoom2=makeZoomPie(),zoomLayouts=new Map();
globalThis.Plotly={react:async(el,traces,layout)=>zoomLayouts.set(el,layout)};
const zRender=z=>renderZoomablePie(z.el,[{type:'pie'}],{uniformtext:{minsize:10,mode:'hide'}},{});
await zRender(zoom1);await zRender(zoom2);assert.equal(zoom1.label.textContent,'1×');assert.equal(zoom1.buttons.out.disabled,true);
zoom1.buttons.in.events.click();await zRender(zoom1);assert.equal(zoom1.label.textContent,'1.5×');assert.deepEqual([zoomLayouts.get(zoom1.el).width,zoomLayouts.get(zoom1.el).height],[600,450]);assert.equal(zoom1.viewport.scrollLeft,100);assert.equal(zoom2.label.textContent,'1×');
let prevented=false;zoom1.viewport.events.wheel({ctrlKey:true,deltaY:-1,clientX:60,clientY:70,preventDefault(){prevented=true;}});await zRender(zoom1);assert.equal(prevented,true);assert.equal(zoom1.label.textContent,'2×');assert.equal(zoom1.viewport.scrollLeft,150);
assert.equal(zoomLayouts.get(zoom1.el).uniformtext.minsize,10);
for(let i=0;i<20;i++)zoom1.buttons.in.events.click();
await zRender(zoom1);assert.equal(zoom1.label.textContent,PIE_ZOOM_LEVELS.at(-1)+'×');assert.equal(zoom1.buttons.in.disabled,true);
zoom1.buttons.reset.events.click();await zRender(zoom1);assert.equal(zoom1.label.textContent,'1×');assert.equal(zoomLayouts.get(zoom1.el).width,400);
await zRender(zoom1);assert.equal(zoom1.label.textContent,'1×');
console.log('PASS: real pie layout enlargement, independent zoom controls, anchor, limits, reset and redraw persistence.');
delete globalThis.Plotly;delete globalThis.document;
console.log('PASS: classic route widths, route selection, five detail kinds, exact category counts and replay-safe pie selection.');
// Pagination boundaries and sliding numbered windows.
const {pageState,pageButtons}=await import('./pagination.js');
assert.deepEqual(pageState(1260,50,0),{page:0,total:26,start:0,end:50});
assert.deepEqual(pageState(1260,50,25),{page:25,total:26,start:1250,end:1260});
assert.deepEqual(pageState(0,50,12),{page:0,total:1,start:0,end:0});
assert.deepEqual(pageState(51,50,25),{page:1,total:2,start:50,end:51});
assert.deepEqual(pageState(1260,1260,25),{page:0,total:1,start:0,end:1260});
assert.deepEqual(pageButtons(26,0),[0,1,2,3,4,5,6,null,25]);
assert.deepEqual(pageButtons(26,13),[0,null,10,11,12,13,14,15,16,null,25]);
assert.deepEqual(pageButtons(26,25),[0,null,19,20,21,22,23,24,25]);
for(let total=1;total<=100;total++)for(let current=0;current<total;current++){const nums=pageButtons(total,current).filter(n=>n!==null);assert.equal(nums[0],0);assert.equal(nums.at(-1),total-1);assert.ok(nums.includes(current));assert.equal(new Set(nums).size,nums.length);assert.ok(nums.every((n,i)=>i===0||n>nums[i-1]));}
console.log('PASS: pagination windows, first/last boundaries, empty results, all rows and clamping after filter shrink.');

// v1.13 analytics: complete chronology, signed rates, gaps and reconciled totals.
{
const {landingSeries,landingGroups,cumulativeBlock,countryVisits,continentVisits,continentName,countryCode,countryName,validRate}=await import('./analytics.js');
const chronological=ordered(projected).reverse();
const trend=landingSeries(chronological,50);assert.equal(trend.x.length,1260);assert.equal(trend.rates.filter(x=>x!==null).length,1122);assert.deepEqual(trend.ids,chronological.map(f=>validRate(f)?f.id:null));
for(let i=0;i<chronological.length;i++){const w=chronological.slice(Math.max(0,i-49),i+1).filter(validRate);assert.equal(trend.counts[i],w.length);if(w.length)assert.ok(Math.abs(trend.average[i]-w.reduce((s,f)=>s+f.landing_rate,0)/w.length)<1e-9);else assert.equal(trend.average[i],null);}
const sample=[{landing_rate:-100,landings:1},{landing_rate:null,landings:1},{landing_rate:0,landings:1},{landing_rate:300,landings:0},{landing_rate:40,landings:2}];
assert.deepEqual(landingSeries(sample,2).rates,[-100,null,0,null,40]);assert.deepEqual(landingSeries(sample,2).average,[-100,-100,0,0,40]);assert.deepEqual(landingSeries([],50),{x:[],rates:[],average:[],counts:[],ids:[]});assert.throws(()=>landingSeries(sample,0));
for(const [kind,key] of [['type','aircraft_icao'],['family','aircraft_family']]){const groups=landingGroups(chronological,key),history=cumulativeBlock(chronological,key);assert.equal(groups.reduce((n,g)=>n+g.flights,0),1260);assert.equal(groups.reduce((n,g)=>n+g.rates,0),1122);assert.equal(history.x.length,1261);assert.equal(history.groups.length,a[kind].size);for(const g of history.groups){assert.equal(g.seconds[0],0);assert.ok(Math.abs(g.total-a[kind].get(g.name).block)<1e-6);assert.ok(g.seconds.every((v,i)=>!i||v>=g.seconds[i-1]));}for(const cursor of [0,1,49,100,1259,1260])assert.ok(Math.abs(history.groups.reduce((n,g)=>n+g.seconds[cursor],0)-aggregate(chronological.slice(0,cursor)).block)<1e-6);for(const g of groups){const values=chronological.filter(f=>(f[key]||'UNKNOWN')===g.name&&validRate(f));assert.equal(g.rates,values.length);assert.equal(g.average,values.length?values.reduce((s,f)=>s+f.landing_rate,0)/values.length:null);}}
const countries=countryVisits(a.airport,lookup);assert.equal([...countries.values()].reduce((n,v)=>n+v,0),a.visits);assert.equal(countryCode('KS'),'XK');assert.equal(countryName('XK'),'Kosovo');assert.equal(countryCode('ZZ'),'');assert.deepEqual([...countryVisits(new Map([['EGLL',2],['KJFK',1],['UNKNOWN',1]]),lookup)],[['GB',2],['US',1],['UNKNOWN',1]]);
const continents=continentVisits(countries);
assert.equal([...continents.values()].reduce((n,v)=>n+v,0),a.visits);
assert.equal(continents.get('Unknown continent'),countries.get('UNKNOWN'));
assert.deepEqual([...continentVisits(new Map([['GB',2],['FR',3],['US',4],['MX',5],['BR',6],['ZA',7],['JP',8],['AU',9],['AQ',1],['UNKNOWN',2],['ZZ',3]]))],[['Europe',5],['North America',9],['South America',6],['Africa',7],['Asia',8],['Oceania',9],['Antarctica',1],['Unknown continent',5]]);
assert.equal(continentName('KS'),'Europe');assert.equal(continentName('RU'),'Europe');assert.equal(continentName('TR'),'Asia');assert.equal(continentName('GF'),'South America');assert.equal(continentName('GU'),'Oceania');assert.equal(continentName('HM'),'Oceania');assert.equal(continentName('XX'),'Unknown continent');assert.equal(continentVisits(new Map()).size,0);
for(const airport of Object.values(staticDb)){const code=countryCode(airport.country);if(code)assert.notEqual(continentName(code),'Unknown continent',code);}
assert.equal(continentVisits(countryVisits(aggregate([diversion]).airport,lookup)).get('North America'),2);
assert.equal(continentVisits(countryVisits(aggregate([route]).airport,lookup)).get('Europe'),2);
console.log('PASS: continent grouping, full static airport country coverage, unknowns, same-airport and actual-arrival counts, and visit reconciliation.');
assert.equal(countryVisits(aggregate([diversion]).airport,lookup).get('US'),2);assert.equal(countryVisits(aggregate([route]).airport,lookup).get('GB'),2);assert.equal(airportLookup(staticDb,{EGLL:{country:'',lat:1,lon:2}}).EGLL.country,'GB');
console.log(`PASS: 1,122 recorded rates, running averages (all 1,260 points), rate grouping by type/family, cumulative block-time reconciliation at six animation positions; ${countries.size-Number(countries.has('UNKNOWN'))} known country/territory codes; ${countries.get('UNKNOWN')||0} airport visits with unknown country; ${a.visits} visits reconciled.`);

}

// Geographic inference and country detail totals use the same endpoint resolution.
{
const {createCountryResolver,flightCountryVisits}=await import('./country-lookup.js');
const resolver=createCountryResolver(lookup);
assert.equal(resolver.byCoordinates(51.470748,-0.459909),'GB');
assert.equal(resolver.byCoordinates(40.6413,-73.7781),'US');
assert.equal(resolver.byCoordinates(0,0),'');
assert.equal(resolver.byCoordinates(null,0),'');
const border=createCountryResolver({A:{lat:0,lon:0,country:'GB'},B:{lat:0,lon:0.1,country:'FR'}});
assert.equal(border.byCoordinates(0,.05),'');assert.equal(border.byCoordinates(0,0),'GB');
const dateLine=createCountryResolver({A:{lat:0,lon:179.99,country:'FJ'}});assert.equal(dateLine.byCoordinates(0,-179.99),'FJ');
const testRows=[
 {id:'a',visit_departure_icao:'EGLL',visit_arrival_icao:'KJFK',aircraft_icao:'B744',aircraft_family:'747',aircraft_id:'p_a',airline:'BAW'},
 {id:'b',visit_departure_icao:'KJFK',visit_arrival_icao:'',destination_lat:51.470748,destination_lon:-0.459909,aircraft_icao:'B744',aircraft_family:'747',aircraft_id:'p_a',airline:'BAW'},
 {id:'c',visit_departure_icao:'EGLL',visit_arrival_icao:'EGLL',aircraft_icao:'B738',aircraft_family:'737',aircraft_id:'p_b',airline:'GA'},
 {id:'d',visit_departure_icao:'EGLL',visit_arrival_icao:'',route_lats:[51.47,0],route_lons:[-.46,0],aircraft_icao:'B738',aircraft_family:'737',aircraft_id:'p_b',airline:'GA'},
 {id:'e',visit_departure_icao:'',visit_arrival_icao:'',route_lats:[40.6413,51.470748],route_lons:[-73.7781,-.459909],airline:'GA'},
 {id:'f',visit_departure_icao:'EGLL',origin_source:'track',origin_lat:40.6413,origin_lon:-73.7781,visit_arrival_icao:'KJFK'}
];
const result=flightCountryVisits(testRows,resolver);
assert.deepEqual([...result.countries],[['GB',6],['US',5],['UNKNOWN',1]]);
assert.equal(result.airportCountries.get('EGLL').get('US'),1);
const gb=detailData(testRows,'country','GB',result.endpoints);
assert.equal(gb.visits,6);assert.equal(gb.flights.length,5);assert.deepEqual([...gb.countries],[['US',3],['UNKNOWN',1]]);
assert.equal(gb.airports.get('EGLL'),4);assert.equal(gb.airports.get('Unknown airport'),2);
assert.equal(gb.airlines.get('BAW'),2);assert.equal(gb.airlines.get('GA'),4);
for(const breakdown of [gb.types,gb.families,gb.aircraft,gb.airlines,gb.airports])assert.equal([...breakdown.values()].reduce((n,v)=>n+v,0),gb.visits);
const full=flightCountryVisits(projected,resolver);assert.equal([...full.countries.values()].reduce((n,v)=>n+v,0),projected.length*2);
for(const [code,n] of full.countries){const details=detailData(projected,'country',code,full.endpoints);assert.equal(details.visits,n);assert.equal(new Set(details.flights).size,details.flights.length);for(const group of [details.types,details.families,details.aircraft,details.airlines,details.airports])assert.equal([...group.values()].reduce((sum,count)=>sum+count,0),n);}
console.log('PASS: country coordinate inference (including antimeridian, ambiguous and distant matches), country pie selection, all country drill-downs and '+projected.length*2+' endpoints reconciled; '+(full.countries.get('UNKNOWN')||0)+' unknown.');
}
