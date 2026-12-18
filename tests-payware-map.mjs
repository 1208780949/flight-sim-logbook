import assert from 'node:assert/strict';
import {paywareMarkerSizes,paywareMapData,markerRadius,renderPaywareMap,retryPaywareMap,resetPaywareMap} from './payware-map.js';
import {basemapStyles} from './flight-map.js';
import {storePurchaseCurrency} from './payware.js';
for(const name of ['Orbx','ORBX','orbx','  oRbX  '])assert.equal(storePurchaseCurrency(name,'GBP'),'AUD');
for(const name of ['Simmarket','SIMMARKET','simMarket','  SIMMARKET  '])assert.equal(storePurchaseCurrency(name,'USD'),'EUR');
for(const name of ['','Another store','Orbx partner',null])assert.equal(storePurchaseCurrency(name,'CAD'),'CAD');
assert.equal(storePurchaseCurrency('orbx','AUD'),'AUD');
assert.deepEqual(paywareMarkerSizes([100,25,0],2),[[5,2.5,0.5],[1,1]]);
assert.deepEqual(paywareMarkerSizes([100,25,0],2,2),[[10,5,1],[2,2]]);
assert.deepEqual(paywareMarkerSizes([],0,3),[[],[]]);
assert.deepEqual(paywareMarkerSizes([0],1,NaN),[[0.5],[1]]);
const points=[{lat:1,lon:2,costPerFlight:100,hover:'A<br>£1.00'},{lat:3,lon:4,costPerFlight:25,hover:'B'}],pending=[{lat:5,lon:6,hover:'C'}];
const geo=paywareMapData(points,pending);assert.deepEqual(geo.features.map(f=>f.properties.radius),[2.5,1.25,.5]);assert.deepEqual(geo.features.map(f=>f.properties.pending),[false,false,true]);assert.deepEqual(geo.features[0].geometry.coordinates,[2,1]);assert.equal(paywareMapData([{lat:200,lon:0,costPerFlight:100}],[]).features.length,0);assert.equal(paywareMapData([{lat:90,lon:0,costPerFlight:100}],[]).features[0].geometry.coordinates[1],85.051129);
assert.deepEqual(markerRadius,['interpolate',['exponential',2],['zoom'],0,['get','radius'],3,['*',['get','radius'],8]]);
const elements=Object.fromEntries(['paywareMapVector','paywareMapClassic','paywareBasemapStatus','payware'].map(id=>[id,{hidden:false,textContent:''}]));
globalThis.document={getElementById:id=>elements[id]};
let current,created=0,classicCalls=0,classicPoints;
class MockMap{
 constructor(options){current=this;created++;this.options=options;this.handlers={};this.layers=[];this.hiddenLayers=[];this.sources={};this.resizes=0;this.fits=0;}
 addControl(){} once(name,fn){this.handlers[name]=fn;} on(name,...args){if(args.length===1)this.handlers[name]=args[0];}
 getStyle(){return {layers:[{id:'major_city',type:'symbol','source-layer':'place'},{id:'poi',type:'symbol'},{id:'building',type:'fill'},{id:'water',type:'fill'}]};}
 setLayoutProperty(id,key,val){assert.equal(key,'visibility');assert.equal(val,'none');this.hiddenLayers.push(id);}
 addSource(id,source){this.sources[id]={data:source.data,setData(data){this.data=data;}};}
 getSource(id){return this.sources[id];}
 addLayer(layer){this.layers.push(layer);}
 resize(){this.resizes++;} fitBounds(){this.fits++;} remove(){this.removed=true;}
}
const classic=(p,d)=>{classicCalls++;classicPoints=[p,d];};
globalThis.window={maplibregl:{Map:MockMap,NavigationControl:class{},ScaleControl:class{},Popup:class{remove(){}}}};
await renderPaywareMap(points,pending,classic);
assert.equal(current.options.style,basemapStyles.dark);assert.equal(elements.paywareMapClassic.hidden,true);
await renderPaywareMap(points.slice(0,1),pending,classic);assert.equal(created,1);
current.handlers.load();assert.deepEqual(current.hiddenLayers,['poi','building']);assert.deepEqual(current.layers.map(l=>l.id),['payware-completed','payware-pending','payware-hit']);assert.equal(current.layers[0].paint['circle-radius'],markerRadius);
assert.equal(current.sources['payware-airports'].data.features.length,2);assert.equal(current.fits,1);
await renderPaywareMap(points,pending,classic);assert.equal(created,1);assert.equal(current.sources['payware-airports'].data.features.length,3);assert.equal(current.fits,1);assert.equal(current.resizes,3);
resetPaywareMap();assert.equal(current.fits,2);
const first=current;await retryPaywareMap();assert.ok(first.removed);assert.equal(created,2);let old=current;current.handlers.error({error:{status:404}});await Promise.resolve();assert.ok(old.removed);assert.equal(elements.paywareMapVector.hidden,true);assert.equal(elements.paywareMapClassic.hidden,false);assert.match(elements.paywareBasemapStatus.textContent,/fallback/);assert.equal(classicCalls,1);assert.deepEqual(classicPoints,[points,pending]);
await renderPaywareMap([],[],classic);assert.equal(classicCalls,2);assert.equal(created,2);assert.deepEqual(classicPoints,[[],[]]);
await retryPaywareMap();current.handlers.load();assert.equal(created,3);assert.equal(current.sources['payware-airports'].data.features.length,0);assert.equal(elements.paywareMapVector.hidden,false);
delete window.maplibregl;await retryPaywareMap();assert.equal(classicCalls,3);assert.equal(elements.paywareMapClassic.hidden,false);
console.log('PASS: small proportional markers, zoom expression, coordinate validation, shared basemap decluttering, updates without camera reset, reset/retry, fallback and pending markers; store defaults preserved.');
