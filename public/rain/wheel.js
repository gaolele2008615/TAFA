import {localX,localY} from './landscape.js?v=16';
// Steering value is continuous, in [-1,1]. The steering rack in Axles.cs
// still handles speed, car setup, grip, countersteer and return to centre.
export function bindWheel(node,begin) {
 const maxAngle=100,limit=v=>Math.max(-1,Math.min(1,v));
 const rotor=node.querySelector('.rotor'),meter=node.querySelector('.arc'),readout=node.querySelector('output');
 const cleanup=new Set();
 let grip=null,value=0,deg=0,returnStart=-Infinity,returnFrom=0,raf=0;
 function paint(angle){
  deg=angle;
  rotor.style.transform='rotate('+angle.toFixed(2)+'deg)';
  meter.setAttribute('stroke-dasharray',Math.abs(angle).toFixed(2)+' 360');
  meter.setAttribute('transform',angle<0?'translate(200 0) scale(-1 1)':'');
  const n=Math.round(angle);
  readout.textContent=(n<0?'−':n>0?'+':'')+Math.abs(n)+'°';
  node.setAttribute('aria-valuenow',n);
  node.setAttribute('aria-valuetext',!n?'回正':(n>0?'向右 ':'向左 ')+Math.abs(n)+' 度');
 }
 function setAngle(a){
  const angle=maxAngle*limit(a/maxAngle);
  // Keep a small centre detent. Short movements command useful lock
  // while the smooth arc never clips before the physical stop.
  const m=Math.max(0,(Math.abs(angle)-1.15)/(maxAngle-1.15));
  value=Math.sign(angle)*m*(1+.19*(1-m)*(1-m));
  paint(angle);
 }
 function settle(now){
  const t=Math.min(1,Math.max(0,(now-returnStart)/120));
  paint(returnFrom*(1-t)*(1-t)*(1+.7*t));
  raf=t<1?requestAnimationFrame(settle):0;
 }
 function release(animate){
  const id=grip?.id;
  grip=null;value=0;
  if(id!==undefined&&node.hasPointerCapture?.(id))node.releasePointerCapture(id);
  cancelAnimationFrame(raf);raf=0;
  node.classList.remove('turning');
  if(animate&&Math.abs(deg)>.1){
   returnStart=performance.now();returnFrom=deg;raf=requestAnimationFrame(settle);
  }else paint(0);
 }
 function reset(){
  release(false);for(const listener of cleanup)listener();
 }
 function down(e){
  if(grip||e.button!==0)return;
  e.preventDefault();begin();
  cancelAnimationFrame(raf);raf=0;
  const box=node.getBoundingClientRect(),radius=box.width*.44;
  if(radius<1)return;
  const cx=box.left+box.width*.5,cy=box.top+box.height*.5;
  const x=localX(e.clientX-cx,e.clientY-cy),y=localY(e.clientX-cx,e.clientY-cy);
  // Grabbing during the cosmetic return must not reapply the old lock.
  if(deg!==0)setAngle(0);
  grip={id:e.pointerId,cx,cy,radius,x,y,a:deg,heading:Math.atan2(y,x),mode:Math.hypot(x,y)<radius*.63?'slide':''};
  // Capture can be unavailable when a browser cancels a pointer during
  // a resize. Window listeners below also handle that case.
  try{node.setPointerCapture(e.pointerId)}catch{}
  node.classList.add('turning');setAngle(deg);
 }
 function move(e){
  const g=grip;
  if(!g||e.pointerId!==g.id)return;
  if(e.pointerType==='mouse'&&!(e.buttons&1)){release(true);return}
  if(e.cancelable)e.preventDefault();
  const x=localX(e.clientX-g.cx,e.clientY-g.cy),y=localY(e.clientX-g.cx,e.clientY-g.cy),dx=x-g.x,dy=y-g.y;
  if(!g.mode){
   if(dx*dx+dy*dy<1.5)return;
   const radial=dx*g.x+dy*g.y,tangent=dy*g.x-dx*g.y;
   g.mode=Math.abs(tangent)>.72*Math.abs(radial)?'turn':'slide';
  }
  if(g.mode==='slide'){
   setAngle(g.a+maxAngle*dx/(g.radius*.97));
   // After hitting the stop even a small reverse motion must reduce lock.
   if(Math.abs(deg)===maxAngle){g.a=deg;g.x=x}
   return;
  }
  // Unwrap at +/-pi. Crossing the middle cannot flip the rack to the
  // opposite stop. Resume from a new grip only when back on the rim.
  if(Math.hypot(x,y)<g.radius*.25){g.heading=null;return}
  const next=Math.atan2(y,x);
  if(g.heading!==null){
   const diff=next-g.heading;
   const delta=Math.atan2(Math.sin(diff),Math.cos(diff));
   if(Math.abs(delta)<2.18)setAngle(deg+delta*180/Math.PI);
  }
  g.heading=next;
 }
 function end(e){if(grip&&e.pointerId===grip.id)release(true)}
 node.addEventListener('pointerdown',down);
 node.addEventListener('lostpointercapture',end);
 window.addEventListener('pointermove',e=>{
  if(!grip||e.pointerId!==grip.id)return;
  const samples=e.getCoalescedEvents?.();
  if(samples?.length&&grip.mode!=='slide')for(const point of samples)move(point);
  move(e);
 },{passive:false});
 for(const event of ['pointerup','pointercancel'])window.addEventListener(event,end);
 for(const event of ['pagehide','blur','orientationchange'])window.addEventListener(event,reset);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
 window.addEventListener('resize',()=>{if(grip)reset()});
 node.addEventListener('contextmenu',e=>e.preventDefault());
 node.addEventListener('keydown',e=>{
  if(e.code==='Home'||e.code==='End'){e.preventDefault();reset()}
 });
 paint(0);
 return {get value(){return value},reset,onReset(fn){cleanup.add(fn)}};
}
