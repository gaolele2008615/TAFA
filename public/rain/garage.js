const $=id=>document.getElementById(id);
export const names=['20 号拉力赛车','小米 SU7','保时捷 911 Carrera','小米 SU7 Max','保时捷 911 Carrera GTS'];
const specs=[
 ['A3 RALLY','四驱  /  碎石胎  /  抓地出弯',219,1290,2635],
 ['SU7','后驱  /  纯电单速  /  长轴距',220,1980,3000],
 ['911 CARRERA','后置后驱  /  短轴距  /  强劲加速',290,1520,2450],
 ['SU7 MAX','双电机四驱  /  瞬时扭矩  /  主动尾翼',495,2205,3000],
 ['911 GTS','后置后驱  /  混动  /  主动尾翼',398,1595,2450]
];
export const routes=['雾岭林道','滨海新城','雪峰盘山道','金穗乡野','海湾国际赛车场'];
const tags=['FOREST PASS','PORT CITY','ALPINE CREST','HARVEST TRAIL','BAY CIRCUIT'];
const details=['林间湿地  /  窄弯','滨水大道  /  跨海桥','连续回头弯  /  爬坡','车辙  /  起伏砂石','闭环  /  赛道日'];
export const lamps=['关灯','近光','远光'],rains=['小雨','中雨','大雨','晴天'];
export const setup={car:3,course:4,night:0,lights:0,rain:3};
try{
 const saved=JSON.parse(localStorage.getItem('rain.v11.setup'));
 for(const [k,max] of Object.entries({car:4,course:4,night:1,lights:2,rain:3})){
  if(Number.isInteger(saved?.[k])&&saved[k]>=0&&saved[k]<=max)setup[k]=saved[k];
 }
}catch{}
export function remember(){try{localStorage.setItem('rain.v11.setup',JSON.stringify(setup))}catch{}}
export function setNight(v){
 setup.night=Number(v);
 setup.lights=setup.night||setup.rain!==3?1:0;
}
const labels=[
 ['vehicles','car',['拉力赛车','小米 SU7','SU7 Max','保时捷 911','911 GTS'],[0,1,3,2,4]],
 ['clouds','rain',['晴天','小雨','中雨','大雨'],[3,0,1,2]],
 ['timeOfDay','night',['白天','夜晚']],
 ['beams','lights',['关闭','近光','远光']],
 ['places','course',routes]
];
for(const [id,k,opts,indices] of labels){
 opts.forEach((label,i)=>{
  const node=document.createElement('button'),idx=indices?.[i]??i;
  node.dataset.index=idx;node.textContent=label;
  if(id==='places'){
   const tag=document.createElement('small'),code=document.createElement('i');
   tag.textContent=tags[i];code.textContent='0'+(i+1);
   node.style.setProperty('--card','url(course'+i+'.jpg)');node.append(tag,code);
  }
  node.onclick=()=>{
   if(k==='night')setNight(idx);else setup[k]=idx;
   paint();remember();
  };
  $(id).append(node);
 });
}
export function paint(){
 const {car,course}=setup;
 for(const [id,k] of labels)for(const item of $(id).children)item.setAttribute('aria-pressed',Number(item.dataset.index)===setup[k]?'true':'false');
 const [title,trait,power,mass,base]=specs[car];
 $('lobby').style.setProperty('--image','url(look'+car+'.jpg)');
 $('edition').textContent=title;$('trait').textContent=trait;
 $('power').textContent=power+' kW';$('mass').textContent=mass+' kg';$('wheelbase').textContent=base+' mm';
 $('condition').textContent='3.00 KM　 /　 '+details[course];
 $('meeting').textContent=routes[course];$('panelCourse').textContent=routes[course]+'　/　'+names[car];
 $('light').textContent=lamps[setup.lights];$('raceRain').textContent=$('weather').textContent=rains[setup.rain];
 $('raceTime').textContent=$('roomTime').textContent=setup.night?'夜晚':'白天';
}
paint();
