// Short-lived checkpoints for a cold function. No hot driving update waits
// on storage. The room that is still serving drivers keeps its authority.
import {createHash} from 'node:crypto';
export const ticketHash=token=>createHash('sha256').update(token).digest('hex');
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
  const copy={version:3,code:r.code,at:r.at,saved:now,host:r.host,used:r.used,round:r.round,night:r.night,course:r.course,rain:r.rain,phase:r.phase,
   // The stale cutoff exceeds the impulse replay window. Keep the
   // sequence number and folds, never queue a crash a second time.
   players:[...r.players.values()].map(({id,name,car,d,lights,wear,bends,finish,key,lost,sequence})=>({id,name,car,d,lights,wear,bends,finish,key,lost,sequence}))};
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
  if(!snap||snap.version!==3||snap.code!==code||!Array.isArray(snap.players)||!snap.players.some(p=>p.key===ticketHash(token)))return;
  const now=clock();
  // If the previous authority is still checkpointing, ask the client to
  // find it again rather than starting a second copy of the same race.
  if(now-snap.saved<16600||now-snap.saved>grace)return;
  const players=new Map();
  for(const p of snap.players){
   if(p.lost&&now-p.lost>grace)continue;
   players.set(p.id,{...p,ws:null,ready:false,loaded:false,lost:p.lost||snap.saved,stamp:0,prev:null,flow:null,at:0,pending:[],restored:true});
  }
  if(!players.size||!Array.from(players.values()).some(p=>p.key===ticketHash(token)))return;
  const r={...snap,pairs:new Map(),players,lastSaved:0};
  rooms.set(code,r);return r;
 }
 return {save,restore};
}
