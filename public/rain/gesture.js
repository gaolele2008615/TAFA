import {localX,localY} from './landscape.js?v=16';
// A pair controls distance only. Dropping back to one pointer keeps
// the survivor's current position, so the camera never jumps on lift.
export function orbit(canvas,active,drag,zoom){
 const fingers=new Map();
 function reset(){fingers.clear()}
 function span(){
  const [a,b]=fingers.values();
  return Math.max(16,Math.hypot(a.x-b.x,a.y-b.y))
 }
 canvas.addEventListener('pointerdown',e=>{
  if(!active()||fingers.size>1||(e.pointerType==='mouse'&&e.button!==0))return;
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  try{canvas.setPointerCapture(e.pointerId)}catch{}
 });
 canvas.addEventListener('pointermove',e=>{
  if(!active()){reset();return}
  const p=fingers.get(e.pointerId);if(!p)return;
  const two=fingers.size===2,before=two?span():0;
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  p.x=e.clientX;p.y=e.clientY;
  if(two)zoom(Math.log(before/span()));
  else drag(localX(dx,dy),localY(dx,dy))
 });
 for(const name of ['pointercancel','pointerup','lostpointercapture'])canvas.addEventListener(name,e=>fingers.delete(e.pointerId));
 addEventListener('resize',reset);addEventListener('blur',reset);addEventListener('pagehide',reset);
 document.addEventListener('visibilitychange',reset);
 return reset;
}
