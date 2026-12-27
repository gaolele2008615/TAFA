// Pull only a small window ahead. A slow radio can retry a single
// immutable piece without discarding a previously downloaded car or map.
// Retry the manifest and Unity bootstrap as well as binary assets.
// A failed <script> element can't be reused. Avoid dynamic evaluation
// and leave the host page's script loader untouched.
const backoff=n=>new Promise(done=>setTimeout(done,340*n*n));
// Share each immutable transfer with the first drive. Do not create WebGL
// or compile WASM in the garage. The window is limited to two requests and
// six common chunks; car and route choices never invalidate that work.
let warming=false,started=false,expiry,warmTimer,wave=0;
const early=new Map();
const allowed=()=>!navigator.connection?.saveData&&!/2g/.test(navigator.connection?.effectiveType||'');
export const warmAllowed=allowed;
export function warmGarage(enable,report=()=>{}){
 if(started)return;
 if(!enable||!allowed()){
  wave++;warming=false;clearTimeout(warmTimer);clearTimeout(expiry);
  for(const it of early.values())it.abort.abort();
  early.clear();return;
 }
 // Initial pageshow often fires before the delay. A second enable must
 // leave the scheduled fetch alone, or a fast page never warms up.
 if(warming)return;
 const token=++wave;
 warming=true;
 warmTimer=setTimeout(async()=>{
  if(document.hidden||!allowed()){warming=false;return}
  try{
   const {streams,release}=await manifest();
   if(release!==17||!streams||started||!warming||token!==wave)return;
   // Discard decoded copies on a long unattended visit. Immutable HTTP
   // cache entries can still be used later without holding the JS buffers.
   expiry=setTimeout(()=>{if(!started){early.clear();warming=false}},45000);
   let downloaded=0;
   await Promise.all(Object.values(streams).map(async stream=>{
    for(const [file,size,wire] of stream.parts.slice(0,3)){
     if(started||!warming||token!==wave||document.hidden||!allowed()||early.has(file))return;
     const item={abort:new AbortController(),progress:0};
     early.set(file,item);
     item.task=(async()=>{
      let timeout;
      function advance(bytes){
       clearTimeout(timeout);timeout=setTimeout(()=>item.abort.abort(),12500);
       item.progress=Math.floor(wire*bytes/size);
       item.note?.(file,item.progress,false);
      }
      try{
       advance(0);
       const response=await fetch(file,{credentials:'same-origin',priority:'low',signal:item.abort.signal});
       if(!response.ok)return;
       const value=await block(response,size,advance);
       downloaded+=wire;if(!started&&warming&&token===wave)report(downloaded);
       return value;
      }catch{}finally{clearTimeout(timeout)}
     })();
     if(!await item.task)return;
    }
   }));
  }catch{}finally{if(token===wave&&!early.size)warming=false}
 },280);
}
async function block(response,bytes,progress){
 if(!response.body?.getReader){
  const value=new Uint8Array(await response.arrayBuffer());
  if(value.length!==bytes)throw Error('Invalid asset length');
  return value;
 }
 const reader=response.body.getReader(),value=new Uint8Array(bytes);
 let n=0;
 while(true){
  const part=await reader.read();
  if(part.done)break;
  if(n+part.value.length>bytes){await reader.cancel();throw Error('Invalid asset size')}
  value.set(part.value,n);n+=part.value.length;progress(n);
 }
 if(n!==bytes)throw Error('Invalid asset length');
 return value;
}
export function enterGame(){
 started=true;warming=false;clearTimeout(warmTimer);clearTimeout(expiry);
}
let hint,at=0;
export function manifest(){
 if(!hint||performance.now()-at>60000){
  at=performance.now();hint=readManifest().catch(err=>{hint=null;throw err});
 }
 return hint;
}
async function readManifest(){
 for(let n=1;n<=4;n++){
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),18000);
  try{
   const res=await fetch('build.json',{cache:'no-cache',signal:abort.signal});
   if(!res.ok)throw Error('manifest '+res.status);
   return await res.json();
  }catch(e){if(n===4)throw e;await backoff(n)}
  finally{clearTimeout(timer)}
 }
}
export async function script(src){
 for(let n=1;n<=4;n++){
  try{
   return await new Promise((resolve,reject)=>{
    const tag=document.createElement('script');
    const failed=()=>{clearTimeout(timer);tag.onload=tag.onerror=null;tag.remove();reject(Error('script download failed'))};
    const timer=setTimeout(failed,n===1?36000:60000);
    tag.onload=()=>{clearTimeout(timer);tag.onload=tag.onerror=null;resolve(tag)};
    tag.onerror=failed;
    tag.src=src;document.body.append(tag);
   });
  }catch(e){if(n===4)throw e;await backoff(n)}
 }
}
export function installStreaming(paths,streams,notify,width=3,packs=[],scene,full=false){
 window.rainScript=src=>script(src).catch(err=>{notify(0,0,false,err);throw err});
 enterGame();
 const assets=new Map();
 let goal=0,received=0;
 for(const [key,v] of Object.entries(streams)){
  assets.set(new URL(paths[key],document.baseURI).href,v);
  for(const p of v.parts)goal+=p[2];
 }
 // Show progress even on a long transfer. Estimate wire bytes from the
 // decoded fraction within each Brotli block. Never count a retry twice
 // or display completion until every block passes its own length check.
 const credit=new Map(),pause=ms=>new Promise(r=>setTimeout(r,ms));
 let lastTick=-Infinity;
 function note(file,target,complete){
  const prev=credit.get(file)||0;
  if(target>prev){
   received+=target-prev;credit.set(file,target);
   if(complete||performance.now()-lastTick>=120){
    lastTick=performance.now();notify(received,goal);
   }
  }
 }
 async function read([file,bytes,packed],report=notify){
  const warm=early.get(file);
  if(warm){
   early.delete(file);
   warm.note=note;
   note(file,warm.progress,false);
   const value=await warm.task;
   if(value?.length===bytes){note(file,packed,true);return value}
  }
  for(let n=0;n<4;n++){
   const controller=new AbortController();
   let idle;
   // Bound silence on the connection, even when a slow transfer is
   // making steady progress for longer than a single timeout.
   const reset=()=>{clearTimeout(idle);idle=setTimeout(()=>controller.abort(),n===0?12500:n===1?27000:48000)};
   reset();
   try{
    const res=await fetch(file,{cache:n?'reload':'default',credentials:'same-origin',signal:controller.signal});
    if(!res.ok)throw Error('HTTP '+res.status);
    const value=await block(res,bytes,nread=>{
     reset();
     if(report===notify&&nread<bytes)note(file,Math.floor(packed*nread/bytes),false);
    });
    if(report!==notify)report(packed,false);
    else note(file,packed,true);
    return value;
   }catch(error){
    if(n===3)throw error;
    if(report!==notify)report(0,true);else notify(received,goal,true);await pause(450*(n+1));
   }finally{clearTimeout(idle)}
  }
 }
 // Independent car and panorama packs are indexed by the C# resource
 // reader. Showroom and solo sessions load each car on demand. Rooms
 // request the current fleet mask. Day and night panoramas
 // are paired to keep a mid-race lighting change instantaneous.
 const payload=window.rainPacks=new Array(packs.length),tasks=new Map();
 function required(setup,everyCar){
  if(!packs.length)return [];
  const need=new Set();
  function add(id){
   if(payload[id]||need.has(id))return;
   const rec=packs[id];
   if(!rec||rec.parent>=id)throw Error('Missing asset index');
   if(rec.parent>=0)add(rec.parent);
   need.add(id);
  }
  // The animated driver and roadside props are shared. The dashboard,
  // wheel and trims only change when the player changes family.
  function car(id){add(id<6?id:27+id-6);add(id===0?22:id===1||id===3?23:24)}
  car(setup.car);add(21);
  if(packs.length>=27&&(setup.course===0||setup.course===8))add(setup.course===8?25:26);
  // Three procedural skies have no panorama reads. Keep each daytime
  // and night river pair hot for instantaneous switching in a room.
  const banded=packs.length>=32;
  if(setup.course===12&&banded){add(30);add(31)}
  else if(setup.course===1||setup.course===12){add(7);add(8)}
  else if(setup.course!==10&&setup.course<14&&!(banded&&[5,6,8].includes(setup.course)))
   add(({2:9,3:10,9:11,13:9})[setup.course]??6);
  // Only layers that can produce a non-empty batch in RoutesBuild.
  // Order matches Rainline.PlantNames. Empty entries are intentional.
  const foliage=[[0,1,2,3,4,5,6,7,8],[0,3],[0,1,2,3,7],[0,1,2,3,7,8],[0,1,2],[],[],[3],[],[1],[0],[0,1],[],[1],[],[]];
  for(const id of foliage[setup.course])add(12+id);
  const mask=everyCar===true?511:everyCar|0;
  if(mask)for(let id=0;id<9;id++)if(mask&(1<<id))car(id);
  return Array.from(need);
 }
 const length=ids=>ids.reduce((sum,id)=>sum+packs[id].parts.reduce((n,p)=>n+p[2],0),0);
 async function obtain(id,report){
  if(payload[id])return;
  if(tasks.has(id))return tasks.get(id);
  const job=(async()=>{
   const parts=packs[id].parts;
   if(parts.length===1){payload[id]=await read(parts[0],report);return}
   const out=new Uint8Array(parts.reduce((s,p)=>s+p[1],0));
   let pos=0;
   for(const part of parts){
    const value=await read(part,report);
    out.set(value,pos);pos+=value.length;
   }
   payload[id]=out;
  })();
  tasks.set(id,job);
  try{await job}finally{tasks.delete(id)}
 }
 async function fetchPacks(ids,report){
  let at=0;
  async function run(){while(at<ids.length)await obtain(ids[at++],report)}
  await Promise.all(Array.from({length:Math.min(width,ids.length)},run));
 }
 const ids=required(scene,full);
 goal+=length(ids);
 // Start the selected car and sky in parallel with the loader, before
 // WebAssembly compilation. A failed load is delivered to the main
 // bootstrap promise once, even if it happens before the loader arrives.
 const initial=fetchPacks(ids,notify).then(()=>null,e=>e);
 const archive=streams.dataUrl;
 async function complete(record){
  if(record!==archive)return;
  const problem=await initial;if(problem)throw problem;
 }
 // Start one code chunk alongside the loader, then hand this exact
 // request to Unity. The bounded window keeps mobile memory predictable.
 const preflight=new Map();
 const wrap=part=>read(part).then(value=>({value}),error=>({error}));
 for(const v of Object.values(streams)){
  if(window.ReadableStream)preflight.set(v,wrap(v.parts[0]));
 }
 window.rainAsset=function(resource,init){
  const record=assets.get(new URL(resource,document.baseURI).href);
  if(!record)return fetch(resource,init);
  const {parts,mime}=record;
  const bytes=parts.reduce((a,b)=>a+b[1],0);
  let i=0,cancelled=false;
  const inFlight=new Map();
  if(preflight.has(record)){inFlight.set(0,preflight.get(record));preflight.delete(record)}
  // Reserve bandwidth for room updates during loading. Never buffer the entire
  // archive twice on mobile or expose a partial WASM module to Unity.
  function fill(){
   for(let j=i;j<Math.min(i+width,parts.length);j++){
    if(!inFlight.has(j))inFlight.set(j,wrap(parts[j]));
   }
  }
  const headers={'Content-Type':mime,'Content-Length':String(bytes)};
  if(!window.ReadableStream)return (async()=>{
   const output=new Uint8Array(bytes);let offset=0;
   for(const p of parts){output.set(await read(p),offset);offset+=p[1]}
   await complete(record);return new Response(output,{headers});
  })();
  const stream=new ReadableStream({
   async pull(ctrl){
    fill();const {value,error}=await inFlight.get(i);if(cancelled)return;
    if(error){ctrl.error(error);notify(received,goal,false,error);return}
    if(i===parts.length-1){
     try{await complete(record)}catch(e){ctrl.error(e);notify(received,goal,false,e);return}
     if(cancelled)return;
    }
    inFlight.delete(i++);ctrl.enqueue(value);
    if(i===parts.length)ctrl.close();else fill();
   },
   cancel(){cancelled=true;inFlight.clear()}
  });
  return Promise.resolve(new Response(stream,{headers}));
 };
 return async function ensure(next,everyCar,update){
  const need=required(next,everyCar);
  if(!need.length)return;
  const size=length(need);let loaded=0;
  update(0,size,false);
  await fetchPacks(need,(bytes,retry)=>{loaded+=bytes;update(loaded,size,retry)});
 };
}
