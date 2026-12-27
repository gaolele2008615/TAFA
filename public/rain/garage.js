import {viewport} from './landscape.js?v=17';
const $=id=>document.getElementById(id);
export const names=['20 号拉力赛车','小米 SU7','保时捷 911 Carrera','小米 SU7 Max','保时捷 911 Carrera GTS','星隼 R6','飞燕 S2','霜狼 R4','远帆 GT'];
const specs=[
 ['A3 RALLY','四驱  /  碎石胎  /  抓地出弯',219,1290,2635],
 ['SU7','后驱  /  纯电单速  /  长轴距',220,1980,3000],
 ['911 CARRERA','后置后驱  /  短轴距  /  强劲加速',290,1520,2450],
 ['SU7 MAX','双电机四驱  /  瞬时扭矩  /  主动尾翼',495,2205,3000],
 ['911 GTS','后置后驱  /  混动  /  主动尾翼',398,1595,2450],
 ['FALCON R6','轻量后驱  /  六速  /  短轴距',219,1180,2450],
 ['SWALLOW S2','飞燕 S2  /  轻量后驱  /  双门跑车',167,1090,2380],
 ['LUPUS R4','霜狼 R4  /  四驱  /  性能轿车',276,1565,2690],
 ['VOYAGER GT','远帆 GT  /  八速  /  性能旅行车',418,1930,2920]
];
export const routes=['雾岭林道','滨海新城','雪峰盘山道','金穗乡野','海湾国际赛车场','赤岩峡谷','风车海岸','千灯水镇','深海隧道','极光冰湾','山城重庆','雾杉山道','上海滨江','瑞士雪境','沙漠高速','地下车库'];
const tags=['FOREST PASS','PORT CITY','ALPINE CREST','HARVEST TRAIL','BAY CIRCUIT','RED CANYON','WIND COAST','LANTERN QUAY','DEEP BLUE','AURORA FJORD','CHONGQING','KIRI PASS','RIVER VIADUCT','SWISS PASS','DESERT EXPRESS','UNDERGROUND'];
const details=['林间湿地  /  窄弯','滨水大道  /  跨海桥','连续回头弯  /  爬坡','车辙  /  起伏砂石','闭环  /  赛道日','石拱  /  急弯下坡','跨海长直道  /  风电场','石板巷  /  灯市连弯','水下弯道  /  鲸鲨巡游','雪山海湾  /  极光长桥','两江高架  /  轻轨穿楼','日式山道  /  发卡弯','浦江灯火  /  高架','冰川  /  盘山公路','沙海  /  长直道','多层地库  /  坡道'];
export const lamps=['关灯','近光','远光'],rains=['小雨','中雨','大雨','晴天','动态'];
export const setup={car:3,course:10,night:1,lights:1,rain:1};
try{
 const saved=JSON.parse(localStorage.getItem('rain.v11.setup'));
 for(const [k,max] of Object.entries({car:names.length-1,course:routes.length-1,night:1,lights:2,rain:rains.length-1})){
  if(Number.isInteger(saved?.[k])&&saved[k]>=0&&saved[k]<=max)setup[k]=saved[k];
 }
}catch{}
export function remember(){try{localStorage.setItem('rain.v11.setup',JSON.stringify(setup))}catch{}}
export function setNight(v){
 setup.night=Number(v);
 setup.lights=setup.night||setup.rain!==3?1:0;
}
// A shared route opens in the garage. The choice is only saved if the player
// changes a setting or starts a drive. A room invitation takes precedence.
export const tripOrder=[11,12,13,14,15,10,9,8,7,6,5,0,1,2,3,4];
const query=new URLSearchParams(location.search),openTrip=query.get('route');
export const sharedRoute=['forest','city','alpine','harvest','circuit','canyon','coast','lantern','deep','aurora','chongqing','kiri','shanghai','swiss','desert','parking'].indexOf(openTrip);
if(sharedRoute>=0&&!location.hash){
 setup.course=sharedRoute;
 setup.rain=new Map([['heavy',2],['clear',3],['light',0],['rain',1],['dynamic',4]]).get(query.get('weather'))??([11,12].includes(sharedRoute)?4:[7,10].includes(sharedRoute)?1:3);
 setNight(query.get('time')==='night'||(query.get('time')!=='day'&&[7,9,10,11,12,15].includes(sharedRoute)));
 if(!query.has('car'))setup.car=({9:5,11:6,12:8,13:7,14:8,15:6})[sharedRoute]??setup.car;
}
const sharedCar=['rally','su7','carrera','su7max','gts','falcon','swallow','lupus','voyager'].indexOf(query.get('car'));
if(!location.hash&&sharedCar>=0)setup.car=sharedCar;
// Content hashes are refreshed by node v17/core/preview.cjs. All originals
// stay available for desktop and for older WebViews without WebP decoding.
const previewHashes={"clear0":"c53e421ae73015ac","clear1":"d80021550df2edf5","clear2":"09942ddedfadec4b","clear3":"3683b3227db5cd33","clear4":"8a8bc1d936b6cd78","clear5":"f792359f3756d89e","clear6":"333e0c32be656e14","clear7":"b9473cf851730a90","clear8":"7fab36907afd2ae3","course0":"75ce7bb4d1c89cf2","course1":"a89ee269169c760e","course10":"3360a704dd91e116","course11":"363e36d7fa3d07ec","course12":"d37db8ea32142a59","course13":"3f5e96feef8b6ab2","course14":"57b338a79c7b3a5d","course15":"9605b0ccecdf823a","course2":"7cab02e23b743a0c","course3":"b0111225000cd84f","course4":"ecf7d49c63b29ecb","course5":"a6378c863d86a7db","course6":"ff443f92dc66cd24","course7":"2c14400a41d1fd11","course8":"c7dd56ef87f978fb","course9":"b41bf697b5d45f6b","look0":"dc5f05f19b4d5121","look1":"6c86a1c187bd9ed6","look2":"73093bbeec00fe1c","look3":"425fd4167e7b8e17","look4":"e6fd0a93da0406ed","look5":"c39bbf40d87613b3","look6":"8dde6fbfba55229f","look7":"ac63feafa9d89abe","look8":"a9e11c1efea1ab74","night5":"cf7a846cdb5391a3","night6":"a757fd82bf7d04dd","night7":"70edcb0ad137a282","night8":"815aaa58afd41562","storm5":"f06088be4d74fdba","storm6":"2e20582e91f663a0","storm7":"9cd30ca11749eb18","storm8":"5237371c9bceae69"};
const cityShots={"cqclear0":"d65a14f430a9edbe","cqclear1":"f8a2f04cf73983be","cqclear2":"09c50bc57655d712","cqclear3":"1a767ba05a3bb622","cqclear4":"8af20da0439114d5","cqclear5":"d239665e3f950927","cqclear6":"6eb797facf4cdf82","cqclear7":"dd0fbff3c10488c5","cqclear8":"e043b028cfd2324b","cqlook0":"354e82039b93d475","cqlook1":"eca1de81a7017a4b","cqlook2":"eecb437c2e89e31e","cqlook3":"bdf5fa1cceb74be3","cqlook4":"35d0986af011bd54","cqlook5":"24a6033b4e3217c8","cqlook6":"45788bdd1efc77b5","cqlook7":"28149ed59b799a18","cqlook8":"3d07364ff957d2bf","cqnight0":"e9dca705715dba19","cqnight1":"d71b95e10e0dd71d","cqnight2":"83bec0cceac80b00","cqnight3":"a29382bc867d3243","cqnight4":"1dba1a7d125302ca","cqnight5":"5d779abd19bfd1b9","cqnight6":"8d1d2faf645e3c49","cqnight7":"0545313ec0155217","cqnight8":"905d7c3984ffb7af","cqstorm0":"b63ccca6c26d21e8","cqstorm1":"dc4ec4bfa2289944","cqstorm2":"aaf9608d5ae8ab02","cqstorm3":"ec9a6fb3024f5646","cqstorm4":"b41a7bedb574b905","cqstorm5":"2a360ddc67fcde62","cqstorm6":"1fbd462deb318336","cqstorm7":"ddb0aefcd2952675","cqstorm8":"f7f77ab10ff2bdd0"};
const compactImages=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0&&Math.max(screen.width,screen.height)<=1024;
const cardHints={"hint0":"9a03f4727857e5e5","hint1":"fc22f6b5d3166c42","hint2":"2b394dfe49146147","hint3":"8888a75c910b0d50","hint4":"b2bff000f66564d2","hint5":"623ac16fbf5ff022","hint6":"c40a83dcd4b87db0","hint7":"0c5ef12235380d9b","hint8":"392c957f7b887f37","hint9":"261d81e912f81239","hint10":"fea0e9e7a7f42092","hint11":"2b715c07aee345ba","hint12":"5ccabba81c5122e7","hint13":"64c6347d1c2f3687","hint14":"b2f0de07cef3dbe9","hint15":"5669785472c42d0d"};
const requested=new WeakMap();
function preview(el,key,name,fallback=name){
 if(requested.get(el)===name)return;
 requested.set(el,name);
 const set=file=>{if(requested.get(el)===name)el.style.setProperty(key,'url('+file+')')};
 const hash=cardHints[name]||cityShots[name]||((compactImages||key!=='--image')&&previewHashes[name]);
 if(!hash){set(fallback+'.jpg');return}
 const file='preview/'+hash+'.webp';
 const img=new Image();
 img.decoding='async';img.fetchPriority=key==='--image'?'high':'low';
 img.onload=()=>set(file);
 img.onerror=()=>set(fallback+'.jpg');
 img.src=file;
}
// A direct invite can initially put the entire route shelf behind a
// blurred modal. Load small backplates only there. Closing, cancelling,
// or returning from the run restores the same full artwork as normal.
let covered=!location.hash&&['cruise','friends','tandem','drill','cup'].includes(query.get('play'));
const backplates=new Set();
function exposeCard(target){
 const i=target.dataset.index;
 if(covered)backplates.add(target);
 preview(target,'--card',(covered?'hint':'course')+i,'course'+i);
}
export function revealShelf(){
 if(!covered)return;
 covered=false;
 for(const target of backplates)exposeCard(target);
 backplates.clear();
}
$('nightDesk').addEventListener('close',()=>{
 if(!$('nightDesk').open&&!$('home').hidden&&!$('lobby').hidden&&$('loading').hidden)revealShelf();
});
// Observe the clipping shelf itself so the same code works before and
// after a portrait phone rotates its landscape view by a quarter turn.
const previews='IntersectionObserver' in window?new IntersectionObserver(entries=>{
 for(const {isIntersecting,target} of entries)if(isIntersecting){
  previews.unobserve(target);exposeCard(target);
 }
},{root:$('places'),rootMargin:'32px'}):null;
export function planImage(el,index){
 // Leg pickers may show a route outside the scroll shelf's visible range.
 preview(el,'--road','course'+index);
}
const labels=[
 ['vehicles','car',['拉力赛车','小米 SU7','SU7 Max','保时捷 911','911 GTS','星隼 R6','飞燕 S2','霜狼 R4','远帆 GT'],[0,1,3,2,4,5,6,7,8]],
 ['clouds','rain',['晴天','小雨','中雨','大雨','动态'],[3,0,1,2,4]],
 ['timeOfDay','night',['白天','夜晚']],
 ['beams','lights',['关闭','近光','远光']],
 ['places','course',tripOrder.map(i=>routes[i]),tripOrder]
];
for(const [id,k,opts,indices] of labels){
 opts.forEach((label,i)=>{
  const node=document.createElement('button'),idx=indices?.[i]??i;
  node.dataset.index=idx;node.textContent=label;
  if(id==='vehicles'){
   node.dataset.short=['拉力','SU7','911','MAX','GTS','R6','S2','R4','GT'][idx];
   node.title=names[idx]+'　('+String(i+1)+')';node.setAttribute('aria-label',names[idx]);
  }
  if(id==='clouds'&&idx===4)node.title='雨带沿路线移动，雨停后路面逐渐变干';
  if(id==='places'){
   const tag=document.createElement('small'),code=document.createElement('i');
   tag.textContent=tags[idx];code.textContent=String(idx+1).padStart(2,'0');
   node.title=label+'　·　'+details[idx];node.setAttribute('aria-label',label+'，'+details[idx]);
   if(idx>=11){const fresh=document.createElement('em');fresh.innerText='NEW';node.append(fresh)}
   if(previews)previews.observe(node);else exposeCard(node);
   node.append(tag,code);
  }
  node.onclick=()=>{
   if(k==='night')setNight(idx);else setup[k]=idx;
   paint();remember();
  };
  $(id).append(node);
 });
}
const shelf=$('places');
// When the shorter garage scrolls, keep the tool strip aligned with its header.
const garage=$('lobby');
garage.addEventListener('scroll',()=>{
 $('tools').style.setProperty('--garage-shift',-Math.max(0,garage.scrollTop)+'px');
},{passive:true});
function showTrip(){
 const active=shelf.querySelector('[aria-pressed=true]');
 if(!active||!shelf.clientWidth||shelf.scrollWidth<=shelf.clientWidth)return;
 const r=active.getBoundingClientRect(),view=shelf.getBoundingClientRect();
 const offset=viewport.turned?r.top-view.top:r.left-view.left;
 const space=shelf.clientWidth-active.offsetWidth;
 if(offset< -1||offset>space+1)shelf.scrollLeft+=offset-space*.5;
}
function step(direction){
 const slot=tripOrder.indexOf(setup.course);
 const idx=tripOrder[(slot+direction+tripOrder.length)%tripOrder.length];
 shelf.querySelector('[data-index="'+idx+'"]').click();
}
$('previousRoute').onclick=()=>step(-1);
$('nextRoute').onclick=()=>step(1);
shelf.addEventListener('keydown',e=>{
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
  e.preventDefault();step(e.key==='ArrowRight'?1:-1);shelf.querySelector('[aria-pressed=true]').focus({preventScroll:true});
 }
});
let lastCourse=-1;
addEventListener('resize',()=>requestAnimationFrame(showTrip));
export function paint(){
 const {car,course}=setup;
 for(const [id,k] of labels)for(const item of $(id).children)item.setAttribute('aria-pressed',Number(item.dataset.index)===setup[k]?'true':'false');
 const [title,trait,power,mass,base]=specs[car];
 const shot=car>=5&&setup.night?(setup.rain===3?'night':'storm'):(setup.rain===3?'clear':'look');
 const local=course===10;
 garage.classList.toggle('cq',local);
 const cq=setup.night?(setup.rain===3?'night':'storm'):(setup.rain===3?'clear':'look');
 if(!garage.hidden)preview(garage,'--image',local?'cq'+cq+car:shot+car,shot+car);
 $('edition').textContent=title;$('trait').textContent=trait;
 $('power').textContent=power+' kW';$('mass').textContent=mass+' kg';$('wheelbase').textContent=base+' mm';
 $('condition').textContent=course===15?'室内干地  /  多层坡道':details[course];
 $('clouds').title=course===15?'车库内不下雨，天气只影响室外光线':'';
 if($('vehicles').dataset.selected!==String(car))$('vehicles').dataset.selected=String(car);
 $('routeName').textContent=routes[course];
 if(!shelf.clientWidth)lastCourse=-1;
 else if(lastCourse!==course){lastCourse=course;requestAnimationFrame(showTrip)}
 $('meeting').textContent=routes[course];$('panelCourse').textContent=routes[course]+'　/　'+names[car];
 $('light').textContent=lamps[setup.lights];$('raceRain').textContent=$('weather').textContent=rains[setup.rain];
 $('raceTime').textContent=$('roomTime').textContent=setup.night?'夜晚':'白天';
}
paint();
