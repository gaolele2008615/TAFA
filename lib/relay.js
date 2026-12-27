// Move an active room only if a new socket actually lands on a different
// function instance. The regional cache holds a single short-lived private
// checkpoint. Position messages and collisions never depend on cache I/O.
import {randomBytes,createHmac,timingSafeEqual} from 'node:crypto';
import {packSlides,resumeSlides} from './tandem.js';
import {ticketHash,validRoster,seatLimit,modernRoom,requires17,roomMode} from './resume.js';
import {seatCount} from './contacts.js';
const nonce=()=>randomBytes(24).toString('hex');
const valid=s=>typeof s==='string'&&/^[0-9a-f]{48}$/.test(s);
const prefix='rainline:14:move:';
// One private key per staged transfer. Only the two server workers have
// it. Browsers can deliver the final totals but cannot author them.
const proof=(key,data)=>createHmac('sha256',key).update(data).digest();
function verified(key,m){
 if(typeof m.slides!=='string'||typeof m.mac!=='string')return false;
 const mac=Buffer.from(m.mac,'base64url'),expected=proof(key,m.slides);
 return mac.length===expected.length&&timingSafeEqual(mac,expected);
}
const bounded=async promise=>{
 let timer;
 try{
  return await Promise.race([promise,new Promise(resolve=>{
   timer=setTimeout(()=>resolve(null),1800);timer.unref?.();
  })]);
 }catch{return null}finally{clearTimeout(timer)}
};
const active=r=>[...r.players.values()].filter(p=>p.ws);
const open=w=>w?.readyState===1;
export function roomRelay({rooms,clock,cache,send,broadcast,update,renew,maxRooms,compatible,maps,cars}){
 const node=nonce(),waiting=new Map(),imports=new Map();
 const confirm=(ws,t,id)=>send(ws,{t,id});
 function deny(ws){send(ws,{t:'error',code:'missing'})}
 function reject(ws){if(ws.route)deny(ws)}
 function forget(ws){
  if(ws.route){waiting.delete(ws.route.ref);ws.route=null}
 }
 function invite(ws,m){
  if(!cache||!m.swap||!m.token||m.group!==1||rooms.size>=maxRooms||m.target&&m.target!==node)return false;
  const ref=nonce();
  // An unverified arrival can only reserve its own empty socket. No room
  // data is sent until the original authority has proved all memberships.
  ws.route={ref,code:m.code,key:ticketHash(m.token),start:clock()};
  waiting.set(ref,ws);send(ws,{t:'candidate',to:node,ref,maps,cars,seats:seatCount,edition:ws.edition===16?16:17});return true;
 }
 function abort(r){
  const move=r.move;if(!move)return;
  r.move=null;r.nextTry=clock()+1500;
  broadcast(r,{t:'cancelMove',to:move.to});
 }
 function eligible(r){
  return active(r).every(p=>open(p.ws)&&p.ws.group&&p.pending.length===0);
 }
 function nominate(r,p,m){
  if(!cache||!p.ws?.group||!valid(m.to)||!valid(m.ref)||m.to===node)return;
  // V16 browsers can only echo edition 16, even to another V17 worker.
  // They cannot initiate a downgrade: any V17-only peer must also approve
  // that destination, and legacy workers cannot import the v3 image.
  const modernTarget=m.edition===17||p.edition===16&&m.edition===16;
  if((requires17(r)?!modernTarget:modernRoom(r)&&![16,17].includes(m.edition))||
     [...r.players.keys()].some(id=>id>=seatLimit(m.seats))){send(p.ws,{t:'cancelMove',to:m.to});return}
  let mv=r.move;
  if(!mv){
   if(clock()<(r.nextTry||0)||!eligible(r)){send(p.ws,{t:'cancelMove',to:m.to});return}
   mv=r.move={to:m.to,id:nonce(),grant:nonce(),refs:new Map(),ready:new Set(),expires:clock()+11500};
   broadcast(r,{t:'gather',to:m.to});
  }
  if(mv.to!==m.to){send(p.ws,{t:'gather',to:mv.to});return}
  if(mv.saved)return;
  mv.refs.set(p.id,m.ref);
  if(active(r).every(v=>mv.refs.has(v.id)))stage(r,mv).catch(()=>{if(r.move===mv)abort(r)});
 }
 async function stage(r,mv){
  // The source remains authoritative until *every* driver confirms the
  // staged copy. A membership, settings, race or collision change aborts it.
  const now=clock();mv.saved=now;
  if(r.kind==='tandem')mv.slideKey=nonce();
  const image={slideKey:mv.slideKey,v:requires17(r)?3:modernRoom(r)?2:1,to:mv.to,seal:ticketHash(mv.grant),saved:now,
   room:{...roomMode(r),code:r.code,at:r.at,host:r.host,used:r.used,round:r.round,night:r.night,course:r.course,rain:r.rain,phase:r.phase},
   players:[...r.players.values()].map(p=>({
    id:p.id,name:p.name,nameAt:p.nameAt,seats:p.seats,key:p.key,ref:mv.refs.get(p.id)||null,
    ready:p.ready,loaded:p.loaded,mask:p.mask,progress:p.progress,protectedUntil:p.protectedUntil,
    review:p.review,merge:p.merge,spawn:p.spawn,best:p.best,statAt:p.statAt,visibleAfter:p.visibleAfter,
    signal:p.signal,repairAt:p.repairAt,car:p.car,cars:p.cars,edition:p.edition,maps:p.maps,style:p.style,slide:p.slide&&{...p.slide},lights:p.lights,finish:p.finish,sequence:p.sequence,
    d:p.d,at:p.at,stamp:p.stamp,flow:p.flow,wear:p.wear,bends:p.bends,lost:p.lost
   })),
   pairs:[...r.pairs].filter(([,v])=>Number.isFinite(v.hit)&&now-v.hit<600)};
  const saved=await bounded(Promise.resolve().then(()=>cache.set(prefix+mv.id,image,{ttl:24,name:'rain-transfer'})).then(()=>true));
  if(r.move!==mv)return;
  if(!saved||clock()>mv.expires){abort(r);return}
  mv.issued=true;
  broadcast(r,{t:'checkpoint',id:mv.id,to:mv.to});
 }
 function approve(r,p,m){
  const mv=r.move;
  if(!mv?.issued||m.id!==mv.id||!mv.refs.has(p.id))return;
  if(clock()>mv.expires||clock()-mv.saved>4700||!eligible(r)){abort(r);return}
  mv.ready.add(p.id);
  if(!active(r).every(v=>mv.ready.has(v.id)))return;
  if(active(r).some(v=>v.ws.bufferedAmount>8192)){abort(r);return}
  // Only the source can issue this single-use activation proof. Stop the
  // old simulation before any target is permitted to process a drive.
  const commit={t:'commitMove',id:mv.id,grant:mv.grant};
  if(mv.slideKey){
   commit.slides=packSlides(r.players.values());
   commit.mac=proof(mv.slideKey,commit.slides).toString('base64url');
   if(Buffer.byteLength(JSON.stringify(commit))>1408){abort(r);return}
  }
  r.move=null;r.retired=true;rooms.delete(r.code);
  for(const v of active(r)){
   const ws=v.ws;ws.ctx=null;ws.retired=true;
   send(ws,commit);
   const timeout=setTimeout(()=>{if(open(ws))ws.close(4012,'moved')},4800);timeout.unref?.();
  }
 }
 async function load(id){
  let image;
  for(let n=0;n<3;n++){
   image=await bounded(Promise.resolve().then(()=>cache.get(prefix+id)));
   if(image)break;
   if(n<2)await new Promise(resolve=>setTimeout(resolve,80*(n+1)));
  }
  if(!image||![1,2,3].includes(image.v)||image.to!==node||typeof image.seal!=='string'||!/^[0-9a-f]{64}$/.test(image.seal)||!image.room||rooms.has(image.room.code)||
   !validRoster(image.players)||Math.abs(clock()-image.saved)>5200)return;
  const seats=new Map();
  for(const p of image.players){
   if(!p.ref)continue;
   const ws=waiting.get(p.ref);
   if(!open(ws)||ws.route?.key!==p.key||ws.route.code!==image.room.code||clock()-ws.route.start>16000)return;
   if(!compatible(ws,image.room.course,image.players,image.room))return;
   seats.set(p.id,ws);
  }
  if(!seats.size)return;
  return {id,image,seats,claimed:new Set()};
 }
 async function claim(ws,m){
  const route=ws.route;
  if(!route||route.id||!valid(m.id)||imports.size>=128){reject(ws);return}
  route.id=m.id;
  if(!imports.has(m.id)){
   const work=load(m.id).catch(()=>null);
   imports.set(m.id,work);
   const timer=setTimeout(()=>imports.delete(m.id),12500);timer.unref?.();
  }
  const group=await imports.get(m.id);
  if(ws.route!==route||!open(ws))return;
  if(!group||group.done||![...group.seats.values()].includes(ws)){reject(ws);return}
  group.claimed.add(ws);route.group=group;
  if(group.claimed.size!==group.seats.size)return;
  // A checkpoint alone cannot create a competing copy of a race.
  if([...group.seats.values()].some(v=>!open(v)||v.route?.group!==group)){reject(ws);return}
  group.prepared=true;
  for(const target of group.seats.values())confirm(target,'prepared',group.id);
 }
 function go(ws,m){
  const group=ws.route?.group;
  if(!group?.prepared||group.done||m.id!==group.id||!valid(m.grant)||ticketHash(m.grant)!==group.image.seal){reject(ws);return}
  const {image,seats}=group,now=clock();
  if(rooms.has(image.room.code)||now-image.saved>10000||image.slideKey&&!verified(image.slideKey,m)){reject(ws);return}
  group.done=true;imports.delete(m.id);
  const r={...image.room,players:new Map(),pairs:new Map(image.pairs),used:now};
  rooms.set(r.code,r);
  for(const info of image.players){
   const {ref,...data}=info;
   const w=seats.get(info.id),sock=open(w)&&w.route?.group===group?w:null;
   const p={...data,ws:sock,prev:null,pending:[],generation:1};
   if(sock){
    forget(sock);sock.ctx={r,p};sock.group=true;p.cars=sock.cars;p.maps=sock.maps;p.edition=sock.edition;p.seats=sock.seats;p.lost=0;
    send(sock,{t:'moved',id:m.id,now,build:17,renew:renew(info.id)});
   }else{
    p.ready=false;p.loaded=false;p.lost=p.lost||now;
   }
   r.players.set(p.id,p);
  }
  if(image.slideKey)resumeSlides(r.players,m.slides);
  update(r);
 }
 function receive(ws,m){
  if(m.t==='claim')claim(ws,m).catch(()=>reject(ws));
  if(m.t==='go')go(ws,m);
 }
 return {invite,forget,abort,nominate,approve,receive,node};
}
