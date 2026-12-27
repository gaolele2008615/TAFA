import {recovery,ticketHash,seatLimit,roomLimit} from './resume.js';
import {newCup,updateCup,cancelLeg,settleLeg,removeCupDriver,measureLeg} from './championship.js';
import {advanceSlide,scoreRow} from './tandem.js';
import {roomRelay} from './relay.js';
import {blankWear,newWear,contact,motion,carCount,seatCount,cruiseSlot} from './contacts.js';
import {randomInt, randomBytes} from 'node:crypto';
import {WebSocketServer} from 'ws';

const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const channels=new Set(['https://ilovetafa.cn','https://www.ilovetafa.cn']);
const MAX_ROOMS=96, GRACE=90000, RACE_TTL=15*60*1000, MAX_QUEUE=32768;
// The game accepts |x| < HalfRoad + .78. Retain the centimetre of
// tolerance for poses rounded by existing protocol-3 clients.
const finishLimits=[3.46,8.19,4.64,3.96,7.44,5.24,7.19,4.65,6.24,5.69,7.99,4.97,7.99,5.43,7.41,5.27];
const allCars=(1<<carCount)-1;
const requiredMask=r=>{
 let bits=0;
 for(const p of r.players.values())bits|=1<<p.car;
 return bits;
};
const isLoop=r=>r.kind==='cruise'&&(r.course===4||r.course===10);
const cleanPart=v=>Array.isArray(v)&&v.length===4&&v[0]===0&&v[1]===0&&v[2]===0&&v[3]===0;
const density=v=>Number.isInteger(v)&&v>=0&&v<=2;
const currentMask=m=>m.mask===undefined?allCars:
 Number.isSafeInteger(m.mask)&&m.mask>=1&&m.mask<=allCars?m.mask:0;
const modeFields=r=>({build:17,kind:r.kind||'race',traffic:r.traffic??0,mask:requiredMask(r),cup:r.cup??null});
function readyFor(r,p,mask){
 // A cruise must not freeze when a newcomer brings a different model.
 // Existing drivers stream that car without relinquishing their own seat.
 return !!p.ws&&p.loaded&&(r.kind==='cruise'&&r.phase==='run'&&p.ready||
    ((p.mask??allCars)&mask)===mask);
}
const capacity=(v,total)=>Number.isInteger(v)&&v>=5?Math.min(v,total):5;
function compatible(ws,course,players,r){
 if(course>=ws.maps||(((r.kind??'race')!=='race'||course>=10)&&!ws.edition)||
    (r.rain===4||r.kind==='tandem')&&ws.edition!==17||r.cup?.routes.some(n=>n>=ws.maps))return false;
 for(const p of players)if(p.car>=ws.cars||p.id>=ws.seats)return false;
 return true;
}
const style=n=>Number.isInteger(n)&&n>=0&&n<768&&(n&15)<10&&((n>>4)&15)<6?n:0;
const grid=i=>[i<2?0:-5.7*Math.floor(i/2),i%2?1.31:-1.31,0,0,0,0,0,0,0,0,0,0];
const finite=(v,min,max)=>Number.isFinite(v)&&min<=v&&v<=max;
const segments=new Intl.Segmenter('und',{granularity:'grapheme'});
const nameKey=s=>s.normalize('NFKC').replace(/\s/gu,'').toUpperCase();
const guestName=id=>'车手 '+(id+1);
function driverName(players,id,raw,strict=false){
 if(typeof raw!=='string')return strict?null:guestName(id);
 if(!raw.trim())return guestName(id);
 const clean=raw.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu,'')
  .replace(/\s+/gu,' ').replace(/[^\p{L}\p{M}\p{N}_ -]/gu,'').replace(/ +/g,' ').trim();
 const parts=[];
 for(const {segment} of segments.segment(clean)){
  // Do not allow a single base letter with hundreds of combining marks.
  if(segment.length<=8&&!/^\p{M}/u.test(segment))parts.push(segment);
  if(parts.length===12)break;
 }
 if(!/[\p{L}\p{N}]/u.test(parts.join('')))return strict?null:guestName(id);
 // Reserve each blank driver's label even before that seat is occupied.
 const used=new Set();
 for(let i=0;i<seatCount;i++)if(i!==id)used.add(nameKey(guestName(i)));
 for(const p of players.values())if(p.id!==id)used.add(nameKey(p.name));
 for(let n=1;;n++){
  const suffix=n===1?'':' '+n;
  const name=parts.slice(0,12-suffix.length).join('').trimEnd()+suffix;
  if(!used.has(nameKey(name)))return name;
 }
}
function unique(rooms){
 let id;
 do{id=Array.from({length:6},()=>alphabet[randomInt(32)]).join('')}while(rooms.has(id));
 return id;
}
function send(ws,m){
 if(ws?.readyState===1&&ws.bufferedAmount<MAX_QUEUE)ws.send(JSON.stringify(m));
}
function issue(ws,code){send(ws,{t:'error',code});}
// Bounds are shared across all 20 Hz position packets. Check the three
// integer channels without allocating a second array per message.
const limits=[[-36,3045],[-24,24],[-3.16,3.16],[-12,66],[0,1],[-.8,.8],[-80,80],[-90,90],[-2,3],[0,1],[0,1500],[0,1]];
function valid(d) {
 if(!Array.isArray(d)||d.length!==limits.length)return false;
 for(let i=0;i<limits.length;i++){
  if(!finite(d[i],limits[i][0],limits[i][1])||i>=9&&!Number.isInteger(d[i]))return false;
 }
 return true;
}
function originOK(req){
 try{
  const origin=new URL(req.headers.origin);
  if(process.env.VERCEL&&channels.has(origin.origin))return true;
  if(process.env.VERCEL){
   return origin.protocol==='https:'&&[process.env.VERCEL_URL,process.env.VERCEL_BRANCH_URL].includes(origin.host);
  }
  return origin.host===req.headers.host&&['http:','https:'].includes(origin.protocol);
 }catch{return false}
}
export function attach(server,clock=Date.now,cache=null){
 const store=recovery(cache,clock);
 const rooms=new Map();
 const wss=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:1408,clientTracking:true});
 server.on('upgrade',(req,socket,head)=>{
  if(req.url?.split('?')[0]!=='/api/rain'||!originOK(req)||wss.clients.size>=400){
   socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
  }
  wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
 });
 const broadcast=(r,m)=>{for(const p of r.players.values())send(p.ws,m)};
 function snapshot(r){
  return {t:'room',...modeFields(r),code:r.code,seats:roomLimit(r.players.values()),host:r.host,rain:r.rain,course:r.course,night:r.night,round:r.round,phase:r.phase,at:r.at,now:clock(),
   players:[...r.players.values()].map(p=>({id:p.id,name:p.name,car:p.car,style:p.style||undefined,score:r.kind==='tandem'?scoreRow(p,clock(),r.players):undefined,lights:p.lights,signal:p.ws&&p.stamp&&clock()-p.stamp<700?p.signal||0:0,
    online:!!p.ws,ready:p.ready,spawn:p.spawn||undefined,review:p.review||undefined,progress:p.ready?100:(p.progress||0),finish:p.finish,d:p.d,wear:p.wear,bends:p.bends,flow:p.flow,at:p.at}))};
 }
 // Keep the first four renewal slots unchanged. The third row renews
 // before them, leaving time for handoff retries before the 300 s cutoff.
 const renew=id=>249000+6000*(id<4?id:id-seatCount);
 const relay=roomRelay({rooms,clock,cache,send,broadcast,update,renew,maxRooms:MAX_ROOMS,compatible,maps:finishLimits.length,cars:carCount});
 function update(r){
  // A checkpoint from an older worker may contain duplicate or truncated labels.
  if(!r.named){
   const known=new Map();
   for(const p of r.players.values()){p.name=driverName(known,p.id,p.name);known.set(p.id,p)}
   r.named=true;
  }
  const mask=requiredMask(r);
  for(const p of r.players.values()){
   const previous=p.ready;
   p.ready=readyFor(r,p,mask);
   if(previous&&!p.ready)p.progress=0;
   if(p.ready&&p.merge){
    // Only the newcomer moves. Reserve at ready time, after the model
    // download, and keep this pose stable until their first drive.
    const now=clock(),slot=cruiseSlot(r,p,now,finishLimits[r.course]-.79,isLoop(r));
    if(slot){p.d=[...slot,...p.d.slice(3)];p.at=now;p.spawn=true}
    p.protectedUntil=now+1600;p.merge=false;
   }
  }
  updateCup(r);
  relay.abort(r);broadcast(r,snapshot(r));store.save(r,true);
 }
 function changeHost(r){
  if(!r.players.get(r.host)?.ws)r.host=[...r.players.values()].find(p=>p.ws)?.id??r.host;
 }
 function checkFinish(r){
  if(r.kind!=='cruise'&&r.phase==='run'&&![...r.players.values()].some(p=>!p.finish)){
   settleLeg(r);r.phase='result';
  }
 }
 function remove(r,p){
  relay.abort(r);
  if(!r.players.delete(p.id))return;
  removeCupDriver(r,p);
  // A reused seat is a new car. Retire only the contacts for that seat.
  for(const q of r.players.values()){
   const lo=Math.min(p.id,q.id),hi=Math.max(p.id,q.id);
   r.pairs.delete(hi<4?lo*4+hi:seatCount*hi+lo);
  }
  if(!r.players.size){rooms.delete(r.code);store.save(r,true);return}
  changeHost(r);checkFinish(r);update(r);
 }
 function reset(r,course=r.course) {
  const change=course!==r.course;
  r.course=course;
  r.phase='wait';r.at=r.scoreAt=0;r.round++;r.pairs.clear();
  for(const p of r.players.values()){
   if(change){p.loaded=false;p.progress=0}
   p.slide=null;p.signal=0;p.protectedUntil=0;p.progressAt=0;p.repairAt=0;
   p.spawn=p.merge=p.review=false;p.statAt=p.best=0;p.visibleAfter=null;
   p.d=grid(p.id);p.wear=blankWear();p.bends=blankWear();p.sequence=p.at=0;p.pending=[];p.flow=null;p.prev=null;p.finish=0;p.ready=!!p.ws&&p.loaded;p.stamp=0;
  }
  update(r);
 }
 function markLoaded(r,p,m,now){
  if((m.course!==undefined&&m.course!==r.course)||(m.round!==undefined&&m.round!==r.round))return;
  const ready=currentMask(m);
  if(!(ready&(1<<p.car)))return;
  const prior=p.loaded?p.mask:0,mask=prior|ready;
  if(p.loaded&&mask===prior)return;
  if(r.kind==='cruise'&&r.phase==='run'){
   if(!p.ready)p.protectedUntil=now+1600;
   else{
    // A slow device may first see a late entrant after that entrant's
    // spawn grace has elapsed. Protect only the newly visible models.
    p.visibleAfter??=Array(carCount).fill(0);
    for(let i=0;i<carCount;i++)if((mask^prior)&(1<<i))p.visibleAfter[i]=now+950;
   }
  }
  p.loaded=true;p.mask=mask;
  update(r);
 }
 function acknowledge(p,m,now){
  if(Number.isSafeInteger(m.ack)&&m.ack>=0&&m.ack<=p.sequence){
   while(p.pending.length&&p.pending[0].seq<=m.ack)p.pending.shift();
  }
  while(p.pending.length&&now-p.pending[0].now>1600)p.pending.shift();
  if(p.pending.length&&now-(p.retry||p.pending[0].now)>255){
   p.retry=now;
   for(const ev of p.pending)send(p.ws,ev);
  }
 }
 function collide(r,p,other,f,now){
  relay.abort(r);
  const ev={t:'impact',seq:++p.sequence,round:r.round,other:other.id,now,
   f:f.map(n=>Math.round(n*10000)/10000)};
  if(p.pending.length>=12)p.pending.shift();
  p.pending.push(ev);p.retry=now;
  send(p.ws,ev);
 }
 function drive(r,p,m,now){
  if(r.phase!=='run'||now<r.at||m.round!==r.round||p.finish||r.kind==='tandem'&&!p.ready)return;
  const parked=r.kind==='cruise'&&m.review===true;
  // Playback is local. Freeze the last live pose, never trust a replay
  // frame as the driver's position, velocity, damage or lamp selection.
  const d=parked?p.d:m.d;
  if(!parked&&!valid(d))return;
  // Soft plausibility bounds allow packet loss, physical spin-outs and recovery.
  const elapsed=(now-r.at)/1000;
  const travel=73*(now-(p.stamp||r.at))/1000+12;
  if(r.kind==='cruise'){
   let dz=Math.abs(d[0]-p.d[0]);
   if(isLoop(r))dz=Math.min(dz,Math.abs(3000-dz));
   const turning=!isLoop(r)&&p.d[0]<-10&&d[0]>=0&&d[0]<=3;
   if(!p.ready||d[11]||dz>travel&&!turning)return;
  }else if(d[0]>elapsed*68+9||d[0]>p.d[0]+travel||d[10]<p.d[10])return;
  if(d[11]&&(d[0]<2999||p.d[0]<2960||elapsed<45||Math.abs(d[1])>finishLimits[r.course]))return;
  if(r.cup&&!measureLeg(r,p,m,now))return;
  if(p.spawn){p.spawn=false;p.protectedUntil=now+1600}
  if(parked)p.pending=[];else acknowledge(p,m,now);
  if(parked){
   if(!p.review){
    p.d=[...d];p.d[3]=p.d[5]=p.d[9]=0;p.d[4]=1;
    p.review=true;p.prev=null;p.flow=[0,0,0];
   }
   p.signal=2;p.at=p.stamp=r.used=now;
  }else{
   if(p.review){p.review=false;p.protectedUntil=now+1300}
   if([0,1,2].includes(m.lights))p.lights=m.lights;
   p.signal=Number.isInteger(m.signal)&&m.signal>0&&m.signal<=7?m.signal:0;
   p.prev=p.stamp?{d:p.d,stamp:p.stamp,at:p.at}:null;
   p.d=d;p.stamp=now;r.used=now;
   p.at=finite(m.at,now-300,now+70)?Math.max(p.at||0,Math.min(m.at,now)):now;
   p.flow=Array.isArray(m.flow)&&m.flow.length===3&&finite(m.flow[2],-6,6)&&finite(m.flow[0],-85,85)&&finite(m.flow[1],-85,85)
     &&Math.hypot(m.flow[0],m.flow[1])<Math.abs(d[3])+25?m.flow:null;
   if(Array.isArray(m.bends)&&m.bends.length===4&&m.bends.every(n=>Number.isInteger(n)&&n>=0&&n<=16777215))p.bends=m.bends;
   // A repair may coincide with a socket swap. Accept a fully clean live
   // pose in cruise even if the separate repair command was in transit.
   if(r.kind==='cruise'&&!d[10]&&!cleanPart(p.wear)&&cleanPart(m.wear)&&cleanPart(m.bends))p.wear=m.wear;
   else p.wear=newWear(p.wear,m.wear);
   if(r.kind==='tandem'){
    advanceSlide(r,p,now,finishLimits[r.course]);
    if(!r.scoreAt||now-r.scoreAt>=180){
     r.scoreAt=now;
     broadcast(r,{t:'score',round:r.round,rows:Array.from(r.players.values(),q=>scoreRow(q,now,r.players))});
    }
   }
   if(d[11]){
    p.finish=now-r.at+2000*d[10];checkFinish(r);update(r);return;
   }
  }
  const state={t:'car',id:p.id,round:r.round,now,at:p.at,d:p.d,lights:p.lights,car:p.car,wear:p.wear,bends:p.bends,flow:p.flow||motion(p)};
  if(p.signal)state.signal=p.signal;
  if(p.review)state.review=true;
  const data=JSON.stringify(state);
  for(const other of r.players.values())if(other!==p&&other.ws){
   if(other.ws.readyState===1&&other.ws.bufferedAmount<8192)other.ws.send(data);
   if(r.kind==='cruise'&&(p.review||other.review||!other.ready||p.protectedUntil>now||other.protectedUntil>now||
     !(p.mask&(1<<other.car))||!(other.mask&(1<<p.car))||
     p.visibleAfter?.[other.car]>now||other.visibleAfter?.[p.car]>now))continue;
   if((p.pending.length&&p.pending.some(e=>e.other===other.id&&now-e.now<450))||
      (other.pending.length&&other.pending.some(e=>e.other===p.id&&now-e.now<450)))continue;
   const hit=contact(p,other,now,r.pairs,isLoop(r)?3000:0);
   if(hit){
    collide(r,p,other,hit[0],now);
    collide(r,other,p,hit[1],now);
   }
  }
 }
 async function connect(ws,m){
  if(m.version!==3||m.seats!==undefined&&(!Number.isSafeInteger(m.seats)||m.seats<4)){issue(ws,'version');return}
  if(m.t==='create'&&m.token||m.t==='join'&&(typeof m.code!=='string'||!/^[A-HJ-NP-Z2-9]{6}$/.test(m.code))){issue(ws,'missing');return}
  if(m.token&&(typeof m.token!=='string'||!/^[0-9a-f]{48}$/.test(m.token))){issue(ws,'expired');return}
  ws.group=m.group===1;
  ws.maps=capacity(m.maps,finishLimits.length);
  ws.cars=capacity(m.cars,carCount);
  ws.seats=seatLimit(m.seats);
  ws.edition=m.edition===17&&ws.maps===finishLimits.length&&ws.cars===carCount&&ws.seats===seatCount?17:
    m.edition===16&&ws.maps>=11&&ws.cars>=6&&ws.seats===seatCount?16:0;
  if(ws.edition!==17){
   ws.maps=Math.min(ws.maps,ws.edition===16?11:10);
   ws.cars=Math.min(ws.cars,6);
  }
  // No silently substituted car or circuit on a mixed-version invite.
  const car=m.car??0,course=m.course??0;
  if(!m.token&&(!Number.isInteger(car)||car<0||car>=ws.cars)){issue(ws,'version');return}
  if(m.t==='create'&&(!Number.isInteger(course)||course<0||course>=ws.maps||course>=10&&!ws.edition)){issue(ws,'version');return}
  if(m.target&&m.target!==relay.node){issue(ws,'missing');return}
  let ticket=m.token;
  const now=clock();let r,p;
  if(m.t==='create'){
   if(rooms.size>=MAX_ROOMS){issue(ws,'busy');return}
   const kind=m.kind??'race';
   if(!['race','cruise','cup','tandem'].includes(kind)||kind!=='race'&&!ws.edition||
      (kind==='tandem'||m.rain===4)&&ws.edition!==17){issue(ws,'version');return}
   const cup=kind==='cup'?newCup(course,m.routes,ws.maps):null;
   if(kind==='cup'&&!cup){issue(ws,'routes');return}
   const traffic=kind==='cruise'?(density(m.traffic)?m.traffic:1):0;
   const code=unique(rooms);
   r={code,kind,traffic,cup,named:true,pairs:new Map(),players:new Map(),host:0,rain:[0,1,2,3,4].includes(m.rain)?m.rain:1,course,night:m.night===1?1:0,round:1,phase:'wait',used:now,at:0};
   rooms.set(code,r);
  }else{
   r=rooms.get(m.code);
   if(!r&&ticket&&!m.swap&&rooms.size<MAX_ROOMS){
    r=await store.restore(m.code,ticket,rooms,GRACE);
    if(ws.readyState!==1)return;
   }
   if(!r){if(!relay.invite(ws,m))issue(ws,'missing');return}
   // Protect both directions. A legacy client must be able to render the
   // whole grid. A new arrival also needs to fit every existing driver,
   // including reserved seats within their reconnect grace period.
   if(!compatible(ws,r.course,r.players.values(),r)){issue(ws,'version');return}
  }
  if(m.token){
   p=[...r.players.values()].find(x=>x.key===ticketHash(ticket));
   if(!p||p.lost&&clock()-p.lost>GRACE){issue(ws,'expired');return}
   if(p.restored&&m.round===r.round&&Number.isSafeInteger(m.ack)&&m.ack>p.sequence&&m.ack<=p.sequence+4096){
    // A checkpoint may predate the client's last applied impulse.
    p.sequence=m.ack;
   }
   p.restored=false;
  }else{
   if(r.cup?.locked){issue(ws,'locked');return}
   if(r.phase!=='wait'&&r.kind!=='cruise'){issue(ws,'racing');return}
   const limit=roomLimit(r.players.values());
   if(r.players.size>=limit){issue(ws,limit<ws.seats?'legacySeats':'full');return}
   if(r.players.size>=ws.seats){issue(ws,'version');return}
   for(const v of r.players.values())if(car>=(v.cars??5)){issue(ws,'legacy');return}
   let id=0;while(r.players.has(id))id++;
   ticket=randomBytes(24).toString('hex');
   p={id,seats:ws.seats,style:ws.edition===17?style(m.style):0,key:ticketHash(ticket),at:0,sequence:0,pending:[],bends:blankWear(),flow:null,car,lights:[0,1,2].includes(m.lights)?m.lights:1,name:driverName(r.players,id,m.name),d:grid(id),wear:blankWear(),ready:false,loaded:false,stamp:0,finish:0};
   r.players.set(id,p);
  }
  // Stagger renewals. A congested player's handover shouldn't coincide
  // with the next driver's scheduled replacement.
  const welcome={t:'welcome',...modeFields(r),code:r.code,id:p.id,seats:roomLimit(r.players.values(),ws.seats,p),token:ticket,now:clock(),renew:renew(p.id),course:r.course,night:r.night,rain:r.rain,car:p.car,style:p.style||0,lights:p.lights};
  if(m.token&&m.swap&&m.handoff===1&&p.ws?.readyState===1){
   // This is only an offer. Keep exactly one active driver. Until the new
   // downlink has delivered the offer, all positions, acks and collisions
   // still use the original socket. No provisional seat goes into storage.
   ws.offer={r,p,generation:p.generation,at:clock()};
   send(ws,{...welcome,pending:1});return;
  }
  bindSeat(ws,r,p,m,welcome,!!m.token,!!m.swap);
 }
 function acceptOffer(ws,m,now){
  const {r,p,generation,at}=ws.offer;ws.offer=null;
  if(now-at>12000||rooms.get(r.code)!==r||r.players.get(p.id)!==p||p.generation!==generation){
   issue(ws,'expired');return;
  }
  // A new car may have joined while the offer was in flight.
  if(!compatible(ws,r.course,r.players.values(),r)){issue(ws,'version');return}
  bindSeat(ws,r,p,m,{t:'active',now},true,true);
 }
 function bindSeat(ws,r,p,m,reply,returning,swap){
  relay.abort(r);
  const now=clock(),old=p.ws,hot=swap&&old?.readyState===1;
  if(returning){
   if(m.round===r.round)acknowledge(p,m,now);
   if(!hot){p.stamp=p.at=0;p.prev=null;p.flow=null}
   if(old)old.ctx=null;
  }
  p.generation=(p.generation||0)+1;
  const previousReady=p.ready,previousSeats=p.seats,previousMask=p.mask;
  p.ws=ws;p.cars=ws.cars;p.maps=ws.maps;p.edition=ws.edition;p.seats=ws.seats;p.lost=0;r.used=now;
  const hasScene=m.loaded&&(m.round===undefined||m.round===r.round)&&
    (!returning||m.course===undefined||m.course===r.course);
  p.mask=hasScene?currentMask(m):0;
  p.loaded=!!(p.mask&(1<<p.car));
  p.ready=readyFor(r,p,requiredMask(r));
  if(r.kind==='cruise'&&r.phase==='run'){
   if(!returning)p.merge=true;
   else if(!hot)p.protectedUntil=now+1000;
  }
  if(returning)checkFinish(r);
  ws.ctx={r,p};
  if(!r.players.get(r.host)||!returning&&!r.players.get(r.host).ws&&!r.players.get(r.host).lost)changeHost(r);
  send(ws,reply);
  if(hot&&previousReady===p.ready&&previousSeats===p.seats&&previousMask===p.mask)send(ws,snapshot(r));else update(r);
  if(old)old.close(swap?4012:4008,'replaced');
  if(m.round===r.round)for(const ev of p.pending)send(ws,ev);
 }
 wss.on('connection',ws=>{
  ws.alive=true;ws.last=clock();ws.budget=40;ws.born=ws.last;ws.pulse=ws.last;
  // A resumed connection can deliver several seconds of 20 Hz positions
  // in one read. Cap raw frames separately. Still charge every action and
  // every actual vehicle update to the original 40 / 30-per-second bucket.
  let raw=112,delayed=null,drain;
  function dropDelayed(){
   if(drain)clearTimeout(drain);
   drain=delayed=null;
  }
  function deliverDelayed(){
   const m=delayed;dropDelayed();
   if(!m||ws.readyState!==1||!ws.ctx||ws.ctx.p.ws!==ws)return;
   drive(ws.ctx.r,ws.ctx.p,m,clock());
  }
  ws.on('pong',()=>{ws.alive=true});ws.on('error',()=>ws.terminate());
  ws.on('close',()=>{
   dropDelayed();ws.offer=null;relay.forget(ws);
   if(!ws.ctx)return;
   const {r,p}=ws.ctx;
   if(p.ws!==ws)return;
   p.ws=null;p.lost=clock();p.loaded=false;p.ready=false;
   update(r);
  });
  ws.on('message',(bytes,binary)=>{
   if(ws.readyState!==1||ws.retired)return;
   const now=clock(),credit=Math.max(0,now-ws.last)*.030;ws.alive=true;ws.last=now;
   raw=Math.min(112,raw+credit)-1;ws.budget=Math.min(40,ws.budget+credit);
   if(raw<0||binary){ws.close(1008,'traffic');return}
   let m;try{m=JSON.parse(bytes.toString())}catch{ws.close(1007,'json');return}
   const driving=m?.t==='car'&&ws.ctx?.r.phase==='run'&&m.round===ws.ctx.r.round;
   // Beyond the accepted timestamp window only the most recent position
   // is useful. Never merge a finish, a command or a fresh collision update.
   const stale=driving&&finite(m.at,0,now-300)&&valid(m.d)&&!m.d[11];
   if(stale&&delayed){delayed=m;return}
   if(--ws.budget<0){ws.close(1008,'traffic');return}
   if(stale){
    delayed=m;drain=setTimeout(deliverDelayed,12);return;
   }
   if(driving&&delayed){
    if(m.d?.[11])deliverDelayed();else dropDelayed();
   }
   if(!m||typeof m.t!=='string')return;
   if(m.t==='ping'){send(ws,{t:'pong',echo:Number(m.echo)||0,now});return}
   if(!ws.ctx){
    if(ws.route){relay.receive(ws,m);return}
    if(ws.offer){
     if(m.t==='activate')acceptOffer(ws,m,now);
     return;
    }
    if(!ws.joining&&(m.t==='create'||m.t==='join')){
     ws.joining=true;
     connect(ws,m).catch(()=>issue(ws,'busy')).finally(()=>{ws.joining=false});
    }
    return;
   }
   let {r,p}=ws.ctx;
   if(m.t==='candidate'){relay.nominate(r,p,m);return}
   if(m.t==='approved'){relay.approve(r,p,m);return}
   if(m.t==='decline'){if(r.move&&m.id===r.move.id)relay.abort(r);return}
   // The first valid proof activates the whole group together. Other
   // drivers' already-sent acknowledgements may arrive just afterwards.
   if(m.t==='go'||m.t==='activate'||m.t==='claim')return;
   if(m.t==='leave'){ws.ctx=null;remove(r,p);ws.close(1000);return}
   if(m.t==='car'){drive(r,p,m,now);return}
   if(m.round!==undefined&&m.round!==r.round)return;
   if(m.t==='name'){
    if(r.phase!=='wait'){issue(ws,'namePhase');return}
    if(p.nameAt!=null&&now-p.nameAt<1000){issue(ws,'slowName');return}
    const name=driverName(r.cup?.locked?r.cup.standings:r.players,p.id,m.name,true);
    if(!name){issue(ws,'name');return}
    p.nameAt=now;
    if(p.name===name){send(ws,snapshot(r));return}
    p.name=name;r.used=now;update(r);return;
   }
   if(m.t==='ready'){markLoaded(r,p,m,now);return}
   if(m.t==='progress'){
    if(!p.ready&&m.round===r.round&&m.course===r.course&&Number.isInteger(m.progress)&&
       m.progress>=0&&m.progress<100&&(!p.progressAt||now-p.progressAt>=750)){
     p.progressAt=now;p.progress=m.progress;
     broadcast(r,{t:'progress',round:r.round,id:p.id,progress:p.progress});
    }
    return;
   }
   if(m.t==='repair'&&r.kind==='cruise'&&r.phase==='run'&&p.ready&&!p.review&&m.round===r.round){
    if(!p.repairAt||now-p.repairAt>=850){
     dropDelayed();p.repairAt=now;p.wear=blankWear();p.bends=blankWear();p.d=[...p.d];p.d[10]=0;
     p.pending=[];update(r);
    }
    return;
   }
   if(m.t==='retire'){
    if(r.kind!=='cruise'&&r.phase==='run'&&!p.finish&&(r.cup||now>=r.at)){
     p.finish=-1;checkFinish(r);update(r);
    }
    return;
   }
   if(r.host!==p.id){issue(ws,'owner');return}
   if(m.t==='day'&&[0,1].includes(m.night)){r.night=m.night;update(r);return}
   if(m.t==='rain'&&[0,1,2,3,4].includes(m.rain)){
    if(m.rain===4&&[...r.players.values()].some(v=>v.edition!==17)){issue(ws,'legacy');return}
    r.rain=m.rain;update(r);return;
   }
   if(m.t==='traffic'&&r.kind==='cruise'&&density(m.traffic)){
    if(m.traffic!==r.traffic){r.traffic=m.traffic;update(r)}return;
   }
   if(m.t==='course'&&r.kind==='cruise'&&Number.isInteger(m.course)&&m.course>=0&&m.course<finishLimits.length){
    if([...r.players.values()].some(v=>m.course>=(v.maps??11))){issue(ws,'legacy');return}
    if(m.course!==r.course){r.used=now;reset(r,m.course)}return;
   }
   if(r.cup&&(m.t==='next'&&r.phase==='result'||m.t==='newCup'&&r.phase!=='run')){
    r.used=now;
    if(m.t==='newCup'||r.cup.leg===3)r.cup=newCup(r.cup.routes[0],r.cup.routes,finishLimits.length);
    else r.cup.leg++;
    reset(r,r.cup.routes[r.cup.leg-1]);return;
   }
   if(m.t==='reset'&&r.phase!=='wait'){
    if(r.cup&&r.phase==='result'){issue(ws,'next');return}
    r.used=now;cancelLeg(r);reset(r);return;
   }
   if(m.t==='start'&&r.phase==='wait'){
    const solo=r.kind==='cruise'||r.cup?.locked;
    if((!solo&&r.players.size<2)||[...r.players.values()].some(x=>!x.ws||!x.ready)){issue(ws,solo?'preparing':'wait');return}
    if(r.cup)r.cup.locked=true;
    r.phase='run';r.at=r.kind==='cruise'?now:now+3800;r.used=now;update(r);
   }
  });
 });
 const sweep=setInterval(()=>{
  const now=clock();
  for(const ws of wss.clients){
   if(!ws.ctx&&now-ws.born>(ws.route?18500:15000)){ws.close(1000);continue}
   if(now-ws.pulse>=12000){
    if(!ws.alive){
     // A first WebGL upload can defer even native pong handling. Allow
     // two more probes only for a seat that actually reported loading.
     // Do not refresh on ping, stale seat records or idle lobby sockets.
     const p=ws.ctx?.p;
     const activating=p?.ws===ws&&!p.ready&&p.progressAt>0&&now-p.progressAt<45000;
     if(!activating){ws.terminate();continue}
    }
    ws.alive=false;ws.pulse=now;ws.ping();
   }
  }
  for(const r of rooms.values()){
   if(r.move&&now>r.move.expires)relay.abort(r);
   if(now-r.used>RACE_TTL){
    for(const p of r.players.values())if(p.ws){p.ws.ctx=null;p.ws.close(4009,'idle')}
    rooms.delete(r.code);r.players.clear();store.save(r,true);continue;
   }
   for(const p of r.players.values())if(!p.ws&&now-p.lost>GRACE)remove(r,p);
   if(!r.players.size)continue;
   store.save(r);
   const host=r.players.get(r.host);
   if(host&&!host.ws&&now-host.lost>12000){changeHost(r);if(host.id!==r.host)update(r)}
   if(r.kind!=='cruise'&&r.phase==='run'&&now-r.at>RACE_TTL){
    for(const p of r.players.values())if(!p.finish)p.finish=-1;
    checkFinish(r);update(r);
   }
  }
 },1000);sweep.unref();
 wss.on('close',()=>clearInterval(sweep));
 return wss;
}
