// Coordinates are station z and offset x in the road frame (m, s, kg).
// Half width excludes mirrors. Mass and yaw radius squared follow Chassis.cs.
// A chamfer at each corner keeps a wheel-arch brush distinct from a T-bone.
const fleet=[
 [4.340,.937,1290,1.42,.225,.165],
 [4.997,.9815,1980,1.94,.327,.181],
 [4.542,.926,1520,1.36,.323,.235],
 [4.997,.9815,2205,2.17,.327,.181],
 [4.553,.926,1595,1.39,.323,.235],
 [4.542,.926,1180,1.36,.323,.235],
 [4.062,.891,1090,1.18,.267,.198],
 [4.588,.927,1565,1.67,.255,.181],
 [4.994,.980,1930,1.99,.305,.188]
];
export const carCount=fleet.length;
export const seatCount=6;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const blankWear=()=>[0,0,0,0];
export function newWear(previous,incoming){
 if(!Array.isArray(incoming)||incoming.length!==4)return previous;
 // Most position packets repeat the last damage. Reuse the immutable
 // values until at least one of the packed 8-bit levels increases.
 let next=previous;
 for(let i=0;i<4;i++){
  const value=incoming[i],old=previous[i];
  if(!Number.isInteger(value)||value<0||value>0xffffff)return previous;
  if(value===old)continue;
  const merged=Math.max(old&255,value&255)|Math.max(old&0xff00,value&0xff00)|Math.max(old&0xff0000,value&0xff0000);
  if(merged===old)continue;
  if(next===previous)next=previous.slice();
  next[i]=merged;
 }
 return next;
}
export function motion(p){
 const d=p.d,c=Math.cos(d[2]),s=Math.sin(d[2]);
 if(p.flow)return p.flow;
 let vz=d[3]*c,vx=d[3]*s;
 const old=p.prev,dt=old?(p.stamp-old.stamp)*.001:0;
 if(dt>.025&&dt<.20){
  const z=(d[0]-old.d[0])/dt,x=(d[1]-old.d[1])/dt;
  if(Math.hypot(z-vz,x-vx)<Math.max(2.5,.55*Math.abs(d[3]))){vz=.32*vz+.68*z;vx=.32*vx+.68*x}
 }
 return [vz,vx,0];
}
function sample(p,now){
 const [len,width,mass,I,cut,side]=fleet[p.car];
 const [vz,vx,omega]=motion(p),dt=clamp((now-(p.at??p.stamp))*.001,0,.165);
 const ang=p.d[2]+dt*omega;
 return {z:p.d[0]+vz*dt,x:p.d[1]+vx*dt,vz,vx,omega,c:Math.cos(ang),s:Math.sin(ang),
  l:len*.5-.032,w:width-.017,cut,side,im:1/mass,ii:1/(mass*I)};
}
function extent(b,z,x){
 const f=Math.abs(z*b.c+x*b.s),u=Math.abs(x*b.c-z*b.s);
 return b.l*f+b.w*u-Math.min(f*b.cut,u*b.side);
}
// World-space support segment on the plane facing the other car. Return
// its range on the common tangent so a wall-wide impact has no false torque.
function span(b,nz,nx,tz,tx,sign,centre){
 let lo=Infinity,hi=-Infinity;
 const f=(nz*b.c+nx*b.s)*sign,u=(nx*b.c-nz*b.s)*sign;
 const tzLocal=tz*b.c+tx*b.s,txLocal=tx*b.c-tz*b.s;
 const plane=extent(b,nz,nx)-.012;
 function add(z,x){
  if(z*f+x*u<plane)return;
  const t=centre+z*tzLocal+x*txLocal;
  lo=Math.min(lo,t);hi=Math.max(hi,t);
 }
 for(const z of [-1,1])for(const x of [-1,1]){
  add(b.l*z,(b.w-b.side)*x);add((b.l-b.cut)*z,b.w*x);
 }
 return [lo,hi];
}
// Swept separating axes. Intersect the overlap intervals of both bevelled
// boxes, retaining the entry normal even when a car has crossed the other.
function sweep(a,b,window,priorZ,priorX){
 const z=a.z-b.z,x=a.x-b.x,vz=a.vz-b.vz,vx=a.vx-b.vx;
 if(Math.hypot(z,x)>5.42+window*Math.hypot(vz,vx))return;
 let enter=-Infinity,leave=0,nz=0,nx=0,best=Infinity,bz=0,bx=0;
 function axis(az,ax){
  const r=extent(a,az,ax)+extent(b,az,ax);
  const d=z*az+x*ax,v=vz*az+vx*ax;
  const start=d-v*window,dist=r-Math.abs(start);
  if(dist<best){best=dist;bz=az*(start<0?-1:1);bx=ax*(start<0?-1:1)}
  if(Math.abs(v)<1e-7)return Math.abs(d)<=r;
  const on=(-r-d)/v,off=(r-d)/v,first=Math.min(on,off);
  if(first>enter){
   enter=first;const sign=v<0?1:-1;nz=az*sign;nx=ax*sign;
  }
  leave=Math.min(leave,Math.max(on,off));
  return enter<=leave+1e-6&&leave>=-window-.00001;
 }
 for(const body of [a,b]){
  const b=body,len=Math.hypot(b.side,b.cut);
  if(!axis(b.c,b.s)||!axis(-b.s,b.c))return;
  for(const k of [-1,1]){
   if(!axis((b.side*b.c-k*b.cut*b.s)/len,(b.side*b.s+k*b.cut*b.c)/len))return;
  }
 }
 if(enter>1e-6)return;
 if(enter<-window){
  nz=bz;nx=bx;enter=-window;
  // When both samples begin inside the contact, the shortest exit can
  // flip from the bumper to a door before the first impulse is applied.
  // Preserve a centered, aligned push only while the same ends still face
  // one another. A fresh entry or a real sideways offset uses the SAT axis.
  const alongA=priorZ*a.c+priorX*a.s,alongB=priorZ*b.c+priorX*b.s;
  if(alongA*alongB>.985 && Math.abs(nz*priorZ+nx*priorX)<.8 &&
     z*priorZ+x*priorX>0 && Math.abs(x*priorZ-z*priorX)<Math.min(a.w,b.w)){
   nz=priorZ;nx=priorX;
  }
 }
 const depth=extent(a,nz,nx)+extent(b,nz,nx)-z*nz-x*nx;
 if(depth<-.0001)return;
 const tz=-nx,tx=nz;
 const separation=((z+vz*enter)*tz+(x+vx*enter)*tx);
 const A=span(a,nz,nx,tz,tx,-1,separation),B=span(b,nz,nx,tz,tx,1,0);
 const hit=(Math.max(A[0],B[0])+Math.min(A[1],B[1]))*.5;
 function lever(body,sign,arm){
  const plane=extent(body,nz,nx)*sign;
  const z=nz*plane+tz*arm,x=nx*plane+tx*arm;
  return {z,x,n:z*nx-x*nz,t:z*tx-x*tz,front:z*body.c+x*body.s,side:x*body.c-z*body.s};
 }
 return {nz,nx,tz,tx,depth,ra:lever(a,-1,hit-separation),rb:lever(b,1,hit)};
}
export function contact(first,second,now,history,period=0){
 if(!first.stamp||!second.stamp||Math.min(first.stamp,second.stamp)<now-440||first.finish||second.finish)return;
 // Keep the first six pair keys stable across a four-seat worker handoff.
 const lo=Math.min(first.id,second.id),hi=Math.max(first.id,second.id);
 const key=hi<4?4*lo+hi:seatCount*hi+lo;
 let pair=history.get(key);if(!pair)history.set(key,pair={at:now-58,hit:-Infinity,solid:false});
 const gap=now-pair.at,window=clamp(gap*.001,0,.155);
 pair.at=now;
 const a=sample(first,now),b=sample(second,now);
 // For a circular cruise use the nearest image of the other car. Keep the
 // actual reported positions unmodified for camera and sequence tracking.
 if(period)b.z+=Math.round((a.z-b.z)/period)*period;
 // Either socket can report a pose first. Store the contact normal in
 // seat order, even when another impulse is suppressed by the cooldown.
 const order=first.id<second.id?1:-1;
 // The room can withhold updates for 450 ms while an impulse awaits an
 // acknowledgement. Remember its direction, not a longer sweep window.
 const keep=gap>=0&&(gap<=155||now-pair.hit<455)?order:0;
 const patch=sweep(a,b,window,keep*(pair.nz||0),keep*(pair.nx||0));
 if(!patch){pair.solid=false;pair.nz=pair.nx=0;return}
 const {nz,nx,tz,tx,ra,rb,depth}=patch;
 pair.nz=order*nz;pair.nx=order*nx;
 const vz=a.vz-b.vz,vx=a.vx-b.vx;
 const closing=-(nz*vz+nx*vx+ra.n*a.omega-rb.n*b.omega);
 const rub=vz*tz+vx*tx+ra.t*a.omega-rb.t*b.omega;
 if(closing<-.14||closing<=.13&&depth<.031)return;
 // Messages from both sockets can describe the same contact. Until both
 // have acted on the impulse, resist interpenetration without re-damaging.
 const age=now-pair.hit;
 if(age<108||age<253&&closing>3&&depth>.04)return;
 const sustained=pair.solid&&age<455;
 pair.solid=true;pair.hit=now;
 const inv=a.im+b.im;
 const restitution=sustained?0:.068+.195*Math.exp(-Math.max(0,closing)*.195);
 const k=inv+ra.n*ra.n*a.ii+rb.n*rb.n*b.ii;
 const kt=inv+ra.t*ra.t*a.ii+rb.t*rb.t*b.ii;
 const impulse=Math.max(0,closing)*(1+restitution)/k;
 const friction=clamp(-rub/kt,-.285*impulse,.285*impulse);
 const speed=Math.min(104,Math.max(0,closing));
 function payload(sign,b,r){
  const spin=sign*(impulse*r.n+friction*r.t)*b.ii;
  return [nz*sign,nx*sign,r.front,sustained?0:speed,clamp(depth,0,7.8),
   impulse*b.im,friction*b.im,clamp(spin,-3.9,3.9),r.side,b.im/inv,Math.min(60,Math.abs(rub))];
 }
 return [payload(1,a,ra),payload(-1,b,rb)];
}

// Reserve a shoulder-safe slot only once the incoming driver's scene is
// ready. Check the moving corridor of every seat (including other recent
// reservations), using the same nearest image as the collision solver.
export function cruiseSlot(room,guest,now,half,loop){
 const drivers=[...room.players.values()].filter(q=>q!==guest&&q.ws&&q.ready);
 const recent=q=>!!q.stamp&&now-q.stamp<950;
 const live=q=>recent(q)&&!q.review;
 const host=room.players.get(room.host);
 const guide=drivers.includes(host)&&live(host)?host:drivers.find(live)||drivers.find(recent);
 if(!guide)return;
 const wrap=z=>z-3000*Math.round(z/3000);
 const dir=Math.cos(guide.d[2])<0?-1:1;
 const inner=Math.min(1.8,half*.48),outer=half-1.28;
 const lane=clamp(guide.d[1]*dir,.9,outer);
 const offsets=[lane,inner,outer];
 const cars=drivers.map(q=>({z:q.d[0],x:q.d[1],v:recent(q)?motion(q):[0,0]}));
 // In units of the required clearance ellipse, find each car's nearest
 // approach between now and the end of the arrival grace period.
 function clear(z,x){
  for(const q of cars){
   const dz=(loop?wrap(q.z-z):q.z-z)/8,dx=(q.x-x)/3;
   const vz=q.v[0]/8,vx=q.v[1]/3;
   const t=clamp(-(dz*vz+dx*vx)/Math.max(1e-8,vz*vz+vx*vx),0,1.8);
   if((dz+vz*t)**2+(dx+vx*t)**2<1)return false;
  }
  return true;
 }
 // Prefer joining from behind. The open stages have a turnaround at
 // either end; near one of those, use the next clear stretch ahead.
 // Five moving seats may occupy the whole nearby corridor on a narrow
 // road. Extend the search only if both nearby directions are obstructed.
 for(const [start,end] of [[14,146],[157,1070]]){
  for(const behind of [1,-1])for(let gap=start;gap<=end;gap+=11){
   let z=guide.d[0]-dir*behind*gap;
   if(loop)z-=3000*Math.floor(z/3000);
   else if(z<5||z>2995)continue;
   for(const offset of offsets)if(clear(z,offset*dir))return [z,offset*dir,dir<0?Math.PI:0];
  }
 }
}
