import {renderPaywareMap,paywareMarkerSizes} from './payware-map.js';
import {renderFlightMap,resetFlightMap,retryFlightMap} from './flight-map.js';
import {formatBlock} from './block-time.js';
const $=id=>document.getElementById(id);
const plotConfig={responsive:true,displaylogo:false}, base={paper_bgcolor:"#121c29",plot_bgcolor:"#121c29",font:{color:"#e5edf6",size:11},margin:{l:8,r:8,t:6,b:8},uirevision:"logbook"};
function color(s){let n=0;for(const c of s)n=(n*31+c.charCodeAt(0))>>>0;return `hsl(${n%360},65%,55%)`;}
function pie(id,map,airport=false){const entries=[...map].map(([k,v])=>[k,airport?v:v.block/3600]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);return Plotly.react($(id),[{type:'pie',labels:entries.map(x=>x[0]),values:entries.map(x=>x[1]),customdata:airport?undefined:entries.map(x=>formatBlock(x[1]*3600)),marker:{colors:entries.map(x=>color(x[0]))},hole:.36,sort:false,textinfo:'label+percent',textposition:'inside',hovertemplate:airport?'%{label}<br>%{value:.0f} visits<br>%{percent}<extra></extra>':'%{label}<br>%{customdata} block time<br>%{percent}<extra></extra>'}],{...base,showlegend:false,uniformtext:{minsize:10,mode:'hide'},annotations:entries.length?[]:[{text:'No data',showarrow:false,x:.5,y:.5}]},plotConfig);}
export function classicMap(rows,tracking=null){const lat=[],lon=[],text=[],points=new Map();const last=[...rows].reverse().find(f=>f.mappable&&f.route_lats?.length>=2);for(const f of rows){if(!f.mappable)continue;for(let i=0;i<f.route_lats.length;i++){lat.push(f.route_lats[i]);lon.push(f.route_lons[i]);}lat.push(null);lon.push(null);for(const [code,name,x,y] of [[f.visit_departure_icao,f.origin_name,f.origin_lat,f.origin_lon],[f.visit_arrival_icao,f.destination_name,f.destination_lat,f.destination_lon]]){if(x==null||y==null)continue;const key=JSON.stringify([code,x,y]);const p=points.get(key)||{code,name,x,y,n:0};p.n++;points.set(key,p);}}const a=[...points.values()];return Plotly.react($('mapClassic'),[{type:'scattergeo',mode:'lines',lat,lon,line:{width:1,color:'#60a5fa'},opacity:.55,hoverinfo:'skip',name:'Flights'},{type:'scattergeo',mode:'lines',lat:last?.route_lats||[],lon:last?.route_lons||[],line:{width:9,color:'#111827'},hoverinfo:'skip',showlegend:false},{type:'scattergeo',mode:'lines',lat:last?.route_lats||[],lon:last?.route_lons||[],line:{width:5,color:'#fff36b'},hoverinfo:'skip',name:'Latest flight'},{type:'scattergeo',mode:'markers',lat:a.map(p=>p.x),lon:a.map(p=>p.y),text:a.map(p=>`${p.code||'Unknown'} · ${p.name||''} · ${p.n} mapped endpoints`),hoverinfo:'text',marker:{size:a.map(p=>Math.min(10,3+Math.sqrt(p.n))),color:'#f4b96b'},name:'Airports'}],{...base,showlegend:true,legend:{orientation:'h'},geo:{projection:{type:'natural earth'},showland:true,showocean:true,showcountries:true,showlakes:true,landcolor:'#233348',oceancolor:'#0b1420',lakecolor:'#0b1420',countrycolor:'#43546b',coastlinecolor:'#52647b',bgcolor:'#121c29'}},plotConfig);}

function mapPlot(rows,replay=null){return renderFlightMap(rows,classicMap,replay);}
export {pie,mapPlot,resetFlightMap,retryFlightMap};

const chartLayout={...base,margin:{l:72,r:20,t:12,b:60},hovermode:'closest',xaxis:{title:'Flight number (chronological)',gridcolor:'#29384a',zerolinecolor:'#43546b'},yaxis:{gridcolor:'#29384a',zerolinecolor:'#43546b'},legend:{orientation:'h',y:-.22},showlegend:true};
const emptyNote=text=>[{text,showarrow:false,x:.5,y:.5,xref:'paper',yref:'paper'}];
export function cumulativePlot(id,series,position){
 const end=Math.max(0,Math.min(position,series.x.length-1)),x=series.x.slice(0,end+1);
 const traces=series.groups.map(g=>({type:'scattergl',mode:'lines',name:g.name,x,y:g.seconds.slice(0,end+1).map(s=>s/3600),customdata:g.seconds.slice(0,end+1).map(formatBlock),line:{color:color(g.name),width:2},hovertemplate:'%{fullData.name}<br>Flight %{x}<br>%{customdata} cumulative block time (H:MM)<extra></extra>'}));
 // Stable axes prevent the chart jumping while the history plays. Legend selections survive updates.
 return Plotly.react($(id),traces,{...chartLayout,margin:{l:72,r:20,t:12,b:58},legend:{orientation:'v',x:1.02,y:1},xaxis:{...chartLayout.xaxis,range:[0,Math.max(1,series.x.length-1)]},yaxis:{...chartLayout.yaxis,title:'Cumulative block hours',range:[0,Math.max(1,...series.groups.map(g=>g.total/3600))*1.04]},annotations:series.groups.length?[]:emptyNote('No flights')},plotConfig);
}
export function landingTrendPlot(series,window,show){
 const traces=[{type:'scattergl',mode:'markers',name:'Recorded landing rate',x:series.x,y:series.rates,marker:{size:5,color:'#60a5fa',opacity:.65},hovertemplate:'Flight %{x}<br>Landing rate %{y:.2f}<extra></extra>'}];
 if(show)traces.push({type:'scatter',mode:'lines',name:`${window}-flight running average`,x:series.x,y:series.average,customdata:series.counts,line:{color:'#f4b96b',width:2},connectgaps:false,hovertemplate:'Flight %{x}<br>Average %{y:.2f}<br>%{customdata} recorded rates in window<extra></extra>'});
 return Plotly.react($('landingTrend'),traces,{...chartLayout,yaxis:{...chartLayout.yaxis,title:'Landing rate (signed raw value)'},annotations:series.rates.some(v=>v!==null)?[]:emptyNote('No recorded landing rates')},plotConfig);
}
export function landingBar(id,groups){
 const valid=groups.filter(g=>g.average!==null),labels=valid.map(g=>g.name);$(id).style.height=`${Math.max(310,valid.length*24+75)}px`;
 return Plotly.react($(id),[{type:'bar',orientation:'h',y:labels,x:valid.map(g=>g.average),customdata:valid.map(g=>[g.rates,g.flights]),marker:{color:labels.map(color)},hovertemplate:'%{y}<br>Average %{x:.2f}<br>%{customdata[0]} recorded rates / %{customdata[1]} flights<extra></extra>'}],{...chartLayout,margin:{l:125,r:22,t:10,b:45},showlegend:false,xaxis:{...chartLayout.xaxis,title:'Average landing rate (signed raw value)'},yaxis:{...chartLayout.yaxis,autorange:'reversed',automargin:true,type:'category'},annotations:valid.length?[]:emptyNote('No recorded landing rates')},plotConfig);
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
