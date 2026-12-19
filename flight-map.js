// OpenFreeMap vector basemap. Flight data stays in local GeoJSON sources.
export const basemapStyles={dark:'https://tiles.openfreemap.org/styles/dark',light:'https://tiles.openfreemap.org/styles/positron'};
const limit=85.051129;
const valid=(lat,lon)=>Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;
const clampLat=lat=>Math.max(-limit,Math.min(limit,lat));
const fc=features=>({type:'FeatureCollection',features});
const feature=(type,coordinates,properties={})=>({type:'Feature',geometry:{type,coordinates},properties});
// Split at the antimeridian before handing great-circle samples to Web Mercator.
// A single segment crossing +/-180 must not draw across the entire world.
export function splitRoute(lats=[],lons=[]){
 const result=[];let line=[];
 const flush=()=>{if(line.length>=2)result.push(line);line=[];};
 for(let i=0;i<Math.min(lats.length,lons.length);i++){
  if(!valid(lats[i],lons[i])){flush();continue;}
  const point=[lons[i],clampLat(lats[i])],prev=line.at(-1);
  if(prev&&Math.abs(point[0]-prev[0])>180){
   const edge=prev[0]>=0?180:-180,unwrapped=point[0]+(edge===180?360:-360),den=unwrapped-prev[0];
   const y=den===0?prev[1]:prev[1]+(point[1]-prev[1])*(edge-prev[0])/den;
   line.push([edge,y]);flush();line.push([-edge,y]);
  }
  line.push(point);
 }
 flush();return result;
}
export function mapData(rows){
 const routes=[],points=new Map();let recent=[];
 for(const f of rows){
  if(!f.mappable)continue;
  const lines=splitRoute(f.route_lats,f.route_lons);
  if(lines.length){const route=feature('MultiLineString',lines);routes.push(route);recent=[route];}
  for(const [code,name,lat,lon] of [[f.visit_departure_icao,f.origin_name,f.origin_lat,f.origin_lon],[f.visit_arrival_icao,f.destination_name,f.destination_lat,f.destination_lon]]){
   if(!valid(lat,lon))continue;
   const key=JSON.stringify([code||'',lat,lon]),p=points.get(key)||{code:code||'Unknown',name:name||'',visits:0,lat,lon};
   p.visits++;points.set(key,p);
  }
 }
 return {routes:fc(routes),recent:fc(recent),airports:fc([...points.values()].map(p=>feature('Point',[p.lon,clampLat(p.lat)],{code:p.code,name:p.name,visits:p.visits})))};
}
// Playback seconds are converted to whole flights at the selected replay speed.
// Include the most recent flown leg even when look-back is zero.
export function replayWindow(rows,position,speed,backSeconds=0.5,aheadSeconds=1){
 const cursor=Math.max(0,Math.min(rows.length,Math.floor(Number(position)||0)));
 const fps=Math.max(1,Number(speed)||5);
 const seconds=(v,fallback)=>Number.isFinite(Number(v))&&v!==''?Math.max(0,Math.min(30,Number(v))):fallback;
 const back=Math.max(1,Math.ceil(fps*seconds(backSeconds,0.5))),ahead=Math.ceil(fps*seconds(aheadSeconds,1));
 return rows.slice(Math.max(0,cursor-back),Math.min(rows.length,cursor+ahead));
}
// Find the shortest longitude arc covering the complete sampled routes.
// This prevents Pacific/date-line legs making the camera zoom out worldwide.
export function replayBounds(rows,nearLongitude=0){
 const lons=[];let south=Infinity,north=-Infinity;
 const add=(lat,lon)=>{if(!valid(lat,lon))return;lons.push((lon+360)%360);south=Math.min(south,clampLat(lat));north=Math.max(north,clampLat(lat));};
 for(const f of rows){
  if(!f.mappable)continue;
  for(let i=0;i<Math.min(f.route_lats?.length||0,f.route_lons?.length||0);i++)add(f.route_lats[i],f.route_lons[i]);
  add(f.origin_lat,f.origin_lon);add(f.destination_lat,f.destination_lon);
 }
 if(!lons.length)return null;
 lons.sort((a,b)=>a-b);let gap=-1,index=0;
 for(let i=0;i<lons.length;i++){const next=i+1<lons.length?lons[i+1]:lons[0]+360;const delta=next-lons[i];if(delta>gap){gap=delta;index=i;}}
 let west=lons[(index+1)%lons.length],east=west+360-gap;
 const shift=360*Math.round((nearLongitude-(west+east)/2)/360);west+=shift;east+=shift;
 // Non-degenerate limits for same-airport and very short flights.
 if(east-west<0.04){const c=(west+east)/2;west=c-0.02;east=c+0.02;}
 if(north-south<0.04){const c=(north+south)/2;south=Math.max(-limit,c-0.02);north=Math.min(limit,c+0.02);}
 return [[west,south],[east,north]];
}
// Keep major geography and suppress street/POI/transit/building labels. Use
// source-layer as well as layer ID to tolerate upstream style naming changes.
export function labelKind(layer){
 if(layer.type!=='symbol')return 'geometry';
 const id=String(layer.id||'').toLowerCase(),source=String(layer['source-layer']||'').toLowerCase();
 if(source==='place'&&/(country|state|province|city|capital|continent)/.test(id))return 'major';
 return 'hidden';
}
// Shared with the payware map: same decluttered OpenStreetMap-based styling.
export function declutterBasemap(map){
 const major=[];
 for(const layer of map.getStyle().layers||[]){
  const kind=labelKind(layer);
  if(kind==='major'){if(layer.layout?.visibility!=='none')major.push(layer.id);}
  else if(kind==='hidden'||layer.type==='fill-extrusion'||/building|housenumber|aeroway|railway|minor_road|road_minor|road_service|road_path|road_track/.test(layer.id.toLowerCase()))map.setLayoutProperty(layer.id,'visibility','none');
 }
 return major;
}
let map=null,mode=null,ready=false,latest=mapData([]),latestRows=[],generation=0,timeout=null,labels=true,camera=null,major=[],popup=null,failedMode=null,appliedLabels=null,tracking=null,followKey=null;
const $=id=>document.getElementById(id);
function status(s){$('basemapStatus').textContent=s;}
function resetCamera(){followKey=null;if(map&&ready){map.fitBounds([[-179,-65],[179,80]],{padding:24,duration:0});}}
function destroy(){generation++;clearTimeout(timeout);if(popup){popup.remove();popup=null;}if(map){map.remove();map=null;}ready=false;major=[];appliedLabels=null;followKey=null;}
function cameraState(){if(map&&ready){const c=map.getCenter();camera={center:[c.lng,c.lat],zoom:map.getZoom()};}}
function displayClassic(reason,classic){destroy();mode='classic';$('mapVector').hidden=true;$('mapClassic').hidden=false;$('majorLabels').disabled=true;$('vectorMapKey').hidden=true;status(reason||'');return classic(latestRows,tracking);}
function sync(){if(!ready||!map)return;for(const [id,data] of Object.entries(latest)){const source=map.getSource('logbook-'+id);if(source)source.setData(data);}}
function followReplay(){
 if(!ready||!map||!tracking){if(followKey!==null)map?.stop?.();followKey=null;return;}
 const frame=replayWindow(tracking.rows,tracking.position,tracking.speed,tracking.back,tracking.ahead);
 const bounds=replayBounds(frame,map.getCenter().lng);if(!bounds)return;
 const key=JSON.stringify(bounds);if(key===followKey)return;followKey=key;
 // Short eased transitions keep pace with the 150 ms replay timer.
 map.fitBounds(bounds,{padding:48,maxZoom:8,duration:140,essential:true});
}
function setLabels(){if(map&&ready&&appliedLabels!==labels){for(const id of major)map.setLayoutProperty(id,'visibility',labels?'visible':'none');appliedLabels=labels;}}
function overlay(){
 const dark=mode==='dark';
 for(const [id,data] of Object.entries(latest))map.addSource('logbook-'+id,{type:'geojson',data});
 map.addLayer({id:'logbook-routes',type:'line',source:'logbook-routes',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':dark?'#70b6ff':'#2367b4','line-width':['interpolate',['linear'],['zoom'],0,0.8,6,1.5,12,2.5],'line-opacity':dark?0.55:0.48}});
 map.addLayer({id:'logbook-recent-halo',type:'line',source:'logbook-recent',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':dark?'#111827':'#ffffff','line-width':9,'line-opacity':0.95}});
 map.addLayer({id:'logbook-recent',type:'line',source:'logbook-recent',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':dark?'#fff36b':'#b54708','line-width':5,'line-opacity':1}});
 map.addLayer({id:'logbook-airports',type:'circle',source:'logbook-airports',paint:{'circle-color':dark?'#ffc16e':'#ac5209','circle-radius':['interpolate',['linear'],['get','visits'],1,2.6,10,4.5,50,7,150,9],'circle-stroke-width':0.8,'circle-stroke-color':dark?'#17202e':'#fff','circle-opacity':0.95}});
 popup=new window.maplibregl.Popup({closeButton:false,closeOnClick:false,offset:9});
 const show=e=>{const f=e.features?.[0];if(!f)return;const c=f.geometry.coordinates.slice();while(Math.abs(e.lngLat.lng-c[0])>180)c[0]+=e.lngLat.lng>c[0]?360:-360;const node=document.createElement('div');const title=document.createElement('strong');title.textContent=f.properties.code;node.append(title,document.createElement('br'),document.createTextNode(f.properties.name||''),document.createElement('br'),document.createTextNode(`${f.properties.visits} mapped endpoints`));popup.setLngLat(c).setDOMContent(node).addTo(map);};
 map.on('mouseenter','logbook-airports',()=>{map.getCanvas().style.cursor='pointer';});map.on('mousemove','logbook-airports',show);map.on('click','logbook-airports',show);map.on('mouseleave','logbook-airports',()=>{map.getCanvas().style.cursor='';popup.remove();});
}
export function renderFlightMap(rows,classic,replay=null){
 tracking=replay;latestRows=rows;latest=mapData(rows);labels=$('majorLabels').checked;
 const requested=$('basemap').value;
 if(requested==='classic'||failedMode===requested){if(mode!=='classic')return displayClassic(requested==='classic'?'':'Vector map unavailable · classic fallback. Select another style or retry.',classic);return classic(rows,tracking);}
 if(mode===requested&&map){if(ready){map.resize();setLabels();sync();followReplay();}return Promise.resolve();}
 cameraState();destroy();mode=requested;$('vectorMapKey').classList?.toggle('light',requested==='light');$('mapVector').hidden=false;$('mapClassic').hidden=true;$('majorLabels').disabled=false;$('vectorMapKey').hidden=false;
 if(!window.maplibregl){failedMode=requested;return displayClassic('MapLibre unavailable · classic fallback. Use Retry map to reconnect.',classic);}
 const g=generation;
 const fallback=reason=>{if(g!==generation)return;failedMode=requested;Promise.resolve(displayClassic(reason,classic)).catch(e=>status(e.message));};
 try{
  map=new window.maplibregl.Map({container:$('mapVector'),style:basemapStyles[requested],center:camera?.center||[0,20],zoom:camera?.zoom??0.8,minZoom:0,maxZoom:16,pitch:0,maxPitch:0,dragRotate:false,touchPitch:false,attributionControl:true});
  map.addControl(new window.maplibregl.NavigationControl({showCompass:false}),'top-right');map.addControl(new window.maplibregl.ScaleControl({unit:'nautical'}),'bottom-left');
  status('');
  timeout=setTimeout(()=>fallback('Vector basemap timed out · classic fallback. Use Retry map to reconnect.'),15000);
  map.once('load',()=>{if(g!==generation)return;clearTimeout(timeout);try{
   major=declutterBasemap(map);
   overlay();ready=true;setLabels();sync();if(!camera&&!tracking)resetCamera();followReplay();status('');
  }catch(e){fallback('Vector map setup failed · classic fallback. '+e.message);}});
  map.on('error',e=>{if(g!==generation)return;if(ready)status('Some map tiles could not load. Flight overlays remain local; retry or switch map if needed.');else if(!map.isStyleLoaded()&&e.error?.status===404)fallback('Basemap not available · classic fallback.');});
 }catch(e){fallback('Vector map unavailable · classic fallback. '+e.message);}
 return Promise.resolve();
}
export function retryFlightMap(){failedMode=null;cameraState();destroy();mode=null;}
export function resetFlightMap(){camera=null;tracking=null;followKey=null;if(mode==='classic'){if(window.Plotly&&$('mapClassic').data)window.Plotly.relayout($('mapClassic'),{'geo.projection.scale':1,'geo.center.lat':0,'geo.center.lon':0,'geo.projection.rotation.lon':0,'geo.projection.rotation.lat':0});}else resetCamera();}
