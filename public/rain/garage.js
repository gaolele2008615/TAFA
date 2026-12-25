const $=id=>document.getElementById(id);
export const names=['20 号拉力赛车','小米 SU7','保时捷 911 Carrera','小米 SU7 Max','保时捷 911 Carrera GTS'];
const specs=[
 ['A3 RALLY','四驱  /  碎石胎  /  抓地出弯',219,1290,2635],
 ['SU7','后驱  /  纯电单速  /  长轴距',220,1980,3000],
 ['911 CARRERA','后置后驱  /  短轴距  /  强劲加速',290,1520,2450],
 ['SU7 MAX','双电机四驱  /  瞬时扭矩  /  主动尾翼',495,2205,3000],
 ['911 GTS','后置后驱  /  混动  /  主动尾翼',398,1595,2450]
];
export const routes=['雾岭林道','滨海新城','雪峰盘山道','金穗乡野','海湾国际赛车场','赤岩峡谷','风车海岸','千灯水镇','深海隧道'];
const tags=['FOREST PASS','PORT CITY','ALPINE CREST','HARVEST TRAIL','BAY CIRCUIT','RED CANYON','WIND COAST','LANTERN QUAY','DEEP BLUE'];
const details=['林间湿地  /  窄弯','滨水大道  /  跨海桥','连续回头弯  /  爬坡','车辙  /  起伏砂石','闭环  /  赛道日','石拱  /  急弯下坡','跨海长直道  /  风电场','石板巷  /  灯市连弯','水下弯道  /  鲸鲨巡游'];
export const lamps=['关灯','近光','远光'],rains=['小雨','中雨','大雨','晴天'];
export const setup={car:3,course:6,night:0,lights:0,rain:3};
try{
 const saved=JSON.parse(localStorage.getItem('rain.v11.setup'));
 for(const [k,max] of Object.entries({car:4,course:routes.length-1,night:1,lights:2,rain:3})){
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
const tripOrder=[5,6,7,8,0,1,2,3,4];
const query=new URLSearchParams(location.search),openTrip=query.get('route');
const shared=['canyon','coast','lantern','deep'].indexOf(openTrip);
if(shared>=0&&!location.hash){
 setup.course=5+shared;
 setup.rain=query.get('weather')==='heavy'?2:shared===2?1:3;
 setNight(shared===2);
}
const labels=[
 ['vehicles','car',['拉力赛车','小米 SU7','SU7 Max','保时捷 911','911 GTS'],[0,1,3,2,4]],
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
   if(idx>=5){const fresh=document.createElement('em');fresh.innerText='NEW';node.append(fresh)}
   node.style.setProperty('--card','url(course'+idx+'.jpg)');node.append(tag,code);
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
 if(r.left<view.left-1||r.right>view.right+1)
  shelf.scrollLeft+=r.left-view.left+(r.width-view.width)*.5;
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
 $('lobby').style.setProperty('--image','url('+(setup.rain===3?'clear':'look')+car+'.jpg)');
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
