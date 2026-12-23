// Enlarge the actual SVG pie layout (not a CSS transform) so Plotly can
// re-evaluate which labels fit at the unchanged minimum font size.
export const PIE_ZOOM_LEVELS=Object.freeze([1,1.5,2,3,4,6,8,12,16,24,32]);
export function pieZoomDimensions(width,height,zoom){
 return {width:Math.max(10,Math.round(width*zoom)),height:Math.max(10,Math.round(height*zoom))};
}
export function pieZoomAnchor(scroll,point,oldSize,newSize){
 return Math.max(0,(scroll+point)*newSize/Math.max(1,oldSize)-point);
}
const controllers=new WeakMap();
function controller(el){
 const viewport=el.closest?.('.pie-viewport'),group=viewport?.closest('.pie-zoom');
 if(!group)return null;
 if(controllers.has(el))return controllers.get(el);
 const buttons=Object.fromEntries([...group.querySelectorAll('[data-pie-zoom]')].map(b=>[b.dataset.pieZoom,b]));
 const level=group.querySelector('[data-pie-level]');
 const state={index:0,latest:null,dirty:false,running:null,size:null,anchor:null};
 controllers.set(el,state);
 const dimensions=()=>{const w=viewport.offsetWidth,h=viewport.offsetHeight;return w>0&&h>0?pieZoomDimensions(w,h,PIE_ZOOM_LEVELS[state.index]):null;};
 function update(){
  buttons.out.disabled=buttons.reset.disabled=state.index===0;
  buttons.in.disabled=state.index===PIE_ZOOM_LEVELS.length-1;
  level.textContent=PIE_ZOOM_LEVELS[state.index]+'×';
 }
 // Serialize SVG redraws with analytics updates during replay. Only the
 // latest pending chart and zoom state are drawn if several requests arrive.
 async function drain(){
  while(state.dirty){
   state.dirty=false;
   const data=state.latest;if(!data)continue;
   const size=dimensions(),anchor=state.anchor;state.anchor=null;
   if(size){el.style.width=size.width+'px';el.style.height=size.height+'px';state.size=size;}
   await Plotly.react(el,data.traces,{...data.layout,...(size?{...size,autosize:false}:{})},data.config);
   if(anchor&&size){
    const a=anchor;
    viewport.scrollLeft=pieZoomAnchor(a.left,a.x,a.width,size.width);
    viewport.scrollTop=pieZoomAnchor(a.top,a.y,a.height,size.height);
   }
  }
 }
 function schedule(){
  state.dirty=true;
  if(!state.running)state.running=Promise.resolve().then(drain).finally(()=>{state.running=null;if(state.dirty)schedule().catch(console.error);});
  return state.running;
 }
 function change(index,point){
  const next=Math.min(PIE_ZOOM_LEVELS.length-1,Math.max(0,index));
  if(next===state.index)return;
  const size=state.size||dimensions();
  if(size)state.anchor={left:viewport.scrollLeft,top:viewport.scrollTop,x:point?.x??viewport.clientWidth/2,y:point?.y??viewport.clientHeight/2,...size};
  state.index=next;update();schedule().catch(console.error);
 }
 buttons.in.addEventListener('click',()=>change(state.index+1));
 buttons.out.addEventListener('click',()=>change(state.index-1));
 buttons.reset.addEventListener('click',()=>change(0));
 viewport.addEventListener('wheel',e=>{
  // Normal scrolling remains available to pan or navigate the page.
  if(!(e.ctrlKey||e.metaKey)||!e.deltaY)return;
  e.preventDefault();const rect=viewport.getBoundingClientRect();
  change(state.index+(e.deltaY<0?1:-1),{x:e.clientX-rect.left,y:e.clientY-rect.top});
 },{passive:false});
 let drag=null;
 viewport.addEventListener('pointerdown',e=>{
  if(state.index===0||!(e.button===1||e.button===0&&e.shiftKey))return;
  e.preventDefault();e.stopPropagation();viewport.setPointerCapture?.(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
  viewport.classList.add('pie-panning');
 },true);
 viewport.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  e.preventDefault();e.stopPropagation();
  viewport.scrollLeft=drag.left+drag.x-e.clientX;viewport.scrollTop=drag.top+drag.y-e.clientY;
 },true);
 const end=e=>{if(drag&&e.pointerId===drag.id){drag=null;viewport.classList.remove('pie-panning');e.stopPropagation();}};
 viewport.addEventListener('pointerup',end,true);viewport.addEventListener('pointercancel',end,true);viewport.addEventListener('lostpointercapture',end,true);
 if(typeof ResizeObserver!=='undefined'){
  const observer=new ResizeObserver(()=>{const size=dimensions();if(size&&state.latest&&(size.width!==state.size?.width||size.height!==state.size?.height))schedule().catch(console.error);});
  observer.observe(viewport);state.observer=observer;
 }
 state.render=(traces,layout,config)=>{state.latest={traces,layout,config};return schedule();};
 update();
 return state;
}
export function renderZoomablePie(el,traces,layout,config){
 const state=controller(el);
 return state?state.render(traces,layout,config):Plotly.react(el,traces,layout,config);
}
