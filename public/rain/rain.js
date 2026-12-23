import {Room} from './room.js';
import {unlock,silence,mix} from './motor.js';
const $=id=>document.getElementById(id), show=(id,yes)=>$(id).hidden=!yes, txt=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v};
const click=(id,f)=>$(id).onclick=f;
const colour=['#f7f6f1','#4cbaff','#ffac41','#5fefa8'],rains=['小雨','中雨','大雨'];
const pad=(v,n=2)=>String(v).padStart(n,'0');
const stamp=n=>{n=Math.max(0,Math.floor(n*100));return pad(Math.floor(n/6000))+':'+pad(Math.floor(n/100)%60)+'.'+pad(n%100)};
let mode=0,serial=1,held=0,pulse=0,ready=false,loading,game,room=null,muted=false,low=matchMedia('(pointer:coarse)').matches,rain=1;
let wanted=0,frame=new Float32Array(52),sendAt=0,noticeAt=0,paintAt=0,showFps=false,round=0,dialogType='',lastStatus='',raceStarted=0;
const track=$('track'),keys={KeyW:1,ArrowUp:1,KeyS:2,ArrowDown:2,KeyA:4,ArrowLeft:4,KeyD:8,ArrowRight:8,Space:16,KeyH:32};
const tags=Array.from({length:4},(_,i)=>{let el=document.createElement('span');el.className='tag';el.style.setProperty('--paint',colour[i]);el.hidden=true;$('tags').append(el);return el});
const isHost=()=>room&&room.state?.host===room.id;
const isMulti=()=>!!room&&mode>=2&&mode<=3;
const self=()=>room?.state?.players.find(p=>p.id===room.id);
function clearPanel(){if($('panel').open)$('panel').close();dialogType=''}
function notice(v){if(!mode){txt('status',v);return}txt('toast',v);noticeAt=performance.now()+2300}
function setMode(m,reset=true){
 if(reset){serial++;held=pulse=0}
 mode=m;sendAt=0;show('lobby',!m);show('hud',!!m);document.body.classList.toggle('play',!!m);
 show('pause',m===1);show('raceRain',!room||isHost());show('help',!m);show('ranking',!!room);
 show('count',false);txt('toast','');txt('hint','');txt('raceRain',rains[rain]);clearPanel();
 if(m){track.focus({preventScroll:true});fit()}else silence();
}
function home(msg=''){
 room?.close();room=null;round=0;wanted=0;setMode(0);
 show('home',true);show('actions',true);show('garage',false);show('loading',false);show('join',false);show('demo',true);
 txt('status',msg);txt('code','');$('code').value='';
 history.replaceState(null,'',location.pathname);for(const el of tags)el.hidden=true;
}
function fit(){
 const width=Math.round(Math.min(1440,innerWidth*Math.min(devicePixelRatio||1,1.5),810*innerWidth/innerHeight));
 const height=Math.round(width*innerHeight/innerWidth);
 if(track.width!==width||track.height!==height){track.width=width;track.height=height}
}
window.addEventListener('resize',fit);fit();
function progress(n){$('amount').textContent=Math.round(n)+'%';$('loading').querySelector('progress').value=n;}
function status(s){txt('status',s)}
function boot(){
 if(ready)return Promise.resolve();
 if(loading)return loading;
 show('loading',true);show('cancelLoad',!room);progress(1);txt('loadText','载入雾岭林道');
 loading=(async()=>{
  const res=await fetch('build.json',{cache:'no-cache'});if(!res.ok)throw Error('build');
  const {loader,...paths}=await res.json();
  await new Promise((ok,fail)=>{let s=document.createElement('script');s.src=loader;s.onload=ok;s.onerror=fail;document.head.append(s)});
  game=await window.createUnityInstance(track,{...paths,companyName:'Rainline',productName:'Rainline',productVersion:'9.0',devicePixelRatio:1,matchWebGLToCanvasSize:false,
   showBanner:(m,t)=>{if(t==='error'){console.error(m);status('设备未能启动 3D 渲染，请更新浏览器后刷新。')}}},v=>{progress(Math.max(1,v*96));if(v>.89)txt('loadText','准备车辆与雨景')});
  await new Promise((ok,fail)=>{
   let since=performance.now();
   function check(){if(frame[30]>0){ok();return}if(performance.now()-since>55000){fail(Error('timeout'));return}setTimeout(check,80)}check()
  });
  ready=true;progress(100);show('loading',false);
 })();return loading;
}
async function launch(m){
 unlock();wanted=m;show('home',false);status('');
 if(!ready){show('loading',true);show('cancelLoad',true)}
 try{await boot();if(wanted===m&&!room){setMode(m);notice(m===4?'赛道演示 · 按 R 亲自驾驶':'按 W 起步　·　Tab 切换视角')}}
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
  if(type==='info'){notice(v);return}
  if(type==='welcome'){
   history.replaceState(null,'',location.pathname+'#'+v.code);txt('pin',v.code);$('share').disabled=false;status('');
   if(!ready){
    show('loading',true);show('cancelLoad',false);
    boot().then(()=>{if(room===r)r.ready()}).catch(e=>{console.error(e);if(room===r)home('赛道载入失败，请刷新重试。')});
   }
  }
  if(type==='room')syncRoom(v);
 });
 r.open({t:join?'join':'create',code,name,loaded:ready,rain});
}
function syncRoom(r){
 const previous=rain;rain=r.rain;
 if(previous!==rain&&mode)notice('雨量已调整为'+rains[rain]);
 txt('weather',rains[rain]);txt('raceRain',rains[rain]);show('raceRain',isHost());$('weather').disabled=!isHost();
 if(r.phase==='wait'){
  if(mode)setMode(0);round=0;show('home',false);show('garage',true);
  const start=r.players.length>=2&&r.players.every(p=>p.online&&p.ready);
  $('members').replaceChildren(...r.players.map(p=>{
   const line=document.createElement('div');line.className='member';line.style.setProperty('--paint',colour[p.id]);
   const label=document.createElement('span'),tag=document.createElement('b'),note=document.createElement('small');
   label.textContent=p.name+(p.id===room.id?'（你）':'');tag.textContent=p.id===r.host?'房主':'';
   note.textContent=!p.online?'断线重连中':p.ready?'已就绪':'载入中';
   line.append(document.createElement('i'),label,tag,note);return line;
  }));
  txt('start',!isHost()?'等待房主':start?'发车':'等待就绪');$('start').disabled=!start||!isHost();
  status(r.players.length===1?'把邀请链接发给朋友，最多 4 人同场。':start?(isHost()?'所有车手已就绪，可以发车。':'等待房主发车。'):'等所有车手载入完毕即可发车。');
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
  row.append((i+1)+' ',document.createElement('i'),p.name,b);return row;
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
function cycleRain(){const n=(rain+1)%3;if(room){if(isHost())room.send({t:'rain',rain:n});else notice('雨量由房主统一设置')}else{rain=n;txt('raceRain',rains[rain]);notice('天气 · '+rains[rain])}}
function switchQuality(){low=!low;txt('quality',low?'流畅':'高清');if(mode)notice('画质 · '+$('quality').textContent)}
function handle(c){
 switch(c){
  case 'Tab': pulse|=1;notice(frame[15]?'驾驶位':'第三人称');break;
  case 'KeyT':pulse|=4;notice('转向 · '+['标准','轻快','灵敏'][(frame[21]+1)%3]);break;
  case 'KeyV':pulse|=2;notice('雨刷 · '+['关','常速','快速'][(frame[20]+1)%3]);break;
  case 'KeyN':cycleRain();break;
  case 'KeyF':showFps=!showFps;break;
  case 'KeyM':$('sound').click();break;
  case 'KeyG':switchQuality();break;
  case 'KeyR':if(!room)setMode(1);else notice('联机中可按 S 倒车脱困');break;
  case 'Escape':if(mode===1)pause();else if(mode===4)home();else leave();break;
 }
}
function driveKey(e){
 if(!mode||e.ctrlKey||e.metaKey||e.altKey||$('guide').open)return;
 if($('panel').open)return;
 if(keys[e.code]||['Tab','Escape','KeyV','KeyT','KeyR','KeyM','KeyG','KeyF','KeyN'].includes(e.code)){
  e.preventDefault();if(e.repeat)return;
  unlock();if(keys[e.code])held|=keys[e.code];else handle(e.code);
 }
}
addEventListener('keydown',driveKey,true);
addEventListener('keyup',e=>{held&=~(keys[e.code]||0)},true);
addEventListener('blur',()=>{held=0;silence()});
addEventListener('pagehide',()=>{held=0;room?.close()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){held=0;silence();if(mode===1&&!dialogType)pause()}});
$('panel').oncancel=e=>{e.preventDefault();if(dialogType==='pause')pause();else if(dialogType==='leave')clearPanel();else if(dialogType==='confirm'){if(self()?.finish)finishRoom();else clearPanel()}};
for(let b of document.querySelectorAll('[data-key]')){
 const bit=keys[b.dataset.key];b.onpointerdown=e=>{e.preventDefault();unlock();b.setPointerCapture(e.pointerId);held|=bit};
 b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>{held&=~bit};b.oncontextmenu=e=>e.preventDefault();
}
async function invite(){
 const link=location.origin+location.pathname+'#'+room.code;
 try{await navigator.clipboard.writeText(link);status('链接已复制，发给朋友就能加入。')}catch{status(link);const r=document.createRange();r.selectNodeContents($('status'));getSelection().removeAllRanges();getSelection().addRange(r)}
}
function joinForm(yes){show('actions',!yes);show('join',yes);show('demo',!yes);status('');if(yes)$('code').focus()}
click('create',()=>setupRoom(false));click('share',invite);click('showJoin',()=>joinForm(true));click('cancel',()=>home());
click('solo',()=>launch(1));click('demo',()=>launch(4));click('cancelLoad',()=>home());click('start',()=>room?.send({t:'start'}));
click('camera',()=>handle('Tab'));click('weather',cycleRain);click('raceRain',cycleRain);click('exit',leave);click('pause',pause);click('out',()=>home());
click('quality',switchQuality);click('sound',()=>{unlock();muted=!muted;$('sound').classList.toggle('off',muted);if(muted)silence()});
click('help',()=>$('guide').showModal());click('full',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notice('浏览器暂不支持全屏')}});
if(!document.fullscreenEnabled)show('full',false);
$('join').onsubmit=e=>{e.preventDefault();setupRoom(true)};
try{$('name').value=localStorage.getItem('rain.name')||''}catch{}
if(/^#[A-HJ-NP-Z2-9]{6}$/i.test(location.hash)){
 $('code').value=location.hash.slice(1).toUpperCase();joinForm(true);status('好友邀请你加入房间，点「加入房间」即可。');$('code').blur()
}
txt('quality',low?'流畅':'高清');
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
 txt('speed',pad(Math.round(Math.abs(a[3])*3.6),3));txt('gear',a[18]===-1?'R':a[18]||'N');
 txt('distance',(Math.max(0,Math.min(a[0],3000))/1000).toFixed(2)+'   /   3.00 KM');
 txt('time',stamp(multi?(self()?.finish?self().finish/1000:(room.now()-raceStarted)/1000):a[16]));
 $('meters').style.width=Math.min(100,Math.max(0,a[0]/30))+'%';$('rpm').style.width=(a[17]*100)+'%';
 txt('fps',showFps?Math.round(a[19])+' FPS':'');
 txt('hint',a[22]>0?'擦碰　+2 秒':a[50]?'逆向行驶，请掉头':a[9]?'倒车　·　按 W 前进':Math.abs(a[1])>2.7?(Math.abs(a[3])<.4?'按住 S 倒车脱困':'驶入路肩'):mode===4?'赛道演示　 /　 R 亲自驾驶':mode===1&&!a[12]&&!a[11]?'按 W 或 ↑ 起步':'');
 if(!multi&&a[11]&&!dialogType){
  panel('end',a[14]?'演示完成':a[49]?'刷新个人纪录':'完成赛段',stamp(a[16])+'　 /　 擦碰 '+a[10]+' 次　 /　 罚时 '+a[10]*2+' 秒',[['再次驾驶',()=>setMode(1)],['返回首页',()=>home()]]);
 }
}
window.rainDrive={
 read(a){
  a.fill(0);if(mode===2&&room&&room.now()>=raceStarted)mode=3;
  a[0]=serial;a[1]=mode;a[2]=room?.id??0;a[3]=held;a[4]=pulse;a[5]=rain;a[6]=low?1:0;pulse=0;
  if(isMulti())room.sample(a);
 },
 write(a){
  frame.set(a);if(a[30]!==serial||!mode)return;
  const now=performance.now();
  if(mode===3&&room?.current&&!self()?.finish&&now>=sendAt){
   sendAt=now+64;
   const d=Array.from(a.subarray(0,12),x=>Math.round(x*1000)/1000);
   room.send({t:'car',round,d});
  }
  if(now>=paintAt){paintAt=now+32;hud(a,now)}
  mix(a,muted||!!a[13]||!!a[11]||document.hidden);
 }
};
