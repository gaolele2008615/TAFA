import {setup,names} from './garage.js?v=17';
import {localY} from './landscape.js?v=17';

const $=id=>document.getElementById(id);
const text=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value};
const set=(node,yes)=>node.setAttribute('aria-pressed',String(yes));
const show=(id,yes)=>$(id).hidden=!yes;
const paint=[['原厂',''],['竞速红','#df232e'],['深海蓝','#2f7cf0'],['日光黄','#fbd243'],['松石绿','#28a280'],['暮光紫','#ab5edf'],['珍珠白','#f6f8fa'],['曜石黑','#232a32'],['钛银','#b2bac1'],['熔岩橙','#fd7622']];
const rim=[['原厂',''],['亮银','#d7e3ec'],['墨黑','#2e323b'],['铜金','#c69154'],['冰蓝','#61c8e5'],['绯红','#f43437']];
const ride=['原厂','低 24 mm','高 25 mm'];
const manual=1,abs=2,tcs=4,esc=8,required=16;
const maxFlags=manual|abs|tcs|esc|required;
const electric=()=>setup.car===1||setup.car===3;
const flagName=['手动挡','ABS','TCS','ESC','强制离合'];
const warnings=['','转速过高，无法降挡','先踩离合','已到挡位极限','升挡 ↑'];
const lower=['BracketLeft','Minus','NumpadSubtract'],higher=['BracketRight','Equal','NumpadAdd'];
const clutchKeys=['ControlLeft','ControlRight','KeyQ'];
const styleKey=car=>'rain.v17.style.'+car;
function load(key,fallback,valid){
 try{
  const raw=localStorage.getItem(key);
  if(raw!==null&&/^\d+$/.test(raw)&&valid(Number(raw)))return Number(raw);
 }catch{}
 return fallback;
}
function save(key,n){try{localStorage.setItem(key,String(n))}catch{}}
const validStyle=n=>n>=0&&n<768&&(n&15)<paint.length&&((n>>4)&15)<rim.length;
// The room protocol carries one integer per vehicle. The lower nibble is
// paint, the next one is rim finish, and the high byte is the ride preset.
const styles=names.map((_,i)=>load(styleKey(i),0,validStyle));
export const finishFor=car=>styles[car]||0;
let flags=load('rain.v17.flags',abs|tcs,n=>n>=0&&n<=maxFlags);
const active=()=>electric()?flags&14:flags;
// Keep manual and clutch preferences when moving to a single-speed EV.
function rememberFlags(v){flags=v&maxFlags;save('rain.v17.flags',flags)}

export function workshop(host){
 const dialog=$('workshop'),dock=$('finishDock'),options=$('finishOptions');
 const hands=new Set(),pedal=$('clutch');
 let finger=null,pressure=0,paddle=0,pendingPressure=0,showDrive=false,inDrive=false;
 const driverManual=()=>!!(active()&manual);
 function palette(id,items,shift){
  const target=$(id);
  for(const [index,entry] of items.entries()){
   const [label,value]=Array.isArray(entry)?entry:[entry,null];
   const button=document.createElement('button');
   button.type='button';button.dataset.index=index;
   button.setAttribute('aria-label',label);button.title=label;
   if(value)button.style.setProperty('--swatch',value);else button.textContent=label;
   button.onclick=()=>{
    const style=(finishFor(setup.car)&~(15<<shift))|(index<<shift);
    changeStyle(style);
   };
   target.append(button);
  }
 }
 palette('paintChoices',paint,0);palette('rimChoices',rim,4);palette('rideChoices',ride,8);
 function changeStyle(value){
  styles[setup.car]=value;
  save(styleKey(setup.car),value);refreshStyle();
 }
 function refreshStyle(){
  const code=finishFor(setup.car),hue=code&15,wheels=(code>>4)&15,lift=code>>8;
  text('paintValue',paint[hue][0]);text('rimValue',rim[wheels][0]);
  for(const [id,idx] of [['paintChoices',hue],['rimChoices',wheels],['rideChoices',lift]])
   for(const b of $(id).children)set(b,+b.dataset.index===idx);
  $('tune').classList.toggle('custom',!!code);
  $('tune').style.setProperty('--paint',paint[hue][1]||rim[wheels][1]||'var(--gold)');
  $('tune').title=code?'调校 · '+paint[hue][0]+'车漆 · '+rim[wheels][0]+'轮毂 · '+ride[lift]+'高度':'车辆改装、手动挡与驾驶辅助';
 }
 const observer=new MutationObserver(()=>refreshStyle());
 observer.observe($('vehicles'),{attributes:true,attributeFilter:['data-selected']});
 refreshStyle();
 function docked(yes){
  dock.hidden=!yes;
  $('tuneShow').setAttribute('aria-expanded',String(yes));
  $('inspection').classList.toggle('choosing',yes);
  if(yes){$('finishMount').append(options);refreshStyle()}
  else if(options.parentElement!==$('stylePage'))$('stylePage').prepend(options);
 }
 $('tuneShow').onclick=()=>docked(dock.hidden);
 $('finishDone').onclick=()=>docked(false);
 function reflect(){
  const gear=driverManual(),ev=electric(),require=gear&&!!(flags&required);
  set($('gearAuto'),!gear);set($('gearManual'),gear);
  set($('requireClutch'),require);
  $('gearManual').disabled=ev;$('requireClutch').disabled=!gear;
  text('gearAuto',ev?'固定单速':'自动挡');
  text('shiftNote',ev?'纯电车型为单速传动，驾驶辅助仍可独立设置。':
   !gear?'自动换挡。切换手动挡后可使用拨片和离合器。':
   (host.touch?'点 − 或 + 换挡，按住离合后上滑可逐渐接合。':'按 [ 降挡，按 ] 升挡。按住 Ctrl 或 Q 踩离合。')+
   (require?'换挡前须先分离离合。':'可直接拨片换挡。'));
  for(const b of $('aids').children){
   const yes=!!(flags&+b.dataset.flag);
   set(b,yes);b.querySelector('em').textContent=yes?'开启':'关闭';
  }
 }
 function changeFlags(n){
  if(n!==flags){release();rememberFlags(n)}
  reflect();
 }
 $('gearAuto').onclick=()=>changeFlags(flags&~manual);
 $('gearManual').onclick=()=>changeFlags(flags|manual);
 $('requireClutch').onclick=()=>changeFlags(flags^required);
 for(const b of $('aids').children)b.onclick=()=>changeFlags(flags^+b.dataset.flag);
 function page(driving){
  showDrive=driving;
  show('stylePage',!driving);show('handlingPage',driving);show('previewCar',!driving);
  set($('showHandling'),driving);set($('showStyle'),!driving);
  text('tuneReset',driving?'恢复默认':'恢复原厂');
  $('tuneBody').scrollTop=0;
 }
 function open(live){
  if(dialog.open||live&&!host.canTune())return;
  inDrive=live;
  if(live)host.before();
  text('tuneModel',names[setup.car]);text('tuneTitle',live?'驾驶设置':'车辆调校');
  show('tuneRunning',live&&host.online());show('tuneNav',!live);
  refreshStyle();reflect();page(live);
  dialog.showModal();
  $('tuneBody').scrollTop=0;
 }
 function close(resume=true){
  docked(false);
  if(!dialog.open)return;
  dialog.close();release();
  if(inDrive&&resume)host.after();
  inDrive=false;
 }
 $('showStyle').onclick=()=>page(false);
 $('showHandling').onclick=()=>page(true);
 $('tune').onclick=()=>open(false);
 $('tuneLive').onclick=()=>open(true);
 $('tuneDone').onclick=$('tuneClose').onclick=()=>close();
 dialog.oncancel=e=>{e.preventDefault();close()};
 $('tuneReset').onclick=()=>showDrive?changeFlags(abs|tcs):changeStyle(0);
 $('previewCar').onclick=()=>{close();host.preview()};
 function press(amount){
  pressure=amount;
  pedal.classList.toggle('pressed',amount>0);
  pedal.style.setProperty('--pressure',Math.round(100*amount)+'%');
  text('clutch',amount>0&&amount<.99?Math.round(100*amount)+'%':'离合');
 }
 function release(){
  const id=finger?.id;
  finger=null;hands.clear();press(0);paddle=pendingPressure=0;
  if(id!==undefined&&pedal.hasPointerCapture?.(id))pedal.releasePointerCapture(id);
 }
 const pedalValue=()=>hands.size?1:pressure;
 function shift(n){
  if(!driverManual()||!host.canTune())return;
  paddle=n;
  // A very brief tap may begin and end between two display frames.
  pendingPressure=pedalValue();
 }
 for(const [id,n] of [['gearDown',-1],['gearUp',1]]){
  $(id).onpointerdown=e=>{if(e.button===0){e.preventDefault();shift(n)}};
  $(id).onclick=e=>{if(!e.detail)shift(n)};
 }
 pedal.onpointerdown=e=>{
  if(e.button!==0||finger||!driverManual()||!host.canTune())return;
  e.preventDefault();finger={id:e.pointerId,x:e.clientX,y:e.clientY};
  try{pedal.setPointerCapture(e.pointerId)}catch{}
  press(1);
 };
 pedal.onpointermove=e=>{
  if(e.pointerId!==finger?.id)return;
  const dy=-localY(e.clientX-finger.x,e.clientY-finger.y);
  press(1-Math.min(1,Math.max(0,(dy-6)/65)));
 };
 const end=e=>{if(e.pointerId===finger?.id){finger=null;press(0)}};
 pedal.onlostpointercapture=end;
 for(const ev of ['pointerup','pointercancel'])addEventListener(ev,end);
 $('paddles').oncontextmenu=e=>e.preventDefault();
 addEventListener('keyup',e=>hands.delete(e.code),true);
 addEventListener('blur',release);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)release()});
 function key(e){
  if(dialog.open)return true;
  if(!dock.hidden&&e.code==='Escape'){e.preventDefault();docked(false);return true}
  if(!host.canTune()||e.metaKey||e.altKey)return false;
  const code=e.code;
  if(/^F[1-5]$/.test(code)){
   e.preventDefault();if(e.repeat)return true;
   const index=Number(code[1])-1,bit=1<<index;
   if(electric()&&(bit===manual||bit===required)){host.notice('纯电车型为固定单速');return true}
   if(bit===required&&!driverManual()){host.notice('请先切换到手动挡');return true}
   changeFlags(flags^bit);
   host.notice(index===0?(driverManual()?'手动挡':'自动挡'):flagName[index]+(flags&bit?' · 开启':' · 关闭'));
   return true;
  }
  if(!driverManual())return false;
  if(clutchKeys.includes(code)){
   e.preventDefault();if(!e.repeat)hands.add(code);return true;
  }
  const n=lower.includes(code)?-1:higher.includes(code)?1:0;
  if(!n)return false;
  e.preventDefault();if(!e.repeat)shift(n);return true;
 }
 function read(a,style,driving){
  a[196]=active();a[197]=driving?paddle:0;
  a[198]=driving?Math.max(pedalValue(),pendingPressure):0;
  a[199]=style;
  paddle=pendingPressure=0;
 }
 const tyre=(name,t,w)=>name+Math.round(t)+'° '+Math.round(100*w)+'%';
 let cueValue='',gearMode=-1,lastSample=0;
 function hud(a,time){
  const isManual=!!(a[176]&manual);
  if(gearMode!==Number(isManual)){
   gearMode=Number(isManual);
   show('paddles',isManual);$('hud').classList.toggle('stick',isManual);
  }
  const hint=warnings[a[184]],aids=a[183];
  const signal=hint||(a[178]>.55?'离合已分离':aids?[(aids&abs)&&'ABS',(aids&tcs)&&'TCS',(aids&esc)&&'ESC'].filter(Boolean).join(' · ')+' 介入':'');
  if(signal!==cueValue){cueValue=signal;text('drivingCue',signal);show('drivingCue',!!signal)}
  if(time>=lastSample){
   lastSample=time+180;
   text('frontTyre',tyre('前 ',a[179],a[181]));
   text('rearTyre',tyre('后 ',a[180],a[182]));
   $('frontTyre').classList.toggle('hot',a[179]>98||a[181]>.6);
   $('rearTyre').classList.toggle('hot',a[180]>98||a[182]>.6);
  }
 }
 return {key,open,close,release,read,hud,docked,get opened(){return dialog.open},get controlHeld(){return hands.has('ControlLeft')||hands.has('ControlRight')}};
}
