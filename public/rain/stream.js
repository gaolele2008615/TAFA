// Pull only a small window ahead. A slow radio can retry a single
// immutable piece without discarding a previously downloaded car or map.
// Retry the manifest and Unity bootstrap as well as binary assets.
// A failed <script> element can't be reused. Avoid dynamic evaluation
// and leave the host page's script loader untouched.
const backoff=n=>new Promise(done=>setTimeout(done,340*n*n));
export async function manifest(){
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
export function installStreaming(paths,streams,notify,width=3){
 window.rainScript=src=>script(src).catch(err=>{notify(0,0,false,err);throw err});
 const assets=new Map();
 let goal=0,received=0;
 for(const [key,v] of Object.entries(streams)){
  assets.set(new URL(paths[key],document.baseURI).href,v);
  for(const p of v.parts)goal+=p[2];
 }
 const done=new Set(),pause=ms=>new Promise(r=>setTimeout(r,ms));
 async function read([file,bytes,packed]){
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
    let value;
    if(res.body?.getReader){
     const reader=res.body.getReader();value=new Uint8Array(bytes);let nread=0;
     while(true){
      const part=await reader.read();if(part.done)break;
      if(nread+part.value.length>bytes){await reader.cancel();throw Error('Invalid asset size')}
      value.set(part.value,nread);nread+=part.value.length;reset();
     }
     if(nread!==bytes)throw Error('Invalid asset length');
    }else value=new Uint8Array(await res.arrayBuffer());
    if(value.length!==bytes)throw Error('Invalid asset length');
    if(!done.has(file)){done.add(file);received+=packed;notify(received,goal)}
    return value;
   }catch(error){
    if(n===3)throw error;
    notify(received,goal,true);await pause(450*(n+1));
   }finally{clearTimeout(idle)}
  }
 }
 window.rainAsset=function(resource,init){
  const record=assets.get(new URL(resource,document.baseURI).href);
  if(!record)return fetch(resource,init);
  const {parts,mime}=record;
  const bytes=parts.reduce((a,b)=>a+b[1],0);
  let i=0,cancelled=false;
  const inFlight=new Map();
  // Reserve bandwidth for room updates during loading. Never buffer the entire
  // archive twice on mobile or expose a partial WASM module to Unity.
  function fill(){
   for(let j=i;j<Math.min(i+width,parts.length);j++){
    if(!inFlight.has(j))inFlight.set(j,read(parts[j]).then(value=>({value}),error=>({error})));
   }
  }
  const headers={'Content-Type':mime,'Content-Length':String(bytes)};
  if(!window.ReadableStream)return (async()=>{
   const output=new Uint8Array(bytes);let offset=0;
   for(const p of parts){output.set(await read(p),offset);offset+=p[1]}
   return new Response(output,{headers});
  })();
  const stream=new ReadableStream({
   async pull(ctrl){
    fill();const {value,error}=await inFlight.get(i);if(cancelled)return;
    if(error){ctrl.error(error);notify(received,goal,false,error);return}
    inFlight.delete(i++);ctrl.enqueue(value);
    if(i===parts.length)ctrl.close();else fill();
   },
   cancel(){cancelled=true;inFlight.clear()}
  });
  return Promise.resolve(new Response(stream,{headers}));
 };
}
