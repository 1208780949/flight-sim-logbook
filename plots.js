import {renderZoomablePie} from './pie-zoom.js';
import {renderPaywareMap,paywareMarkerSizes} from './payware-map.js';
import {renderFlightMap,resetFlightMap,retryFlightMap,mapData,routeTouchesAirport,clickedFlightIds,createFlightMapController} from './flight-map.js';
import {formatBlock} from './block-time.js';
const $=id=>document.getElementById(id);
const plotConfig={responsive:true,displaylogo:false}, base={paper_bgcolor:"#121c29",plot_bgcolor:"#121c29",font:{color:"#e5edf6",size:11},margin:{l:8,r:8,t:6,b:8},uirevision:"logbook"};
function color(s){let n=0;for(const c of s)n=(n*31+c.charCodeAt(0))>>>0;return `hsl(${n%360},65%,55%)`;}
const pieHandlers=new WeakMap();
async function pie(id,map,airport=false,onSelect=null,labelFor=k=>k){const entries=[...map].map(([k,v])=>[k,airport?v:v.block/3600]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);const el=$(id);await renderZoomablePie(el,[{type:'pie',labels:entries.map(x=>labelFor(x[0])),values:entries.map(x=>x[1]),customdata:airport?undefined:entries.map(x=>formatBlock(x[1]*3600)),marker:{colors:entries.map(x=>color(x[0]))},hole:.36,sort:false,textinfo:'label+percent',textposition:'inside',insidetextorientation:'auto',textfont:{size:11},hovertemplate:airport?'%{label}<br>%{value:.0f} visits<br>%{percent}'+(onSelect?'<br>Click for details':'')+'<extra></extra>':'%{label}<br>%{customdata} block time<br>%{percent}'+(onSelect?'<br>Click for details':'')+'<extra></extra>'}],{...base,showlegend:false,uniformtext:{minsize:10,mode:'hide'},annotations:entries.length?[]:[{text:'No data',showarrow:false,x:.5,y:.5}]},plotConfig);
 // Plotly.react reuses its element. Attach only once and update the callback
 // after each render so replay never accumulates duplicate click listeners.
 let state=pieHandlers.get(el);if(!state&&onSelect){state={callback:null};pieHandlers.set(el,state);el.on?.('plotly_click',event=>{const p=event?.points?.[0];if(!p)return;const key=Number.isInteger(p.pointNumber)?state.keys[p.pointNumber]:state.labels.get(p.label);if(key!=null)state.callback?.(String(key));});}
 if(state){state.callback=onSelect;state.keys=entries.map(x=>x[0]);state.labels=new Map(entries.map(x=>[labelFor(x[0]),x[0]]));}
}
// Group classic traces by thickness instead of allocating one trace per route.
const classicHandlers=new WeakMap();
export async function classicMap(rows,tracking=null,options={},target='mapClassic'){
 const data=options.data||mapData(rows,options.highlight!==false),groups=new Map(),routesByIds=new Map(data.routes.features.map(f=>[f.properties.flightIds,f]));
 for(const f of data.routes.features){
  const n=f.properties.count,g=groups.get(n)||{lat:[],lon:[],customdata:[],text:[],width:f.properties.thickness};
  for(const line of f.geometry.coordinates){for(const [lon,lat] of line){g.lat.push(lat);g.lon.push(lon);g.customdata.push(f.properties.flightIds);g.text.push(n+' flight'+(n===1?'':'s'));}g.lat.push(null);g.lon.push(null);g.customdata.push(null);g.text.push('');}
  groups.set(n,g);
 }
 const traces=[...groups.values()].map((g,i)=>({type:'scattergeo',mode:'lines',lat:g.lat,lon:g.lon,customdata:g.customdata,text:g.text,line:{width:g.width,color:'#60a5fa'},opacity:.65,hovertemplate:'%{text}<extra></extra>',showlegend:i===0,name:'Flights'}));
 if(data.recent.features.length){const f=data.recent.features[0],lat=[],lon=[];for(const line of f.geometry.coordinates){for(const [x,y] of line){lat.push(y);lon.push(x);}lat.push(null);lon.push(null);}for(const [width,color,name] of [[9,'#111827',null],[5,'#fff36b','Latest flight']])traces.push({type:'scattergeo',mode:'lines',lat,lon,customdata:lat.map(()=>data.routes.features.find(r=>r.properties.routeKey===f.properties.routeKey)?.properties.flightIds||f.properties.flightIds),line:{width,color},hoverinfo:'skip',showlegend:!!name,name:name||''});}
 const hoverIndex=options.onAirport?traces.length:null;
 if(hoverIndex!==null)traces.push({type:'scattergeo',mode:'lines',lat:[],lon:[],customdata:[],line:{width:4,color:'#5fffea'},hoverinfo:'skip',showlegend:false,name:'Hovered route'});
 const points=data.airports.features;traces.push({type:'scattergeo',mode:'markers',lat:points.map(p=>p.geometry.coordinates[1]),lon:points.map(p=>p.geometry.coordinates[0]),customdata:points.map(p=>({airport:p.properties.code})),text:points.map(p=>p.properties.code+' · '+p.properties.name+' · '+p.properties.visits+' mapped endpoints'),hoverinfo:'text',marker:{size:points.map(p=>Math.min(10,3+Math.sqrt(p.properties.visits))),color:'#f4b96b'},name:'Airports'});
 const el=$(target);await Plotly.react(el,traces,{...base,uirevision:target,showlegend:true,legend:{orientation:'h'},geo:{projection:{type:'natural earth'},showland:true,showocean:true,showcountries:true,showlakes:true,landcolor:'#233348',oceancolor:'#0b1420',lakecolor:'#0b1420',countrycolor:'#43546b',coastlinecolor:'#52647b',bgcolor:'#121c29'}},plotConfig);
 let handler=classicHandlers.get(el);
 if(!handler){
  handler={callback:null,airport:null,hoverIndex:null,hovered:null,hoveredAirport:null,routes:new Map()};classicHandlers.set(el,handler);
  el.on?.('plotly_click',e=>{const airport=e.points?.find(p=>p.customdata?.airport&&p.customdata.airport!=='Unknown');if(airport&&handler.airport){handler.airport(airport.customdata.airport);return;}const ids=clickedFlightIds(e.points?.filter(p=>typeof p.customdata==='string').map(p=>({properties:{flightIds:p.customdata}})));if(ids.length)handler.callback?.(ids);});
  const hover=(key=null,airport=null)=>{
   if(handler.hoverIndex===null||(handler.hovered===key&&handler.hoveredAirport===airport))return;
   handler.hovered=key;handler.hoveredAirport=airport;
   const routes=airport?[...handler.routes.values()].filter(f=>routeTouchesAirport(f,airport)):[handler.routes.get(key)].filter(Boolean),lat=[],lon=[],ids=[];
   for(const f of routes)for(const line of f.geometry.coordinates){for(const [x,y] of line){lat.push(y);lon.push(x);ids.push(f.properties.flightIds);}lat.push(null);lon.push(null);ids.push(null);}
   Plotly.restyle(el,{lat:[lat],lon:[lon],customdata:[ids],'line.width':airport?4:routes.length?routes[0].properties.thickness+3:4},[handler.hoverIndex]);
  };
  el.on?.('plotly_hover',e=>{const airport=e.points?.find(p=>p.customdata?.airport&&p.customdata.airport!=='Unknown');if(airport&&handler.airport)hover(null,airport.customdata.airport);else hover(e.points?.find(p=>typeof p.customdata==='string')?.customdata??null);});
  el.on?.('plotly_unhover',()=>hover(null));
 }
 handler.callback=options.onFlight;handler.airport=options.onAirport;handler.hoverIndex=hoverIndex;handler.hovered=null;handler.hoveredAirport=null;handler.routes=routesByIds;
}
function mapPlot(rows,replay=null,options={}){return renderFlightMap(rows,classicMap,replay,options);}
const detailMap=createFlightMapController({mapVector:'detailMapVector',mapClassic:'detailMapClassic',basemapStatus:'detailMapStatus',basemap:'detailBasemap',majorLabels:'detailLabels',vectorMapKey:'detailMapKey'},true);
export function detailMapPlot(rows,onFlight){return detailMap.render(rows,(r,t,o)=>classicMap(r,t,o,'detailMapClassic'),null,{highlight:false,onFlight});}
export const resetDetailMap=detailMap.reset,retryDetailMap=detailMap.retry;
export function disposeDetailMap(){detailMap.dispose();const el=$('detailMapClassic');if(window.Plotly&&el.data)Plotly.purge(el);classicHandlers.delete(el);}
export {pie,mapPlot,resetFlightMap,retryFlightMap};

const chartLayout={...base,margin:{l:72,r:20,t:12,b:60},hovermode:'closest',xaxis:{title:'Flight number (chronological)',gridcolor:'#29384a',zerolinecolor:'#43546b'},yaxis:{gridcolor:'#29384a',zerolinecolor:'#43546b'},legend:{orientation:'h',y:-.22},showlegend:true};
const emptyNote=text=>[{text,showarrow:false,x:.5,y:.5,xref:'paper',yref:'paper'}];
export function cumulativePlot(id,series,position){
 const end=Math.max(0,Math.min(position,series.x.length-1)),x=series.x.slice(0,end+1);
 const traces=series.groups.map(g=>({type:'scattergl',mode:'lines',name:g.name,x,y:g.seconds.slice(0,end+1).map(s=>s/3600),customdata:g.seconds.slice(0,end+1).map(formatBlock),line:{color:color(g.name),width:2},hovertemplate:'%{fullData.name}<br>Flight %{x}<br>%{customdata} cumulative block time (H:MM)<extra></extra>'}));
 // Stable axes prevent the chart jumping while the history plays. Legend selections survive updates.
 return Plotly.react($(id),traces,{...chartLayout,margin:{l:72,r:20,t:12,b:58},legend:{orientation:'v',x:1.02,y:1},xaxis:{...chartLayout.xaxis,range:[0,Math.max(1,series.x.length-1)]},yaxis:{...chartLayout.yaxis,title:'Cumulative block hours',range:[0,Math.max(1,...series.groups.map(g=>g.total/3600))*1.04]},annotations:series.groups.length?[]:emptyNote('No flights')},plotConfig);
}
const landingHandlers=new WeakMap();
export async function landingTrendPlot(series,window,show,onSelect=null){
 const traces=[{type:'scattergl',mode:'markers',name:'Recorded landing rate',x:series.x,y:series.rates,customdata:series.ids,marker:{size:5,color:'#60a5fa',opacity:.65},hovertemplate:'Flight %{x}<br>Landing rate %{y:.2f} FPM'+(onSelect?'<br>Click for flight details':'')+'<extra></extra>'}];
 if(show)traces.push({type:'scatter',mode:'lines',name:`${window}-flight running average`,x:series.x,y:series.average,customdata:series.counts,line:{color:'#f4b96b',width:2},connectgaps:false,hovertemplate:'Flight %{x}<br>Average %{y:.2f} FPM<br>%{customdata} recorded rates in window<extra></extra>'});
 const el=$('landingTrend');await Plotly.react(el,traces,{...chartLayout,yaxis:{...chartLayout.yaxis,title:'Landing rate (FPM)',range:[-300,0],autorange:false},annotations:series.rates.some(v=>v!==null)?[]:emptyNote('No recorded landing rates')},plotConfig);
 // One listener per chart. The point carries the immutable flight ID; never
 // infer a flight from its rate or ordinal, which can change after edits.
 let state=landingHandlers.get(el);
 if(!state&&onSelect){
  state={callback:null};landingHandlers.set(el,state);
  el.on?.('plotly_click',event=>{
   const ids=new Set((event?.points||[]).filter(p=>p.curveNumber===0&&typeof p.customdata==='string'&&p.customdata).map(p=>p.customdata));
   if(ids.size)state.callback?.([...ids]);
  });
 }
 if(state)state.callback=onSelect;
}
export function landingBar(id,groups){
 const valid=groups.filter(g=>g.average!==null),labels=valid.map(g=>g.name);$(id).style.height=`${Math.max(310,valid.length*24+75)}px`;
 return Plotly.react($(id),[{type:'bar',orientation:'h',y:labels,x:valid.map(g=>g.average),customdata:valid.map(g=>[g.rates,g.flights]),marker:{color:labels.map(color)},hovertemplate:'%{y}<br>Average %{x:.2f} FPM<br>%{customdata[0]} recorded rates / %{customdata[1]} flights<extra></extra>'}],{...chartLayout,margin:{l:125,r:22,t:10,b:45},showlegend:false,xaxis:{...chartLayout.xaxis,title:'Average landing rate (FPM)'},yaxis:{...chartLayout.yaxis,autorange:'reversed',automargin:true,type:'category'},annotations:valid.length?[]:emptyNote('No recorded landing rates')},plotConfig);
}

// Separate lightweight geographic map; no change to the animated aircraft map.
// Scattergeo markers are screen-space pixels by default. Rescale their diameters
// with the geographic projection scale, without resetting the user's viewport.
const paywareMapStates=new WeakMap();
function projectionScale(gd){const v=gd._fullLayout?.geo?.projection?.scale;return Number.isFinite(v)&&v>0?v:1;}
function rescalePayware(gd,state,scale){
 if(paywareMapStates.get(gd)!==state||scale===state.scale)return;
 state.scale=scale;
 return Plotly.restyle(gd,{'marker.size':paywareMarkerSizes(state.costs,state.pendingCount,scale)},[0,1]);
}
async function classicPaywarePlot(points,pending=[]){
 const gd=$('paywareMapClassic'),previous=paywareMapStates.get(gd),scale=projectionScale(gd);
 const state={costs:points.map(p=>p.costPerFlight),pendingCount:pending.length,scale,handler:previous?.handler};
 paywareMapStates.set(gd,state);
 const [completedSizes,pendingSizes]=paywareMarkerSizes(state.costs,state.pendingCount,scale);
 await Plotly.react(gd,[{type:'scattergeo',mode:'markers',lat:points.map(p=>p.lat),lon:points.map(p=>p.lon),text:points.map(p=>p.hover),hovertemplate:'%{text}<extra></extra>',marker:{size:completedSizes,sizemode:'diameter',color:'#f4b96b',opacity:.8,line:{width:0.2,color:'#ffdeb0'}}},{type:'scattergeo',mode:'markers',lat:pending.map(p=>p.lat),lon:pending.map(p=>p.lon),text:pending.map(p=>p.hover),hovertemplate:'%{text}<extra></extra>',marker:{size:pendingSizes,symbol:'circle-open',color:'#70b5f5',line:{width:0.2}}}],{...base,showlegend:false,uirevision:'payware-map',geo:{projection:{type:'natural earth'},showland:true,showocean:true,showcountries:true,showlakes:true,landcolor:'#233348',oceancolor:'#0b1420',lakecolor:'#0b1420',countrycolor:'#43546b',coastlinecolor:'#52647b',bgcolor:'#121c29'},annotations:points.length||pending.length?[]:emptyNote('No mapped payware airports')},plotConfig);
 if(paywareMapStates.get(gd)!==state)return;
 if(!state.handler&&typeof gd.on==='function'){
  state.handler=()=>{const current=paywareMapStates.get(gd);if(current)Promise.resolve(rescalePayware(gd,current,projectionScale(gd))).catch(()=>{});};
  gd.on('plotly_relayout',state.handler);
 }
 return rescalePayware(gd,state,projectionScale(gd));
}

export function paywarePlot(points,pending=[]){return renderPaywareMap(points,pending,classicPaywarePlot);}
