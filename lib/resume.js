// Short-lived checkpoints for a cold function. No hot driving update waits
// on storage. The room that is still serving drivers keeps its authority.
import {createHash} from 'node:crypto';
import {seatCount} from './contacts.js';
import {removeCupDriver} from './championship.js';
export const ticketHash=token=>createHash('sha256').update(token).digest('hex');
export const seatLimit=v=>Number.isSafeInteger(v)&&v>=seatCount?seatCount:4;
export function roomLimit(players,limit=seatCount,except=null){
 for(const p of players)if(p!==except)limit=Math.min(limit,seatLimit(p.seats));
 return limit;
}
export function validRoster(players){
 if(!Array.isArray(players)||!players.length||players.length>seatCount||players.some(p=>!p||typeof p!=='object'))return false;
 const ids=new Set(),limit=roomLimit(players);
 for(const p of players){
  if(!Number.isInteger(p.id)||p.id<0||p.id>=limit||ids.has(p.id))return false;
  ids.add(p.id);
 }
 return true;
}
// Mode-specific rooms require a checkpoint schema old workers cannot
// mistake for an ordinary race. Old four/six-seat races stay portable.
export const modernRoom=r=>r.course>=10||r.kind==='cup'||r.kind==='cruise'||r.kind==='tandem';
export const requires17=r=>r.course>=11||r.rain===4||r.kind==='tandem'||r.cup?.routes.some(i=>i>=11)||
 [...r.players.values()].some(p=>p.car>=6||p.style);
export const roomMode=r=>({kind:r.kind||'race',traffic:r.traffic??0,
 cup:r.cup?structuredClone(r.cup):null});
const prefix='rainline:12:';
const during=(promise,ms)=>new Promise(resolve=>{
 const timer=setTimeout(()=>resolve(null),ms);timer.unref?.();
 Promise.resolve(promise).then(x=>{clearTimeout(timer);resolve(x)},()=>{clearTimeout(timer);resolve(null)});
});
export function recovery(cache,clock){
 const pending=new Map();
 function save(r,force=false){
  if(!cache||r.retired)return;
  const now=clock();
  if(!force&&r.lastSaved&&now-r.lastSaved<(r.phase==='run'?6900:9000))return;
  if(!force&&![...r.players.values()].some(p=>p.ws))return;
  if(r.saving){r.resave=true;return}
  const key=prefix+r.code;
  const copy={version:3,...roomMode(r),code:r.code,at:r.at,saved:now,host:r.host,used:r.used,round:r.round,night:r.night,course:r.course,rain:r.rain,phase:r.phase,
   // The stale cutoff exceeds the impulse replay window. Keep the
   // sequence number and folds, never queue a crash a second time.
   players:[...r.players.values()].map(({id,name,nameAt,car,cars,maps,edition,style,slide,seats,d,lights,wear,bends,finish,key,lost,sequence,best,statAt,review,merge,spawn})=>({id,name,nameAt,car,cars,maps,edition,style,slide:slide&&{...slide},seats,d,lights,wear,bends,finish,key,lost,sequence,best,statAt,review,merge,spawn}))};
  // Older workers only read schema 3. A sparse grid can still contain
  // seat 4 or 5, so guard by ID, not player count. Wire protocol stays 3.
  if(requires17(r))copy.version=6;
  else if(modernRoom(r))copy.version=5;
  else if(copy.players.some(p=>p.id>=4))copy.version=4;
  r.lastSaved=now;r.saving=true;
  // Keep only a digest of each high-entropy seat credential. Cache a
  // short tombstone on explicit departure so stale windows cannot revive it.
  during(Promise.resolve().then(()=>cache.set(key,copy,{ttl:copy.players.length?110:12,name:'rain-room'})),1500)
   .finally(()=>{r.saving=false;if(r.resave){r.resave=false;save(r,true)}});
 }
 async function restore(code,token,rooms,grace){
  if(!cache||!token||!/^[0-9a-f]{48}$/.test(token)||pending.size>128)return;
  let request=pending.get(code);
  if(!request){
   request=during(Promise.resolve().then(()=>cache.get(prefix+code)),1450);
   pending.set(code,request);request.finally(()=>pending.delete(code));
  }
  const snap=await request;
  if(rooms.has(code))return rooms.get(code);
  if(!snap||![3,4,5,6].includes(snap.version)||snap.code!==code||!validRoster(snap.players)||!snap.players.some(p=>p.key===ticketHash(token)))return;
  const now=clock();
  // If the previous authority is still checkpointing, ask the client to
  // find it again rather than starting a second copy of the same race.
  if(now-snap.saved<16600||now-snap.saved>grace)return;
  const players=new Map(),absent=[];
  for(const p of snap.players){
   if(p.lost&&now-p.lost>grace){absent.push(p);continue}
   players.set(p.id,{...p,ws:null,ready:false,loaded:false,lost:p.lost||snap.saved,stamp:0,prev:null,flow:null,at:0,pending:[],restored:true});
  }
  if(!players.size||!Array.from(players.values()).some(p=>p.key===ticketHash(token)))return;
  const r={...snap,...roomMode(snap),pairs:new Map(),players,lastSaved:0};
  // Preserve the completed time of a driver whose reservation expired
  // while this worker was offline, without restoring that closed seat.
  for(const p of absent)removeCupDriver(r,p);
  rooms.set(code,r);return r;
 }
 return {save,restore};
}
