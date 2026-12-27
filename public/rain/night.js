import {setup,paint,routes,tripOrder,planImage} from './garage.js?v=17';
import {warmGarage,warmAllowed} from './stream.js?v=17';

const $=id=>document.getElementById(id);
const show=(id,yes)=>$(id).hidden=!yes;
const text=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value};
const flows=['关闭','普通','繁忙'],assists=['进阶','拟真','易控'];
const pref=(key,fallback)=>{
 try{const raw=localStorage.getItem('rain.night.'+key);return raw!==null&&/^[0-2]$/.test(raw)?Number(raw):fallback}catch{return fallback}
};
const save=(key,value)=>{try{localStorage.setItem('rain.night.'+key,String(value))}catch{}};
const tips=[
 '减弱车身稳定辅助，反打过晚会甩尾。',
 '自己控制油门和反打。按住 Shift 半油门，手机按住油门上滑收油。',
 '放宽起漂时机，松手后辅助收住车尾。'
];
export const flowName=n=>flows[n]+'车流';
export const state={
 aid:pref('aid',1),traffic:pref('traffic',1),tour:false,bend:0,
 until:[0,0,0],pressed:0,warn:false,
 get signal(){
  if(!this.tour)return 0;
  const now=performance.now();
  return this.pressed|(this.until[0]>now?1:0)|(this.warn?2:0)|(this.until[2]>now?4:0);
 },
 reset(){this.until.fill(0);this.pressed=0;this.warn=false;tray(false);show('hazardLight',false);show('turnCoach',false)}
};
function tray(open){
 $('journey').setAttribute('aria-expanded',String(open));show('driveTray',open);
}
function option(id,caption,onClick){
 const b=document.createElement('button');b.type='button';b.id=id;b.textContent=caption;b.onclick=onClick;return b;
}
function choices(id,names,selected,fn,order=[0,1,2]){
 $(id).replaceChildren(...order.map(i=>{
  const b=option(id+i,names[i],()=>{
   for(const c of $(id).children)c.setAttribute('aria-pressed',String(c===b));
   fn(i);
  });
  b.setAttribute('aria-pressed',String(i===selected));return b;
 }));
}
function clamp(v){return Math.max(0,Math.min(2,Math.round(v)))}
function aid(n){
 state.aid=clamp(n);save('aid',state.aid);
 text('assistInfo',tips[state.aid]);text('driftLive','漂移 · '+assists[state.aid]);
}
function flow(n){state.traffic=clamp(n);save('traffic',state.traffic)}
export function nightMenu(host){
 const dialog=$('nightDesk');
 const close=()=>{if(dialog.open)dialog.close()};
 const run=action=>()=>{close();tray(false);action()};
 const selected=()=>host.room()?.state?.traffic??state.traffic;
 const canLead=()=>!host.room()||host.isHost();
 const warm=$('warm');
 let warmBytes=0;
 function showWarm(){
  text('warmHint',!warmAllowed()?'节省流量模式下已暂停':!warm.checked?'选好玩法后再加载':
     warmBytes?'已预取 '+(warmBytes/1e6).toFixed(1)+' MB，本次驾驶会复用':'最多约 9 MB，不预载车辆和地图');
 }
 function prefetch(){
  warm.disabled=!warmAllowed();
  if(!warm.checked)warmBytes=0;
  showWarm();
  warmGarage(warm.checked&&warmAllowed(),bytes=>{warmBytes=bytes;showWarm()});
 }
 warm.checked=!!pref('warm',1);
 warm.onchange=()=>{save('warm',Number(warm.checked));prefetch()};
 if(!document.hidden)prefetch();
 addEventListener('pageshow',()=>{if(!warmBytes&&!document.hidden)prefetch()});
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){if(!warmBytes)warmGarage(false);releaseAll()}
  else if(!warmBytes)prefetch();
 });
 $('deskClose').onclick=close;
 dialog.addEventListener('close',()=>{if(!dialog.open&&host.live())$('track').focus({preventScroll:true})});
 let lastCup;
 function open(kind){
  const cup=kind==='cup',cruise=kind==='cruise',drill=kind==='drill',switching=kind==='route';
  const lobby=kind==='friends',tandem=kind==='tandem';
  if(switching&&!canLead())return;
  const road=routes[setup.course];
  const buttons=[];
  text('deskTitle',tandem?'漂移追走赛':cup?'好友锦标赛':cruise?'自由巡游':drill?'弯道练习与设置':lobby?'好友联机':'切换巡游路线');
  dialog.dataset.kind=kind;
  show('tripPlan',cup||switching);show('chaseGuide',tandem);
  show('flowRow',cruise);show('assistRow',drill||cruise);show('assistInfo',drill||cruise);
  show('bendChoices',drill);show('warmRow',drill);show('planAlert',cup||switching);
  let desc='';
  if(tandem){
   desc=road+'　/　2–6 人　/　3.00 km';
   buttons.push(option('createTandem','创建追走房',run(()=>host.create('tandem'))),option('joinTandem','加入房间',run(host.join)));
  }else if(cruise){
   desc=road+'　·　'+([4,10].includes(setup.course)?'连续绕圈':'到达尽头自动掉头')+'。随时停车、调头，也可以边开边等朋友加入。';
   choices('trafficChoices',flows,state.traffic,flow);
   buttons.push(option('startCruise','单人巡游',run(()=>host.solo(0,true))),option('createCruise','车队巡游  1–6 人',run(()=>host.create('cruise'))));
  }else if(drill){
   desc='极光冰湾　/　从弯前 51 米起步，完成后对照上次表现。练习不计入个人纪录。';
   buttons.push(option('applyAssist','返回车库',close));
  }else if(lobby){
   desc='当前车手　'+($('name').value.trim()||'随机昵称')+'　/　'+road+'。回到车库可以调整昵称和车辆。';
   buttons.push(option('meetCruise','车队巡游',()=>open('cruise')),option('meetTandem','漂移追走',()=>open('tandem')),option('meetCup','锦标赛',()=>open('cup')),
    option('meetRace','好友竞赛',run(()=>host.create('race'))),option('meetJoin','加入',run(host.join)));
  }else{
   desc=cup?'选三条不同路线，每站前六名依次获 10、8、6、4、2、1 分。首站发车后锁定阵容。':
    host.room()?'全队将回到准备区。新路线就绪后由房主再次发车。':'切换后会开始一段新巡游，当前回放将被清除。';
   const order=cup?[...new Set([setup.course,...(lastCup||[]),10,7,6])].slice(0,3):[setup.course];
   const confirm=option('planGo',cup?'创建锦标赛':'确认换图',run(()=>{
    if(cup){
     lastCup=order;setup.course=order[0];paint();host.create('cup',order);
    }else if(host.room())host.room().send({t:'course',course:order[0]});
    else{setup.course=order[0];paint();host.solo(0,true)}
   }));
   const validate=()=>{
    confirm.disabled=cup?new Set(order).size!==3:order[0]===setup.course;
    text('planAlert',cup&&confirm.disabled?'每站请选择不同的路线。':'');
   };
   $('legRows').replaceChildren(...order.map((road,k)=>{
    const row=document.createElement('label'),pic=document.createElement('i'),number=document.createElement('b'),picker=document.createElement('select');
    number.textContent=cup?'0'+(k+1):'路线';picker.id='leg'+k;picker.setAttribute('aria-label',cup?'第'+(k+1)+'站':'新路线');
    for(const id of tripOrder)picker.add(new Option(routes[id],String(id)));
    picker.value=String(road);
    const redraw=()=>{
     order[k]=Number(picker.value);
     planImage(pic,order[k]);
     validate();
    };
    picker.onchange=redraw;redraw();row.append(pic,number,picker);return row;
   }));
   buttons.push(confirm);validate();
  }
  if(cruise||drill){
   choices('assistChoices',assists,state.aid,aid,[2,1,0]);aid(state.aid);
  }
  text('deskLead',desc);$('deskButtons').replaceChildren(...buttons);
  buttons[0].classList.add('primary');
  if(!dialog.open)dialog.showModal();
  $('deskBody').scrollTop=0;
 }
 for(const [id,kind] of [['cruise','cruise'],['tandem','tandem'],['cup','cup'],['training','drill'],['roomSetup','route'],['chooseRoute','route']])
  $(id).onclick=()=>open(kind);
 for(const [id,bend] of [['bendLeft',405],['bendRight',584]])$(id).onclick=run(()=>{
  setup.course=9;paint();host.solo(bend,false);
 });
 $('journey').onclick=()=>{refresh();tray($('driveTray').hidden)};
 $('beep').oncontextmenu=$('flash').oncontextmenu=e=>e.preventDefault();
 function press(bit,on){
  if(on){state.pressed|=bit;state.until[bit===1?0:2]=performance.now()+260}
  else state.pressed&=~bit;
 }
 for(const [id,bit] of [['beep',1],['flash',4]]){
  const b=$(id);
  b.onpointerdown=e=>{e.preventDefault();host.unlock();b.setPointerCapture(e.pointerId);press(bit,true)};
  b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>press(bit,false);
  b.onclick=e=>{if(!e.detail){press(bit,true);press(bit,false)}};
 }
 function releaseAll(){state.pressed=0}
 addEventListener('blur',releaseAll);
 addEventListener('keyup',e=>{if(e.code==='KeyE')press(1,false);if(e.code==='KeyX')press(4,false)});
 function refresh(){
  const tour=state.tour,room=host.room();
  $('driveTray').classList.toggle('tour',tour);
  show('copyRoom',tour&&!!room);show('chooseRoute',tour&&canLead());show('flowLive',tour&&canLead());
  show('openFilm',!room||tour||!!host.finished());
  show('openPhoto',(!room||tour)&&host.canPhoto());
  show('tuneLive',host.canTune());
  show('hideHud',host.canClean());
  text('flowLive','车流 · '+flows[selected()]);text('driftLive','漂移 · '+assists[state.aid]);
  $('warn').setAttribute('aria-pressed',String(state.warn));show('hazardLight',tour&&state.warn);
 }
 function command(code){
  if(code==='KeyO'){
   aid((state.aid+1)%3);host.notice('漂移辅助 · '+assists[state.aid]);return;
  }
  if(!state.tour)return;
  if(code==='KeyE'||code==='KeyX'){press(code==='KeyE'?1:4,true);return}
  if(code==='KeyZ')state.warn=!state.warn;
  if(code==='KeyJ'){
   if(!canLead()){host.notice('由房主调整车流');return}
   const next=(selected()+1)%3;
   if(host.room())host.room().send({t:'traffic',traffic:next});else flow(next);
   host.notice('车流 · '+flows[next]);
  }
  if(code==='KeyR')host.repair();
  refresh();
 }
 $('flowLive').onclick=()=>command('KeyJ');$('warn').onclick=()=>command('KeyZ');
 $('driftLive').onclick=()=>command('KeyO');$('recover').onclick=()=>command('KeyR');
 $('copyRoom').onclick=host.invite;
 $('openFilm').onclick=()=>{tray(false);host.film()};
 const prompt=new URLSearchParams(location.search).get('play');
 if(!location.hash&&['friends','cup','cruise','drill','tandem'].includes(prompt))open(prompt);
 return {open,close,refresh,command,releaseAll,collapse:()=>tray(false)};
}

const feedback=[
 '进弯前先把车移到弯道外侧。','转向偏早，下次试着晚几米起转。','转向偏晚，提前看向弯心。',
 '右弯较紧，入弯收油，保持一会儿转向再回正。','再早一点收油，减速后再入弯。',
 '手刹拉得太久，改成轻点后松开。','这次没有擦碰，试着提高出弯速度。','本次超时，可以从进弯前重试。',
 '转向后轻点手刹，出弯时及时回正。'
];
export function coaching(a){
 const entry=v=>v<0?'未记录':Math.round(v)+' m';
 return [feedback[a[167]],'',
  '用时 '+a[16].toFixed(2)+' s　/　入弯 '+Math.round(a[157])+' km/h　/　侧滑峰值 '+Math.round(a[158])+'°',
  '首次转向 '+entry(a[164])+'　/　收油 '+entry(a[165])+'　/　手刹 '+a[166].toFixed(2)+' s',
  '最长漂移 '+a[60].toFixed(1)+' m　/　擦碰 '+a[10]+' 次',
  a[168]>0?'上次 '+a[168].toFixed(2)+' s　/　入弯 '+Math.round(a[170])+' km/h　/　漂移 '+a[169].toFixed(1)+' m　/　擦碰 '+a[171]+' 次':'再练一次就能和本次对照。'
 ].join('\n');
}
export function cupTable(c,stamp){
 const rows=c.standings.map((p,i)=>(i+1)+'　'+p.name+'　'+p.points+' 分　'+p.awards.map((score,j)=>p.times[j]===null?'—':p.times[j]<0?'退赛':score).join(' / '));
 const special={champion:'总冠军',fastest:'最快车手',drift:'漂移王',hits:'碰撞王'};
 const awards=(c.honors||[]).map(p=>{
  const v=p.kind==='fastest'?stamp(p.value/1000):p.value+({champion:' 分',drift:' m',hits:' 次'}[p.kind]||'');
  return special[p.kind]+'　'+p.name+'　'+v+(p.course!=null?'　'+routes[p.course]:'');
 });
 return ['总积分　/　三站得分',...rows,...(awards.length?['',...awards]:[])].join('\n');
}
