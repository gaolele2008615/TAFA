import {viewport} from './landscape.js?v=15';
const $=id=>document.getElementById(id);
export const names=['20 号拉力赛车','小米 SU7','保时捷 911 Carrera','小米 SU7 Max','保时捷 911 Carrera GTS','星隼 R6'];
const specs=[
 ['A3 RALLY','四驱  /  碎石胎  /  抓地出弯',219,1290,2635],
 ['SU7','后驱  /  纯电单速  /  长轴距',220,1980,3000],
 ['911 CARRERA','后置后驱  /  短轴距  /  强劲加速',290,1520,2450],
 ['SU7 MAX','双电机四驱  /  瞬时扭矩  /  主动尾翼',495,2205,3000],
 ['911 GTS','后置后驱  /  混动  /  主动尾翼',398,1595,2450],
 ['FALCON R6','轻量后驱  /  六速  /  短轴距',219,1180,2450]
];
export const routes=['雾岭林道','滨海新城','雪峰盘山道','金穗乡野','海湾国际赛车场','赤岩峡谷','风车海岸','千灯水镇','深海隧道','极光冰湾'];
const tags=['FOREST PASS','PORT CITY','ALPINE CREST','HARVEST TRAIL','BAY CIRCUIT','RED CANYON','WIND COAST','LANTERN QUAY','DEEP BLUE','AURORA FJORD'];
const details=['林间湿地  /  窄弯','滨水大道  /  跨海桥','连续回头弯  /  爬坡','车辙  /  起伏砂石','闭环  /  赛道日','石拱  /  急弯下坡','跨海长直道  /  风电场','石板巷  /  灯市连弯','水下弯道  /  鲸鲨巡游','雪山海湾  /  极光长桥'];
export const lamps=['关灯','近光','远光'],rains=['小雨','中雨','大雨','晴天'];
export const setup={car:3,course:6,night:0,lights:0,rain:3};
try{
 const saved=JSON.parse(localStorage.getItem('rain.v11.setup'));
 for(const [k,max] of Object.entries({car:names.length-1,course:routes.length-1,night:1,lights:2,rain:3})){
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
const tripOrder=[9,8,7,6,5,0,1,2,3,4];
const query=new URLSearchParams(location.search),openTrip=query.get('route');
export const sharedRoute=['forest','city','alpine','harvest','circuit','canyon','coast','lantern','deep','aurora'].indexOf(openTrip);
if(sharedRoute>=0&&!location.hash){
 setup.course=sharedRoute;
 setup.rain=query.get('weather')==='heavy'?2:sharedRoute===7?1:3;
 setNight(sharedRoute===7||sharedRoute===9);
 if(sharedRoute===9&&!query.has('car'))setup.car=5;
}
const sharedCar=['rally','su7','carrera','su7max','gts','falcon'].indexOf(query.get('car'));
if(!location.hash&&sharedCar>=0)setup.car=sharedCar;
// Content hashes are refreshed by node polar/preview.mjs. All originals
// stay available for desktop and for older WebViews without WebP decoding.
const previewHashes={"clear0":"c53e421ae73015ac","clear1":"d80021550df2edf5","clear2":"09942ddedfadec4b","clear3":"3683b3227db5cd33","clear4":"8a8bc1d936b6cd78","clear5":"f792359f3756d89e","course0":"75ce7bb4d1c89cf2","course1":"a89ee269169c760e","course2":"7cab02e23b743a0c","course3":"b0111225000cd84f","course4":"ecf7d49c63b29ecb","course5":"a6378c863d86a7db","course6":"ff443f92dc66cd24","course7":"2c14400a41d1fd11","course8":"c7dd56ef87f978fb","course9":"b41bf697b5d45f6b","look0":"dc5f05f19b4d5121","look1":"d80021550df2edf5","look2":"73093bbeec00fe1c","look3":"425fd4167e7b8e17","look4":"e6fd0a93da0406ed","look5":"c39bbf40d87613b3","night5":"cf7a846cdb5391a3","storm5":"f06088be4d74fdba"};
const compactImages=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0&&Math.max(screen.width,screen.height)<=1024;
const requested=new WeakMap();
function preview(el,key,name){
 if(requested.get(el)===name)return;
 requested.set(el,name);
 const set=file=>{if(requested.get(el)===name)el.style.setProperty(key,'url('+file+')')};
 if(!compactImages||!previewHashes[name]){set(name+'.jpg');return}
 const file='preview/'+previewHashes[name]+'.webp';
 const img=new Image();
 img.decoding='async';img.fetchPriority=key==='--image'?'high':'low';
 img.onload=()=>set(file);
 img.onerror=()=>set(name+'.jpg');
 img.src=file;
}
// Observe the clipping shelf itself so the same code works before and
// after a portrait phone rotates its landscape view by a quarter turn.
const previews=compactImages&&'IntersectionObserver' in window?new IntersectionObserver(entries=>{
 for(const {isIntersecting,target} of entries)if(isIntersecting){
  previews.unobserve(target);preview(target,'--card','course'+target.dataset.index);
 }
},{root:$('places'),rootMargin:'32px'}):null;
const labels=[
 ['vehicles','car',['拉力赛车','小米 SU7','SU7 Max','保时捷 911','911 GTS','星隼 R6'],[0,1,3,2,4,5]],
 ['clouds','rain',['晴天','小雨','中雨','大雨'],[3,0,1,2]],
 ['timeOfDay','night',['白天','夜晚']],
 ['beams','lights',['关闭','近光','远光']],
 ['places','course',tripOrder.map(i=>routes[i]),tripOrder]
];
for(const [id,k,opts,indices] of labels){
 opts.forEach((label,i)=>{
  const node=document.createElement('button'),idx=indices?.[i]??i;
  node.dataset.index=idx;node.textContent=label;
  if(id==='places'){
   const tag=document.createElement('small'),code=document.createElement('i');
   tag.textContent=tags[idx];code.textContent=String(idx+1).padStart(2,'0');
   node.title=label+'　·　'+details[idx];node.setAttribute('aria-label',label+'，'+details[idx]);
   if(idx===9){const fresh=document.createElement('em');fresh.innerText='NEW';node.append(fresh)}
   if(previews)previews.observe(node);else preview(node,'--card','course'+idx);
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
 const shot=car===5&&setup.night?(setup.rain===3?'night':'storm'):(setup.rain===3?'clear':'look');
 preview($('lobby'),'--image',shot+car);
 $('edition').textContent=title;$('trait').textContent=trait;
 $('power').textContent=power+' kW';$('mass').textContent=mass+' kg';$('wheelbase').textContent=base+' mm';
 $('condition').textContent=details[course];
 $('routeName').textContent=routes[course];
 if(!shelf.clientWidth)lastCourse=-1;
 else if(lastCourse!==course){lastCourse=course;requestAnimationFrame(showTrip)}
 $('meeting').textContent=routes[course];$('panelCourse').textContent=routes[course]+'　/　'+names[car];
 $('light').textContent=lamps[setup.lights];$('raceRain').textContent=$('weather').textContent=rains[setup.rain];
 $('raceTime').textContent=$('roomTime').textContent=setup.night?'夜晚':'白天';
}
paint();
