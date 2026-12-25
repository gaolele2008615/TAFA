import {installStreaming,manifest,script} from './stream.js';
import {testBay} from './lab.js';
import {setup,lamps,rains,names,routes,paint,remember,setNight} from './garage.js';
import {walk} from './walk.js';
import {Room} from './room.js';
import {unlock as wakeAudio,silence as stopAudio,mix as playAudio} from './motor.js';
// Some embedded mobile browsers provide a disabled AudioContext. Gameplay
// and the three-finger controls must remain available on those devices.
let blocked=false;
const safe=fn=>(...args)=>{if(blocked)return;try{return fn(...args)}catch{blocked=true}};
const unlock=safe(wakeAudio),silence=safe(stopAudio),mix=safe(playAudio);
const $=id=>document.getElementById(id), show=(id,yes)=>$(id).hidden=!yes, txt=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v};
const click=(id,f)=>$(id).onclick=f;
const colour=['#f7f6f1','#4cbaff','#ffac41','#5fefa8'];
const pad=(v,n=2)=>String(v).padStart(n,'0');
const stamp=n=>{n=Math.max(0,Math.floor(n*100));return pad(Math.floor(n/6000))+':'+pad(Math.floor(n/100)%60)+'.'+pad(n%100)};
let mode=0,serial=1,held=0,pulse=0,ready=false,loading,game,room=null,muted=false,low=matchMedia('(pointer:coarse)').matches;
let scene={...setup};
let wanted=0,frame=new Float32Array(128),sendAt=0,noticeAt=0,paintAt=0,showFps=false,round=0,dialogType='',lastStatus='',raceStarted=0;
const touch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
document.documentElement.classList.toggle('touch',touch);
const track=$('track'),keys={KeyW:1,ArrowUp:1,KeyS:2,ArrowDown:2,KeyA:4,ArrowLeft:4,KeyD:8,ArrowRight:8,Space:16,KeyH:32};
const tags=Array.from({length:4},(_,i)=>{let el=document.createElement('span');el.className='tag';el.style.setProperty('--paint',colour[i]);el.hidden=true;$('tags').append(el);return el});
const isHost=()=>room&&room.state?.host===room.id;
const isMulti=()=>!!room&&mode>=2&&mode<=3;
const self=()=>room?.state?.players.find(p=>p.id===room.id);
function clearPanel(){if($('panel').open)$('panel').close();dialogType=''}
function notice(v){if(!mode){txt('status',v);return}txt('toast',v);noticeAt=performance.now()+2300}
let reviewing=false;
function showReview(now){
 if(reviewing===now)return;
 reviewing=now;held=0;
 show('review',now);show('hud',!now&&!!mode&&mode<5);
 document.body.classList.toggle('inReview',now);$('review').classList.remove('clean');
 if(now)silence()
}
let carryDamage=-1;
function setMode(m,reset=true){
 showReview(false);
 if(reset){serial++;held=pulse=0;lastPanels.fill(0);impactPart=-1}
 mode=m;sendAt=0;show('lobby',!m);show('hud',!!m);document.body.classList.toggle('play',!!m);
 show('testCar',!m);show('proving',m===6);show('damageNote',false);
 show('inspect',!m);show('inspection',m===5);show('hud',!!m&&m<5);
 document.body.classList.toggle('displayMode',m>=5);
 if(m===6){silence();lab.open()}
 if(m===5){silence();viewer.open()}
 paint();show('pause',m===1);show('raceTime',!room||isHost());show('raceRain',!room||isHost());show('help',!m);show('ranking',!!room);
 show('slip',false);show('count',false);txt('toast','');txt('hint','');txt('raceRain',rains[setup.rain]);clearPanel();
 if(m){track.focus({preventScroll:true});fit()}else silence();
}
function home(msg=''){
 room?.close();room=null;round=0;wanted=0;setMode(0);
 show('home',true);show('actions',true);show('garage',false);show('loading',false);show('join',false);show('demo',true);
 paint();txt('status',msg);txt('code','');$('code').value='';
 history.replaceState(null,'',location.pathname);for(const el of tags)el.hidden=true;
}
function fit(){
 if(innerWidth<2||innerHeight<2)return;
 const cap=touch?(low?1152:1440):1920;
 const width=Math.max(1,Math.round(Math.min(cap,innerWidth*Math.min(devicePixelRatio||1,touch?2.1:1.5),(touch?cap:1080)*innerWidth/Math.max(innerHeight,1))));
 const height=Math.max(1,Math.round(width*innerHeight/innerWidth));
 if(track.width!==width||track.height!==height){track.width=width;track.height=height}
}
new ResizeObserver(fit).observe(document.documentElement);window.addEventListener('pageshow',fit);window.addEventListener('resize',fit);window.visualViewport?.addEventListener('resize',fit);fit();
function progress(n){$('amount').textContent=Math.round(n)+'%';$('loading').querySelector('progress').value=n;}
function status(s){txt('status',s)}
async function prepare(){
 scene={...setup};serial++;$('lobby').scrollTop=0;
 show('loading',true);show('cancelLoad',!room);progress(ready?94:1);
 txt('loadText','载入'+routes[scene.course]);
 await boot();
 const since=performance.now();
 while(frame[30]!==serial||frame[55]!==scene.car||frame[56]!==scene.course){
  if(!wanted)return;
  if(performance.now()-since>60000)throw Error('scene load timeout');
  await new Promise(ok=>setTimeout(ok,40));
 }
 progress(100);show('loading',false);
}
// On desktop WebKit, discarding Unity's offscreen colour targets stalls
// the GPU queue. WebGL 2 permits ignoring these hints. Leave depth-only,
// stencil, default framebuffer and all other contexts on their native path.
function tuneMacWebKit(canvas){
 if(touch||navigator.vendor!=='Apple Computer, Inc.'||!navigator.userAgent.includes('Macintosh')||
    !navigator.userAgent.includes('AppleWebKit/')||navigator.userAgent.includes('Mobile/'))return;
 try{
  const gl=canvas.getContext('webgl2'),discard=gl?.invalidateFramebuffer;
  if(typeof discard!=='function'||Object.hasOwn(gl,'invalidateFramebuffer'))return;
  Object.defineProperty(gl,'invalidateFramebuffer',{configurable:true,writable:true,value:function(target,attachments){
   if(this===gl&&target===gl.FRAMEBUFFER&&Array.isArray(attachments)&&attachments[0]===gl.COLOR_ATTACHMENT0&&
      (attachments.length===1||(attachments.length===2&&attachments[1]===gl.DEPTH_ATTACHMENT)))return;
   return discard.apply(this,arguments);
  }});
 }catch{
  // Contexts that disallow an instance override can still run unchanged.
 }
}
function boot(){
 if(ready)return Promise.resolve();
 if(loading)return loading;
 show('loading',true);show('cancelLoad',!room);progress(1);
 loading=(async()=>{
  const {loader,streams,release,...paths}=await manifest();
  if(release!==14||!streams)throw Error('version');
  if(!window.WebAssembly||!window.WebGL2RenderingContext)throw Error('webgl');
  let pct=1,abortLoad,watch;
  const rearm=()=>{
   clearTimeout(watch);
   watch=setTimeout(()=>abortLoad(Error('stalled')),125000);
  };
  const rejected=new Promise((_,fail)=>{abortLoad=fail});
  installStreaming(paths,streams,(bytes,total,retry,err)=>{
   if(err){abortLoad(Error('download'));return}
   rearm();pct=Math.max(pct,bytes*90/total);
   progress(pct);
   const mb=n=>(n/1048576).toFixed(1);
   txt('loadText',retry?'网络波动，正在重试…':bytes===total?'正在准备赛道…':'载入资源　'+mb(bytes)+' / '+mb(total)+' MB');
  },room||touch?2:3);
  await script(loader);
  rearm();try{
  const engine=window.createUnityInstance(track,{...paths,companyName:'Rainline',productName:'Rainline',productVersion:'14.0',devicePixelRatio:1,matchWebGLToCanvasSize:false,
   showBanner:(m,t)=>{if(t==='error'){console.error(m);abortLoad(Error('bootstrap'))}}},v=>{if(v>.89&&pct>85){progress(Math.max(pct,v*96));txt('loadText','准备车辆与场景')}});
  game=await Promise.race([engine,rejected]);
  tuneMacWebKit(track);
  }finally{clearTimeout(watch)}
  await new Promise((ok,fail)=>{
   let since=performance.now();
   function check(){if(frame[30]>0){ok();return}if(performance.now()-since>55000){fail(Error('timeout'));return}setTimeout(check,80)}check()
  });
  ready=true;
 })().catch(e=>{window.rainError(e.message==='webgl'?'浏览器未提供 WebGL 2。请用系统浏览器打开后再试。':'未能载入比赛。请检查网络，或用系统浏览器重新打开。');throw e});return loading;
}
async function launch(m){
 unlock();wanted=m;remember();show('home',false);status('');
 if(!ready){show('loading',true);show('cancelLoad',true)}
 try{
  await prepare();
  if(wanted===m&&!room){
   setMode(m);
   // A shared cockpit link is opt-in. Never move a driver or an invited
   // player without their initial choice to start solo or watch the demo.
   const shared=new URLSearchParams(location.search);
   if((m===1||m===4)&&!location.hash&&frame[15]===1&&scene.course===8&&
      shared.get('route')==='deep'&&shared.get('view')==='driver')pulse|=1;
   notice(touch?(m===4?'赛道演示 · 点油门亲自驾驶':'按住油门起步，按住刹车可倒车'):m===4?'赛道演示 · 按 R 亲自驾驶':'按 W 起步　·　Tab 切换视角')
  }
 }
 catch(e){console.error(e);home('载入失败，请刷新网页并确认浏览器支持 WebGL 2。')}
}
function setupRoom(join){
 const code=$('code').value.trim().toUpperCase();
 if(join&&!/^[A-HJ-NP-Z2-9]{6}$/.test(code)){status('请输入完整的 6 位房间码');return}
 unlock();let name=$('name').value.trim();try{localStorage.setItem('rain.name',name)}catch{}
 wanted=2;show('home',false);show('garage',true);txt('pin','······');txt('members','');$('share').disabled=true;$('start').disabled=true;$('weather').disabled=true;txt('start','连接中');status('正在连接房间…');
 const r=room=new Room((type,v)=>{
  if(r!==room)return;
  if(type==='lost'){home(v);return}
  if(type==='info'){if(mode)notice(v);else status(v);return}
  if(type==='welcome'){
   Object.assign(setup,{car:v.car,course:v.course,rain:v.rain,night:v.night,lights:v.lights});paint();
   if(!r.params.loaded){
   history.replaceState(null,'',location.pathname+'#'+v.code);txt('pin',v.code);$('share').disabled=false;status('');
    show('loading',true);show('cancelLoad',false);
    prepare().then(()=>{if(room===r)r.ready()}).catch(e=>{console.error(e);if(room===r)home('赛道载入失败，请刷新重试。')});
   }
  }
  if(type==='room')syncRoom(v);
 });
 r.open({t:join?'join':'create',code,name,loaded:false,...setup});
}
function syncRoom(r){
 const changing=setup.rain!==r.rain||setup.night!==r.night;
 if(setup.night!==r.night)setNight(r.night);
 setup.rain=r.rain;setup.course=r.course;
 if(changing&&mode)notice((setup.night?'夜晚':'白天')+'  /  '+rains[setup.rain]);
 paint();show('raceRain',isHost());show('raceTime',isHost());$('weather').disabled=$('roomTime').disabled=!isHost();
 if(r.phase==='wait'){
  if(mode)setMode(0);round=0;show('home',false);show('garage',true);
  const start=r.players.length>=2&&r.players.every(p=>p.online&&p.ready);
  $('members').replaceChildren(...r.players.map(p=>{
   const line=document.createElement('div');line.className='member';line.style.setProperty('--paint',colour[p.id]);
   const label=document.createElement('span'),tag=document.createElement('b'),note=document.createElement('small');
   label.textContent=p.name+(p.id===room.id?'（你）':'')+' · '+names[p.car];tag.textContent=p.id===r.host?'房主':'';
   note.textContent=!p.online?'断线重连中':p.ready?'已就绪':'载入中';
   line.append(document.createElement('i'),label,tag,note);return line;
  }));
  txt('start',!isHost()?'等待房主':start?'发车':'等待就绪');$('start').disabled=!start||!isHost();
  status(r.players.length===1?'将邀请链接或 6 位房间码发给朋友。':start?(isHost()?'所有车手已就绪，可以发车。':'等待房主发车。'):'等所有车手载入完毕即可发车。');
  return;
 }
 if(round!==r.round){
  round=r.round;raceStarted=r.at;setMode(room.now()<r.at?2:3);
  tags.forEach((el,id)=>{el.textContent=r.players.find(p=>p.id===id)?.name||''});
 }
 if(r.phase==='result'||self()?.finish)finishRoom();
}
function rank(){
 return [...room.state.players].sort((a,b)=>{
  if(a.finish<0||b.finish<0)return (a.finish<0)-(b.finish<0);
  if(a.finish&&b.finish)return a.finish-b.finish;
  if(a.finish||b.finish)return b.finish-a.finish;
  const metres=p=>p.id===room.id?frame[0]:p.d[0];return metres(b)-metres(a)||a.id-b.id;
 });
}
function renderRanks(){
 if(!room?.state)return;
 const list=rank(),sig=JSON.stringify(list.map(p=>[p.name,p.online,p.finish,Math.floor(p.id===room.id?frame[0]:p.d[0]),p.id,room.id]));
 if(sig===lastStatus)return;lastStatus=sig;
 $('ranking').replaceChildren(...list.map((p,i)=>{
  let row=document.createElement('div');row.className='rank'+(p.id===room.id?' me':'');row.style.setProperty('--paint',colour[p.id]);
  let b=document.createElement('b');b.textContent=!p.online?'离线':p.finish<0?'退赛':p.finish?stamp(p.finish/1000):Math.max(0,Math.floor(p.id===room.id?frame[0]:p.d[0]))+' m';
  const driver=document.createElement('span');driver.textContent=p.name;
  row.append((i+1)+' ',document.createElement('i'),driver,b);return row;
 }));
}
function panel(id,title,content,buttons){
 const el=$('panel');dialogType=id;held=0;txt('panelTitle',title);txt('results',content);
 $('panelActions').replaceChildren(...buttons.map(([label,action],i)=>{
  const b=document.createElement('button');b.textContent=label;b.onclick=action;if(!i)b.className='primary';return b;
 }));
 if(!el.open)el.showModal();
}
function finishRoom(){
 const r=room.state;const text=rank().map((p,i)=>(i+1)+'  '+p.name+'　'+(p.finish<0?'退赛':p.finish?stamp(p.finish/1000):'行驶中')).join('\n');
 const btns=[];if(isHost()&&r.phase==='result')btns.push(['再来一局',()=>room.send({t:'reset'})]);
 if(isHost()&&r.phase!=='result')btns.push(['结束本局',askReset]);
 btns.push(['离开房间',()=>home()]);
 panel('results',r.phase==='result'?'比赛结束':'已冲线',text+'\n\n成绩已计入擦碰罚时。',btns);
}
function askReset(){panel('confirm','结束这局比赛？','所有车手会一起回到准备区。',[['返回准备区',()=>room.send({t:'reset'})],['取消',()=>{if(self()?.finish)finishRoom();else clearPanel()}]])}
function pause(){
 if(mode!==1||frame[11])return;
 if(dialogType==='pause'){pulse|=8;clearPanel();track.focus();return}
 pulse|=8;panel('pause','已暂停','本次用时　'+stamp(frame[16]),[['继续',pause],['重开',()=>setMode(1)],['离开',()=>home()]]);
}
function leave(){
 if(!isMulti()){home();return}
 const b=[['继续比赛',clearPanel],['离开房间',()=>home()]];
 if(isHost())b.push(['结束本局',askReset]);
 panel('leave','离开比赛？','联机比赛仍在计时。离开后将让出座位。',b);
}
function cycleRain(){
 const n=(setup.rain+1)%4;
 if(room){if(isHost())room.send({t:'rain',rain:n});else notice('天气由房主统一设置')}
 else{setup.rain=n;paint();notice('天气 · '+rains[setup.rain])}
}
function cycleTime(){
 const n=1-setup.night;
 if(room){if(isHost())room.send({t:'day',night:n});else notice('时间由房主统一设置')}
 else{setNight(n);paint();notice(n?'夜晚':'白天')}
}
function cycleLights(){setup.lights=(setup.lights+1)%3;paint();notice('车灯 · '+lamps[setup.lights])}
function switchQuality(){low=!low;fit();txt('quality',low?'流畅':'高清');if(mode)notice('画质 · '+$('quality').textContent)}
function handle(c){
 switch(c){
  case 'Tab': pulse|=1;notice(frame[15]===1?'驾驶位':frame[15]===0?'越肩视角':'第三人称');break;
  case 'KeyT':pulse|=4;notice('转向 · '+['标准','轻快','灵敏'][(frame[21]+1)%3]);break;
  case 'KeyV':pulse|=2;notice('雨刷 · '+['关','常速','快速'][(frame[20]+1)%3]);break;
  case 'KeyN':cycleRain();break;
  case 'KeyY':cycleTime();break;
  case 'KeyL':cycleLights();break;
  case 'Backspace':leave();break;
  case 'KeyF':showFps=!showFps;break;
  case 'KeyM':$('sound').click();break;
  case 'KeyG':switchQuality();break;
  case 'KeyR':if(!room)setMode(1);else notice('联机中可按 S 倒车脱困');break;
  case 'Escape':if(mode===1)pause();else if(mode===4)home();else leave();break;
 }
}
const viewer=walk({
 active:()=>mode===5,close:()=>home(),drive:()=>{remember();setMode(1)},
 switchCar:car=>{setup.car=scene.car=car;remember();paint()},
 change:c=>{handle(c);remember()}
});
const lab=testBay(()=>mode===6||reviewing,()=>home());
function openLab(){if(!room&&!mode&&!wanted&&!$('guide').open)launch(6)}
click('testCar',openLab);
click('testDrive',()=>{
 if(mode!==6||frame[73]||!frame[86])return;
 wanted=1;setMode(1);carryDamage=serial;
 notice(frame[107]?'前挡夹层白化 · 注意视野':'试驾中 · 已保留车损');
});
function openView(){if(!room&&!mode&&!wanted&&!$('guide').open)launch(5)}
click('inspect',openView);
function driveKey(e){
 if(mode===6){if(!e.ctrlKey&&!e.metaKey&&!e.altKey)lab.key(e);return}
 if(mode===5){
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey)viewer.key(e);
  return
 }
 if(!mode&&!wanted&&!room&&!e.repeat&&!$('guide').open&&document.activeElement.tagName!=='INPUT'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
  if(e.code==='KeyC'){e.preventDefault();openLab();return}
  if(e.code==='KeyP'){e.preventDefault();openView();return}
  if(e.code==='KeyW'||e.code==='KeyB'){e.preventDefault();launch(e.code==='KeyW'?1:4);return}
  if(['Digit1','Digit2','Digit3','Digit4','Digit5'].includes(e.code))$('vehicles').children[Number(e.code.slice(-1))-1].click();
  if(['KeyL','KeyY','KeyN','KeyG','KeyM'].includes(e.code)){handle(e.code);return}
 }
 if(!mode||e.ctrlKey||e.metaKey||e.altKey||$('guide').open)return;
 if($('panel').open){
  if(e.code==='Backspace'&&!room){e.preventDefault();home()}
  if(e.code==='KeyR'&&!room){e.preventDefault();setMode(1)}
  return;
 }
 if(!room&&(mode===1||mode===4)&&e.code==='KeyP'){
  e.preventDefault();if(!e.repeat){held=0;pulse|=256}return
 }
 if(reviewing){
  e.preventDefault();if(e.repeat)return;
  if(e.code==='KeyH')$('review').classList.toggle('clean');
  else if(e.code==='Tab')pulse|=1;
  else if(e.code==='KeyJ')pulse|=512;
  else if(e.code==='Escape')pulse|=256;
  else if(e.code==='Backspace')home();
  else if(e.code==='KeyR')setMode(1);
  return
 }
 if(keys[e.code]||['Tab','Escape','KeyV','KeyT','KeyR','KeyM','KeyG','KeyF','KeyN','KeyY','KeyL','Backspace'].includes(e.code)){
  e.preventDefault();if(e.repeat)return;
  unlock();if(keys[e.code])held|=keys[e.code];else handle(e.code);
 }
}
addEventListener('keydown',driveKey,true);
addEventListener('keyup',e=>{held&=~(keys[e.code]||0)},true);
addEventListener('blur',()=>{held=0;silence()});
addEventListener('pagehide',e=>{held=0;if(!e.persisted)room?.close()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){held=0;silence();if(mode===1&&!dialogType&&!reviewing)pause()}});
$('panel').oncancel=e=>{e.preventDefault();if(dialogType==='pause')pause();else if(dialogType==='leave')clearPanel();else if(dialogType==='confirm'){if(self()?.finish)finishRoom();else clearPanel()}};
for(let b of document.querySelectorAll('[data-key]')){
 const bit=keys[b.dataset.key],fingers=new Set();
 b.onpointerdown=e=>{
  e.preventDefault();unlock();if(mode===4&&bit===1)setMode(1);
  fingers.add(e.pointerId);try{b.setPointerCapture(e.pointerId)}catch{}
  held|=bit;b.classList.add('pressed');
 };
 b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{
  fingers.delete(e.pointerId);if(!fingers.size){held&=~bit;b.classList.remove('pressed')}
 };
 const reset=()=>{fingers.clear();held&=~bit;b.classList.remove('pressed')};
 addEventListener('blur',reset);document.addEventListener('visibilitychange',reset);b.oncontextmenu=e=>e.preventDefault();
}
async function invite(){
 const link=location.origin+location.pathname+'#'+room.code;
 try{await navigator.clipboard.writeText(link);status('已复制邀请链接，发给朋友即可加入。')}catch{status(link);const r=document.createRange();r.selectNodeContents($('status'));getSelection().removeAllRanges();getSelection().addRange(r)}
}
function joinForm(yes){show('actions',!yes);show('join',yes);show('demo',!yes);status('');if(yes)$('code').focus()}
click('create',()=>setupRoom(false));click('share',invite);click('showJoin',()=>joinForm(true));click('cancel',()=>home());
click('solo',()=>launch(1));click('demo',()=>launch(4));click('cancelLoad',()=>home());click('start',()=>room?.send({t:'start'}));
click('light',cycleLights);click('roomTime',cycleTime);click('raceTime',cycleTime);
click('lookAgain',()=>{pulse|=1});
click('inspectAlone',()=>{pulse|=512});
click('keepDriving',()=>{pulse|=256});
click('damageNote',()=>{if(!room&&(mode===1||mode===4))pulse|=256});
click('camera',()=>handle('Tab'));click('weather',cycleRain);click('raceRain',cycleRain);click('exit',leave);click('pause',pause);click('out',()=>home());
click('quality',switchQuality);click('sound',()=>{unlock();muted=!muted;$('sound').classList.toggle('off',muted);if(muted)silence()});
function guide(){ $('guide').showModal();$('guide').querySelector('.manual').scrollTop=0 }
click('help',guide);window.addEventListener('keydown',e=>{if(e.key==='?'&&!mode&&!wanted&&!$('guide').open&&e.target.tagName!=='INPUT'){e.preventDefault();guide()}});click('full',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notice('浏览器暂不支持全屏')}});
if(!document.fullscreenEnabled)show('full',false);
$('join').onsubmit=e=>{e.preventDefault();setupRoom(true)};
try{$('name').value=localStorage.getItem('rain.name')||''}catch{}
if(/^#[A-HJ-NP-Z2-9]{6}$/i.test(location.hash)){
 $('code').value=location.hash.slice(1).toUpperCase();joinForm(true);status('好友邀请你加入房间，点「加入房间」即可。');$('code').blur()
}
txt('quality',low?'流畅':'高清');
// Use the biggest change in this contact. The worst dent on the car
// may belong to an earlier impact on a completely different panel.
const lastPanels=new Float32Array(6),partTitles=['前保险杠','后保险杠','左前门','右前门','左后门','右后门'];
let impactPart=-1;
function damageLabel(a) {
 if(!a[86])return '车身完好';
 let change=0;
 for(let i=0;i<6;i++){
  const depth=a[80+i],delta=depth-lastPanels[i];
  const score=delta+(depth>=.985&&lastPanels[i]<.985?1:0);
  if(score>change){impactPart=i;change=score}
  lastPanels[i]=depth;
 }
 const level=a[80+impactPart];
 return impactPart<0?'车身受损':partTitles[impactPart]+(level>=.985?'脱落':level>.74?"半脱垂":level>.4?'变形':'擦伤');
}
function damageSummary(a){
 const glass=a[107]&&a[69]===1?'前挡夹层白化':a[69]?'玻璃碎裂 '+a[69]+' 块':a[77]>.066?'前挡开裂':a[78]>.081?'后挡开裂':'';
 const pieces=a[68]?'脱落 '+a[68]+' 件':'';
 return [pieces,glass].filter(Boolean).join(' · ')||'部件仍在车上';
}
function hud(a,now){
 if(now>noticeAt)txt('toast','');
 const multi=isMulti();
 if(multi){
  const remain=(raceStarted-room.now())/1000;
  show('count',remain>-.7);txt('count',remain>0?String(Math.min(3,Math.ceil(remain))):'GO');
  renderRanks();
  for(let i=0;i<4;i++){
   let k=32+4*i,t=tags[i];t.hidden=!(a[k+2]>0&&a[k+2]<82&&a[k]>.02&&a[k]<.98&&a[k+1]>.04&&a[k+1]<1);
   if(!t.hidden){t.style.left=(100*a[k])+'%';t.style.top=(100*a[k+1])+'%'}
  }
 }
 txt('speed',pad(Math.round(Math.abs(a[3])*3.6),3));txt('gear',a[18]===-1?'R':!a[18]?'N':[1,3].includes(a[55])?'D':a[18]);
 const slide=a[53]>.15||a[54]>.15;
 show('slip',slide);
 if(slide){
  txt('tread',a[54]>.15?'手刹':'漂移');txt('angle',Math.round(a[52])+'°');txt('run',a[53].toFixed(1)+' M');
  $('slip').querySelector('i').style.width=Math.min(100,a[52]*100/35)+'%';
 }
 txt('distance',(Math.max(0,Math.min(a[0],3000))/1000).toFixed(2)+'   /   3.00 KM');
 txt('time',stamp(multi?(self()?.finish?self().finish/1000:(room.now()-raceStarted)/1000):a[16]));
 $('meters').style.width=Math.min(100,Math.max(0,a[0]/30))+'%';$('rpm').style.width=(a[17]*100)+'%';
 txt('fps',showFps?Math.round(a[19])+' FPS'+(multi?'  '+Math.round(room.rtt)+' ms':''):'');
 const brief=a[86]>.5&&a[95]>.5;
 show('damageNote',brief);
 if(brief){
  $('damageNote').disabled=multi;
  txt('impactLabel',damageLabel(a)+(multi?'':touch?'　查看':'　P 查看'));
  txt('impactDetail',damageSummary(a));
 }else if(!a[86]&&impactPart>=0){lastPanels.fill(0);impactPart=-1}
 txt('hint',a[22]>0?'擦碰　+2 秒':a[50]?'逆向行驶，请掉头':a[9]?(touch?'倒车 · 轻点油门前进':'倒车　·　按 W 前进'):Math.abs(a[1])>a[59]?(Math.abs(a[3])<.4?(touch?'按住刹车倒车脱困':'按住 S 倒车脱困'):'驶入路肩'):mode===4?(touch?'赛道演示 · 点油门接管':'赛道演示　 /　 R 亲自驾驶'):mode===1&&!a[12]&&!a[11]?(touch?'按住油门起步':'按 W 或 ↑ 起步'):'');
 if(!multi&&a[11]&&!dialogType){
  panel('end',a[14]?'演示完成':a[49]?'刷新个人纪录':'完成赛段',stamp(a[16])+'　 /　 擦碰 '+a[10]+' 次　 /　 罚时 '+a[10]*2+' 秒\n最长漂移 '+a[60].toFixed(1)+' 米'+(a[62]?'　自由练习':''),[['再次驾驶',()=>setMode(1)],['返回车库',()=>home()]]);
 }
}
show('bootIssue',false);
if(touch){
 document.querySelector('#inspection .lower span').textContent='单指旋转 · 双指缩放';
 document.querySelector('.labhelp').textContent='单指旋转 · 双指缩放';
}
window.rainDrive={
 read(a){
  a.fill(0);if(mode===2&&room&&room.now()>=raceStarted)mode=3;
  a[0]=serial;a[1]=mode;a[2]=room?.id??0;a[3]=held;a[4]=pulse;a[5]=setup.rain;a[6]=low?1:0;pulse=0;
  a[125]=Number(carryDamage===serial);a[124]=Number(touch);a[12]=scene.car;a[13]=scene.course;a[14]=setup.night;a[15]=setup.lights;
  if(mode===6||reviewing)lab.read(a);else if(mode===5)viewer.read(a);else if(isMulti())room.sample(a);
 },
 write(a){
  frame.set(a);if(a[30]!==serial||!mode||mode===5)return;
  if(mode===6){mix(a,muted||document.hidden||!!a[74]);if(a[88])lab.paint(a);return}
  showReview(a[93]>.5);
  if(reviewing){
   txt('inspectAlone',a[88]===2?'J　返回现场':'J　单看车身');
   txt('reviewCount',a[86]?damageLabel(a)+'　'+damageSummary(a):'车身完好');
   return
  }
  const now=performance.now();
  if(mode===3&&room?.current&&!self()?.finish&&now>=sendAt){
   sendAt=Math.max(now+29,sendAt+50);room.drive(round,a,setup.lights);
  }
  if(now>=paintAt){paintAt=now+32;hud(a,now)}
  mix(a,muted||!!a[13]||!!a[11]||document.hidden);
 }
};
