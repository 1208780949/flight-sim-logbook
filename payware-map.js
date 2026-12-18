// Independent MapLibre instance for payware airports, sharing the decluttered
// OpenStreetMap/OpenFreeMap style used by Aircraft analytics. All purchase
// details stay in a local GeoJSON source; only the basemap tiles are fetched.
import {basemapStyles,declutterBasemap} from './flight-map.js';
const $=id=>document.getElementById(id);
const valid=p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
export function paywareMarkerSizes(costs,pendingCount,scale=1){
 const zoom=Number.isFinite(scale)&&scale>0?scale:1,max=costs.reduce((m,c)=>Math.max(m,c),1);
 return [costs.map(c=>Math.max(0.5,5*Math.sqrt(Math.max(0,c)/max))*zoom),Array.from({length:pendingCount},()=>1*zoom)];
}
export function paywareMapData(points,pending=[]){
 const completed=points.filter(valid),drafts=pending.filter(valid);
 const [sizes,draftSizes]=paywareMarkerSizes(completed.map(p=>p.costPerFlight),drafts.length);
 const make=(p,size,isPending)=>({type:'Feature',geometry:{type:'Point',coordinates:[p.lon,Math.max(-85.051129,Math.min(85.051129,p.lat))]},properties:{radius:size/2,pending:isPending,hover:p.hover||''}});
 return {type:'FeatureCollection',features:[...completed.map((p,i)=>make(p,sizes[i],false)),...drafts.map((p,i)=>make(p,draftSizes[i],true))]};
}
// Radius doubles for each zoom level through zoom 3. This common cap
// retains relative areas and avoids giant circles obscuring close airport views.
export const markerRadius=['interpolate',['exponential',2],['zoom'],0,['get','radius'],3,['*',['get','radius'],8]];
let map=null,popup=null,ready=false,needsFit=true,failed=false,timeout=null,generation=0,latest={type:'FeatureCollection',features:[]},lastPoints=[],lastPending=[],classic=null;
function status(text){$('paywareBasemapStatus').textContent=text;}
function resetCamera(){if(map&&ready){map.fitBounds([[-179,-65],[179,80]],{padding:24,duration:0});needsFit=false;}}
function destroy(){generation++;clearTimeout(timeout);if(popup){popup.remove();popup=null;}if(map){map.remove();map=null;}ready=false;needsFit=true;}
function fallback(reason){
 destroy();failed=true;$('paywareMapVector').hidden=true;$('paywareMapClassic').hidden=false;status(reason);
 return drawClassic();
}
function drawClassic(){return Promise.resolve().then(()=>classic?.(lastPoints,lastPending)).catch(e=>status('Classic map unavailable: '+e.message));}
function sync(){popup?.remove();map?.getSource('payware-airports')?.setData(latest);}
function addOverlay(){
 map.addSource('payware-airports',{type:'geojson',data:latest});
 map.addLayer({id:'payware-completed',type:'circle',source:'payware-airports',filter:['==',['get','pending'],false],paint:{'circle-radius':markerRadius,'circle-color':'#f4b96b','circle-opacity':.85,'circle-stroke-width':.2,'circle-stroke-color':'#ffdeb0'}});
 map.addLayer({id:'payware-pending',type:'circle',source:'payware-airports',filter:['==',['get','pending'],true],paint:{'circle-radius':markerRadius,'circle-opacity':0,'circle-stroke-width':.3,'circle-stroke-color':'#70b5f5','circle-stroke-opacity':1}});
 // Transparent hit area makes subpixel markers at world zoom easier to inspect.
 map.addLayer({id:'payware-hit',type:'circle',source:'payware-airports',paint:{'circle-radius':['interpolate',['exponential',2],['zoom'],0,['max',5,['get','radius']],3,['max',5,['*',['get','radius'],8]]],'circle-opacity':0}});
 popup=new window.maplibregl.Popup({closeButton:false,closeOnClick:false,offset:8});
 const show=e=>{const f=e.features?.[0];if(!f)return;const c=f.geometry.coordinates.slice();while(Math.abs(e.lngLat.lng-c[0])>180)c[0]+=e.lngLat.lng>c[0]?360:-360;const node=document.createElement('div');String(f.properties.hover||'').split('<br>').forEach((line,i)=>{if(i)node.append(document.createElement('br'));const text=document.createElement(i?'span':'strong');text.textContent=line;node.append(text);});popup.setLngLat(c).setDOMContent(node).addTo(map);};
 map.on('mouseenter','payware-hit',()=>{map.getCanvas().style.cursor='pointer';});
 map.on('mousemove','payware-hit',show);map.on('click','payware-hit',show);
 map.on('mouseleave','payware-hit',()=>{map.getCanvas().style.cursor='';popup.remove();});
}
export function renderPaywareMap(points,pending=[],classicPlot){
 lastPoints=points;lastPending=pending;latest=paywareMapData(points,pending);classic=classicPlot;
 if(failed)return drawClassic();
 if(map){map.resize();if(ready){sync();if(needsFit)resetCamera();}return Promise.resolve();}
 $('paywareMapVector').hidden=false;$('paywareMapClassic').hidden=true;
 if(!window.maplibregl)return fallback('Vector map unavailable · classic fallback. Use Retry map to reconnect.');
 const g=generation;
 const fail=reason=>{if(g===generation)return fallback(reason);};
 try{
  map=new window.maplibregl.Map({container:$('paywareMapVector'),style:basemapStyles.dark,center:[0,20],zoom:0,minZoom:0,maxZoom:16,pitch:0,maxPitch:0,dragRotate:false,touchPitch:false,attributionControl:true});
  map.addControl(new window.maplibregl.NavigationControl({showCompass:false}),'top-right');
  map.addControl(new window.maplibregl.ScaleControl({unit:'nautical'}),'bottom-left');
  status('');
  timeout=setTimeout(()=>fail('Vector basemap timed out · classic fallback. Use Retry map to reconnect.'),15000);
  map.once('load',()=>{if(g!==generation)return;clearTimeout(timeout);try{
   declutterBasemap(map);addOverlay();ready=true;sync();if(!$('payware').hidden){map.resize();resetCamera();}status('');
  }catch(e){fail('Vector map setup failed · classic fallback. '+e.message);}});
  map.on('error',e=>{if(g!==generation)return;if(ready)status('Some basemap tiles could not load. Payware markers remain local.');else if(e.error?.status===404)fail('Basemap unavailable · classic fallback. Use Retry map.');});
 }catch(e){return fail('Vector map unavailable · classic fallback. '+e.message);}
 return Promise.resolve();
}
export function retryPaywareMap(){destroy();failed=false;return renderPaywareMap(lastPoints,lastPending,classic);}
export function resetPaywareMap(){if(map&&ready)resetCamera();else if(failed&&window.Plotly&&$('paywareMapClassic').data)window.Plotly.relayout($('paywareMapClassic'),{'geo.projection.scale':1,'geo.center.lat':0,'geo.center.lon':0,'geo.projection.rotation.lon':0,'geo.projection.rotation.lat':0});}
