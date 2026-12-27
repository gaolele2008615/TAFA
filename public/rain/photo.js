import {viewport,localX,localY} from './landscape.js?v=17';

const $=id=>document.getElementById(id);
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
const touch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
const put=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value};
const pressed=(id,on)=>$(id).setAttribute('aria-pressed',String(on));
const signed=(value,digits=0)=>{const n=Number(value.toFixed(digits));return (n>0?'+':'')+n.toFixed(digits)};

export function photographer(host){
 const root=document.createElement('section');
 root.id='photoStudio';root.hidden=true;
 root.setAttribute('aria-label','自由摄影');root.setAttribute('role','region');
 root.innerHTML=`
  <div id="photoField" tabindex="-1" aria-label="拖动画面转动镜头，滚轮或双指缩放"></div>
  <div id="photoGrid" hidden></div>
  <div class="photoTop">
   <div class="photoTitle"><i></i><strong>自由摄影</strong><small id="photoMode"></small></div>
   <div class="photoTools"><button id="photoGuides" title="构图网格 G">网格</button>
    <button id="photoWipe" title="清除镜头雨滴，保留车窗雨水 V">净镜</button>
    <button id="photoHide" title="隐藏界面，轻点画面或按 H 恢复">隐藏</button>
    <button id="photoClose" title="返回驾驶 K 或 Esc">返回驾驶</button>
   </div>
  </div>
  <div class="photoDock">
   <div id="photoMove">
    <div id="photoStick" role="group" aria-label="拖动摇杆移动摄影机"><span></span></div>
    <div class="photoLift"><button id="photoUp" aria-label="升高摄影机">升</button><button id="photoDown" aria-label="降低摄影机">降</button></div>
   </div>
   <div id="photoPanel">
    <div class="photoStatus"><span id="photoGlass"></span><span id="photoHint"></span></div>
    <div class="photoRow">
     <div class="photoLenses" role="group" aria-label="预设机位">
      <button data-photo="1" title="车尾三分之四视角 1">车尾</button>
      <button data-photo="3" title="前脸低机位 2">低位</button>
      <button data-photo="4" title="高机位 3">俯拍</button>
      <button data-photo="2" id="photoGroup" title="广角取景，联机时包括附近车友 4">合影</button>
     </div>
     <button id="photoOrbit" title="切换环绕与自由视角 Tab">环绕</button>
     <button id="photoAdjust" aria-expanded="false" aria-controls="photoSettings">调节</button>
    </div>
    <div id="photoSettings" hidden>
     <div class="photoDial"><span>焦距</span><button data-dial="zoom" data-step="-1" aria-label="缩短焦距">−</button><output id="photoMm"></output><button data-dial="zoom" data-step="1" aria-label="加长焦距">+</button></div>
     <div class="photoDial"><span>倾斜</span><button data-dial="bank" data-step="-1" aria-label="向左倾斜">−</button><output id="photoBank"></output><button data-dial="bank" data-step="1" aria-label="向右倾斜">+</button></div>
     <div class="photoDial"><span>曝光</span><button data-dial="ev" data-step="-1" aria-label="降低曝光">−</button><output id="photoEv"></output><button data-dial="ev" data-step="1" aria-label="增加曝光">+</button></div>
     <button id="photoReset">复位</button>
    </div>
   </div>
   <button id="photoShutter" aria-label="拍照并生成 PNG" title="拍摄无界面原图 空格"><i></i><span>拍照</span></button>
  </div>
  <div id="photoPrint" hidden>
   <button id="photoZoom" aria-label="查看照片"><img id="photoProof" alt="本次拍摄的照片" draggable="false"></button>
   <div><span id="photoSize"></span><a id="photoDownload">下载原图</a></div>
   <button id="photoDismiss" aria-label="收起照片">×</button>
  </div>
  <div id="photoReview" hidden>
   <img id="photoLarge" alt="无界面的实拍原图">
   <div><a id="photoSave">下载原图</a><span>也可长按图片保存</span><button id="photoBack">继续取景</button></div>
  </div>
  <div id="photoAlert" role="status" hidden></div>`;
 document.body.append(root);
 const field=$('photoField'),paper=$('photoPrint'),review=$('photoReview'),dials=$('photoSettings');
 const trigger=$('photoShutter'),stick=$('photoStick'),canvas=$('track');
 const presets=[...root.querySelectorAll('[data-photo]')];
 let active=false,uncluttered=false,live=false,orbit=true,wipe=true,grid=false,quiet=false,entered=false;
 let u=0,v=0,ax=0,ay=0,zoom=0,bank=0,ev=0,cut=0,joyId=null;
 let issued=0,queued=0,waiting=0,retries=0,deadline,noteTimer,uri,started=0,updateAt=0;
 const down=new Set(),fingers=new Map(),lift=new Map(),repeat=new Map();
 const localPoint=e=>({x:localX(e.clientX,e.clientY),y:localY(e.clientX,e.clientY)});
 const msg=value=>{
  clearTimeout(noteTimer);put('photoAlert',value);$('photoAlert').hidden=false;
  noteTimer=setTimeout(()=>$('photoAlert').hidden=true,2800);
 };
 function release(){
  down.clear();fingers.clear();lift.clear();joyId=null;u=v=ax=ay=zoom=bank=ev=0;
  stick.firstElementChild.style.transform='';
  for(const timer of repeat.values())clearTimeout(timer);
  repeat.clear();
 }
 function showTools(value){
  dials.hidden=!value;$('photoAdjust').setAttribute('aria-expanded',String(value));
 }
 function netHud(value){
  uncluttered=!!value;document.body.classList.toggle('noDials',uncluttered);
  if(uncluttered)canvas.focus({preventScroll:true});
 }
 function clean(){
  if(active){hide(!quiet);return}
  if(uncluttered||host.canClean())netHud(!uncluttered);
 }
 function hide(value){
  release();quiet=value;root.classList.toggle('noUi',quiet);
  if(quiet)field.focus({preventScroll:true});
 }
 // Invisible pedals and wheel retain touch handling. Tapping the rest
 // of the viewport returns the controls without firing an unseen button.
 document.addEventListener('pointerdown',e=>{
  if(!uncluttered||e.target.closest('#wheel,[data-key],#touch button'))return;
  netHud(false);e.preventDefault();e.stopPropagation();
 },true);
 function releasePrint(){
  if(uri){URL.revokeObjectURL(uri);uri=null}
  review.hidden=paper.hidden=true;
  for(const id of ['photoProof','photoLarge'])$(id).removeAttribute('src');
  for(const id of ['photoDownload','photoSave'])$(id).removeAttribute('href');
 }
 function sync(){
  $('photoGrid').hidden=!grid;
  pressed('photoGuides',grid);pressed('photoWipe',wipe);pressed('photoOrbit',orbit);
  put('photoOrbit',orbit?'环绕':'自由');
  put('photoHint',touch?(orbit?'拖动环绕 · 双指变焦':'拖动转向 · 双指变焦'):'WASD 移动　Q / E 升降　滚轮变焦　Tab 切换');
 }
 function open(){
  if(active)return;
  if(!host.canOpen()){host.notice('请在单人驾驶或好友巡游中拍照');return}
  const a=host.data();live=a[31]===3;
  if(live&&Math.abs(a[3])>.4){host.notice('请先停车，再和车友合影');return}
  host.before();netHud(false);releasePrint();hide(false);showTools(false);
  started=performance.now();active=true;entered=false;trigger.disabled=true;
  root.hidden=false;document.body.classList.add('photographing');
  grid=false;wipe=orbit=true;cut=live?2:1;updateAt=0;sync();
  root.classList.toggle('photoTouch',touch);
  $('photoAlert').hidden=true;
  put('photoMode',live?'实时巡游':'已定格');put('photoGroup',live?'合影':'远景');
  put('photoGlass','取景中');field.focus({preventScroll:true});
 }
 function close(restore=true){
  netHud(false);
  if(!active)return;
  active=false;entered=false;queued=waiting=0;clearTimeout(deadline);clearTimeout(noteTimer);
  release();releasePrint();root.hidden=true;
  document.body.classList.remove('photographing');
  if(restore)host.after();
 }
 function settle(serial,error){
  if(!active||waiting!==serial)return;
  waiting=queued=0;clearTimeout(deadline);trigger.disabled=false;
  if(error){hide(false);msg('读取画面失败，本次照片未保存。请稍后再试。')}
 }
 function retry(serial){
  if(!active||serial!==waiting)return;
  if(retries>=2){settle(serial,true);return}
  retries++;queued=serial;
 }
 function hasPicture(still){
  // Check only the shutter frame. A lost or discarded WebGL buffer
  // can encode as a perfectly valid, transparent or all-black PNG.
  const probe=document.createElement('canvas');probe.width=12;probe.height=8;
  const ctx=probe.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(still,0,0,12,8);
  const pixels=ctx.getImageData(0,0,12,8).data;
  let opaque=0,peak=0;
  for(let i=0;i<pixels.length;i+=4){
   if(pixels[i+3]<128)continue;
   opaque++;peak=Math.max(peak,pixels[i],pixels[i+1],pixels[i+2]);
  }
  return opaque>=76&&peak>4;
 }
 function shoot(){
  if(!active||!entered||waiting||!review.hidden)return;
  issued=issued%100000+1;
  const serial=waiting=queued=issued;trigger.disabled=true;retries=0;
  $('photoAlert').hidden=true;
  deadline=setTimeout(()=>settle(serial,true),9000);
 }
 // Unity's managed end-of-frame callback precedes the final WebGL blit.
 // Take a copy after the renderer returns, before browser compositing.
 window.rainPhoto=serial=>queueMicrotask(()=>{
  if(!active||serial!==waiting)return;
  const width=canvas.width,height=canvas.height;
  try{
   const still=document.createElement('canvas');still.width=width;still.height=height;
   still.getContext('2d').drawImage(canvas,0,0);
   if(!hasPicture(still)){retry(serial);return}
   still.toBlob(blob=>{
    if(!active||waiting!==serial)return;
    if(!blob||blob.size<67){retry(serial);return}
    try{
     releasePrint();uri=URL.createObjectURL(blob);
     const file='Rainline-'+new Date().toISOString().replace(/[:.]/g,'-')+'.png';
     $('photoProof').src=uri;
     put('photoSize',width+' × '+height+'  ·  PNG');
     for(const id of ['photoDownload','photoSave']){
      $(id).href=uri;$(id).download=file;
     }
     settle(serial,false);paper.hidden=false;
     if(!touch){try{$('photoDownload').click()}catch{}}
     else if(quiet)hide(false);
    }catch{settle(serial,true)}
   },'image/png');
  }catch{retry(serial)}
 });
 const look=()=>{
  const points=[...fingers.values()];if(points.length<2)return 0;
  return Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);
 };
 field.onpointerdown=e=>{
  if(e.button!==0||fingers.size>1)return;
  e.preventDefault();
  if(quiet){hide(false);return}
  const point=localPoint(e);fingers.set(e.pointerId,point);field.setPointerCapture(e.pointerId);
 };
 field.onpointermove=e=>{
  const prior=fingers.get(e.pointerId);if(!prior)return;
  const distance=look(),next=localPoint(e);
  fingers.set(e.pointerId,next);
  if(fingers.size>1){if(distance>8&&look()>8)zoom+=Math.log(look()/distance);return}
  ax+=210*(next.x-prior.x)/Math.max(360,viewport.width);
  ay+=105*(next.y-prior.y)/Math.max(260,viewport.height);
 };
 field.onlostpointercapture=field.onpointerup=field.onpointercancel=e=>fingers.delete(e.pointerId);
 field.oncontextmenu=e=>e.preventDefault();
 field.addEventListener('wheel',e=>{e.preventDefault();zoom-=clamp(e.deltaY*(e.deltaMode?.026:.0017),-.45,.45)},{passive:false});
 const moveStick=e=>{
  if(e.pointerId!==joyId)return;
  const r=stick.getBoundingClientRect(),dx=e.clientX-r.x-r.width/2,dy=e.clientY-r.y-r.height/2;
  const radius=r.width*.34,k=Math.max(radius,Math.hypot(dx,dy),1);
  u=localX(dx,dy)/k;v=-localY(dx,dy)/k;
  stick.firstElementChild.style.transform='translate('+u*radius+'px,'+-v*radius+'px)';
 };
 stick.onpointerdown=e=>{
  if(joyId!==null)return;
  e.preventDefault();stick.setPointerCapture(e.pointerId);joyId=e.pointerId;moveStick(e);
 };
 stick.onpointermove=moveStick;
 stick.onlostpointercapture=stick.onpointercancel=stick.onpointerup=e=>{
  if(e.pointerId===joyId){joyId=null;u=v=0;stick.firstElementChild.style.transform=''}
 };
 for(const id of ['photoUp','photoDown']){
  const b=$(id);
  b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);lift.set(e.pointerId,id==='photoUp'?1:-1)};
  b.onlostpointercapture=b.onpointercancel=b.onpointerup=e=>lift.delete(e.pointerId);
 }
 for(const b of root.querySelectorAll('[data-dial]')){
  const step=()=>{
   const sign=Number(b.dataset.step);
   if(b.dataset.dial==='zoom')zoom+=sign*.079;
   if(b.dataset.dial==='bank')bank+=sign;
   if(b.dataset.dial==='ev')ev+=sign*.1;
  };
  b.onpointerdown=e=>{
   e.preventDefault();b.setPointerCapture(e.pointerId);step();
   const pulse=()=>{if(repeat.has(e.pointerId)){step();repeat.set(e.pointerId,setTimeout(pulse,85))}};
   repeat.set(e.pointerId,setTimeout(pulse,360));
  };
  b.onlostpointercapture=b.onpointercancel=b.onpointerup=e=>{
   clearTimeout(repeat.get(e.pointerId));repeat.delete(e.pointerId);
  };
  b.onclick=e=>{if(!e.detail)step()};
 }
 const select=id=>{cut=id;orbit=true;bank=zoom=0;sync();showTools(false)};
 for(const b of presets)b.onclick=()=>select(Number(b.dataset.photo));
 $('photoOrbit').onclick=()=>{orbit=!orbit;sync()};
 $('photoWipe').onclick=()=>{wipe=!wipe;sync()};
 $('photoGuides').onclick=()=>{grid=!grid;sync()};
 $('photoHide').onclick=()=>hide(true);
 $('photoClose').onclick=()=>close();
 $('photoAdjust').onclick=()=>showTools(dials.hidden);
 $('photoReset').onclick=()=>{ev=-host.data()[205];select(live?2:1)};
 $('photoDismiss').onclick=()=>paper.hidden=true;
 $('photoZoom').onclick=()=>{release();$('photoLarge').src=uri;review.hidden=false};
 $('photoBack').onclick=()=>{review.hidden=true;field.focus({preventScroll:true})};
 trigger.onclick=shoot;
 function key(e){
  const c=e.code;
  if(e.ctrlKey||e.metaKey||e.altKey)return active;
  if(!active){
   if(c==='KeyU'&&(uncluttered||host.canClean())){
    e.preventDefault();if(!e.repeat)clean();return true;
   }
   if(uncluttered&&['KeyI','KeyP','Backspace','Escape','KeyK'].includes(c))netHud(false);
   return false;
  }
  e.preventDefault();
  if(!review.hidden){
   if(['Escape','Backspace','KeyK','Enter'].includes(c))$('photoBack').click();
   return true;
  }
  if(e.repeat)return true;
  if(['Backspace','Escape','KeyK'].includes(c))close();
  else if(c==='Space'||c==='Enter')shoot();
  else if(c==='Tab')$('photoOrbit').click();
  else if(c==='KeyH'||c==='KeyU')hide(!quiet);
  else if(c==='KeyG')$('photoGuides').click();
  else if(c==='KeyV')$('photoWipe').click();
  else if(c==='KeyR')$('photoReset').click();
  else if(/^Digit[1-4]$/.test(c))select([1,3,4,2][Number(c.slice(-1))-1]);
  else down.add(c);
  return true;
 }
 addEventListener('keyup',e=>down.delete(e.code),true);
 addEventListener('blur',release);
 document.addEventListener('visibilitychange',release);
 const pair=(p,n)=>Number(down.has(p))-Number(down.has(n));
 let inputTime=0;
 function read(a){
  if(!active)return;
  const now=performance.now(),dt=clamp((now-inputTime)/1000,0,.055);
  inputTime=now;
  // No steering, shift or pedal events while the same socket keeps
  // publishing our parked car and receiving nearby drivers.
  a[3]=live?16:0;a[4]=a[127]=a[193]=a[197]=a[198]=0;
  a[200]=1;a[201]=cut;a[202]=Number(orbit);
  a[203]=u+pair('KeyD','KeyA');a[204]=pair('KeyE','KeyQ');a[205]=v+pair('KeyW','KeyS');
  for(const altitude of lift.values())a[204]+=altitude;
  a[206]=ax+55*dt*pair('ArrowRight','ArrowLeft');a[207]=ay+55*dt*pair('ArrowDown','ArrowUp');
  a[208]=zoom;a[209]=bank+18*dt*pair('KeyL','KeyJ');a[210]=ev+1.07*dt*pair('KeyX','KeyZ');
  a[211]=queued;a[212]=Number(down.has('ShiftLeft')||down.has('ShiftRight'));a[213]=Number(wipe);
  cut=ax=ay=zoom=bank=ev=queued=0;
 }
 function frame(a,now){
  if(uncluttered&&!host.canClean())netHud(false);
  if(!active)return false;
  if(!a[197]){
   if(entered||now-started>2300){close();host.notice(live?'请停车后再拍照':'摄影机暂时不可用')}
   return true;
  }
  if(!entered){entered=true;trigger.disabled=false}
  if(now>=updateAt){
   updateAt=now+65;
   put('photoGlass',Math.round(a[198])+' mm　'+a[200].toFixed(1)+' m　'+signed(a[205],1)+' EV');
   put('photoMm',Math.round(a[198])+' mm');put('photoBank',signed(a[199])+'°');put('photoEv',signed(a[205],1));
   if(live)put('photoMode','附近 '+a[201]+' 辆');
   for(const b of presets)b.setAttribute('aria-pressed',String(Number(b.dataset.photo)===a[202]));
  }
  return true;
 }
 return {open,close,read,frame,key,clean,get active(){return active}};
}
