import {viewport} from './landscape.js?v=17';
import {orbit} from './gesture.js?v=17';
import {setup,lamps,rains,names} from './garage.js?v=17';

const viewpoints=['前侧','正侧','后侧','正后','大灯','轮毂','尾灯','俯视','正前'];
const order=[0,1,3,2,4,5,6,7,8];
const $=s=>document.getElementById(s);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function walk(actions){
 const canvas=$('track'),view=$('inspection');
 let panel=0,spin=0,rise=0,zoom=1,show=false,brake=false,bay=false;
 function paint(){
  $('currentCar').textContent=$('edition').textContent;
  $('foil').hidden=setup.car!==3&&setup.car!==4;
  $('foil').textContent=(show?'收起':'展开')+(setup.car===4?'尾翼和风门':'尾翼');
  $('foil').setAttribute('aria-pressed',String(show));
  $('bay').textContent=bay?'回赛道':'进展厅';
  $('bay').setAttribute('aria-pressed',String(bay));
  $('showLight').textContent=lamps[setup.lights];
  $('showDay').textContent=setup.night?'夜晚':'白天';
  $('showRain').textContent=rains[setup.rain];
  for(const [i,item] of [...$('angles').children].entries())item.setAttribute('aria-pressed',String(i===panel));
 }
 function angle(i){
  panel=(i+viewpoints.length)%viewpoints.length;
  spin=rise=0;zoom=1;paint()
 }
 for(const [i,title] of viewpoints.entries()){
  const button=document.createElement('button');button.textContent=title;button.onclick=()=>angle(i);$('angles').append(button)
 }
 // Always display a complete model. The requested index moves immediately
 // so rapid arrows can skip cars; only the last fully fetched choice can
 // reach the engine, saved setup or paint shop.
 const cached=new Set(),status=document.createElement('div'),label=document.createElement('span'),retry=document.createElement('button');
 status.id='modelState';status.hidden=true;status.setAttribute('role','status');
 retry.type='button';retry.textContent='重试';
 status.append(label,retry);view.querySelector('.upper').append(status);
 let request=0,pending=-1,delay=0;
 function busy(value){
  $('driveNow').disabled=value;
  $('changeModel').setAttribute('aria-busy',String(value));
  for(const button of $('finishOptions').querySelectorAll('button'))button.disabled=value;
  status.hidden=!value;retry.hidden=true;retry.onclick=null;
 }
 function cancel(){
  request++;pending=-1;clearTimeout(delay);busy(false);
 }
 function vehicle(i){
  const car=order[(i+order.length)%order.length];
  if(car===setup.car){if(pending<0){show=false;angle(panel)}cancel();return}
  const skipping=pending>=0;pending=car;
  const ticket=++request,latest=()=>actions.active()&&ticket===request;
  clearTimeout(delay);busy(true);label.textContent='载入 '+names[car];
  async function load(){
   try{
    await actions.loadCar(car,(n,total,retrying)=>{
     if(actions.active()&&pending===car)label.textContent=(retrying?'正在重试 ':'载入 ')+names[car]+'　'+Math.min(99,Math.round(100*n/total))+'%';
    });
   }catch{
    if(!latest())return;
    cancel();status.hidden=retry.hidden=false;
    label.textContent=names[car]+' 载入失败';
    retry.onclick=()=>vehicle(order.indexOf(car));return;
   }
   cached.add(car);
   if(!latest())return;
   cancel();show=false;actions.switchCar(car);angle(panel);
  }
  // Start the first cold selection on the next event turn. Coalesce
  // additional rapid taps only while the previous choice is loading.
  if(cached.has(car))load();else delay=setTimeout(load,skipping?65:0);
 }
 function adjust(code){actions.change(code);paint()}
 const selected=()=>order.indexOf(pending<0?setup.car:pending);
 $('prevCar').onclick=()=>vehicle(selected()-1);
 $('nextCar').onclick=()=>vehicle(selected()+1);
 $('foil').onclick=()=>{if(setup.car===3||setup.car===4){show=!show;paint()}};
 $('bay').onclick=()=>{bay=!bay;paint()};
 $('showDay').onclick=()=>adjust('KeyY');
 $('showRain').onclick=()=>adjust('KeyN');
 $('showLight').onclick=()=>adjust('KeyL');
 $('closeView').onclick=actions.close;$('driveNow').onclick=actions.drive;
 function key(e){
  const code=e.code;
  const f=({ArrowLeft:'prevCar',ArrowRight:'nextCar',KeyJ:'bay',KeyE:'foil',KeyL:'showLight',KeyY:'showDay',KeyN:'showRain',
    KeyP:'closeView',Backspace:'closeView',Escape:'closeView',KeyW:'driveNow'})[code];
  if(!f&&!['Tab','KeyH','KeyR','Space','KeyG'].includes(code)&&!/^Digit[1-9]$/.test(code))return;
  e.preventDefault();if(e.repeat)return;
  if(f)$(f).click();
  else if(code==='Tab')angle(panel+(e.shiftKey?-1:1));
  else if(code==='KeyR')angle(panel);
  else if(code==='Space')brake=true;
  else if(code==='KeyH')view.classList.toggle('clean');
  else if(code==='KeyG')adjust('KeyG');
  else vehicle(Number(code.at(-1))-1)
 }
 addEventListener('keyup',e=>{if(e.code==='Space')brake=false},true);
 addEventListener('blur',()=>{brake=false});

 const resetGesture=orbit(canvas,actions.active,(dx,dy)=>{
  const scale=310/Math.max(400,viewport.width);
  spin+=dx*scale;
  spin=panel<4||panel>=7?spin%360:clamp(spin,-25,25);
  rise=clamp(rise+dy*scale*.8,-32,67);
 },amount=>zoom=clamp(zoom*Math.exp(amount),.41,1.47));
 canvas.addEventListener('wheel',e=>{
  if(!actions.active())return;
  e.preventDefault();zoom=clamp(zoom*Math.exp(clamp(e.deltaY*.0015,-.28,.28)),.41,1.47)
 },{passive:false});
 return {key,cancel,open(){
  cancel();cached.add(setup.car);show=brake=false;resetGesture();bay=setup.rain===3&&!setup.night;view.classList.remove('clean');angle(0)
 },read(a){
  a[16]=panel;a[17]=spin;a[18]=rise;a[19]=zoom;a[20]=+show;a[21]=+brake;a[22]=+bay
 }};
}
