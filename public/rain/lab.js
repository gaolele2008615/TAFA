import {orbit} from './gesture.js?v=17';
import {setup} from './garage.js?v=17';

export function testBay(active,close){
 const $=s=>document.getElementById(s);
 const area=$('proving'),canvas=$('track'),parts=['车头','车尾','左前门','右前门','左后门','右后门'];
 const speeds=[18,38,72];
 let count=0,target=0,speed=2,busy=false,freeze=false,held=0,dx=0,dy=0,zoom=0,signature='';
 const command=n=>{if(!busy||n>=11)held=n};
 for(const [index,name] of parts.entries()){
  const b=document.createElement('button');b.textContent=name;
  b.onclick=()=>command(index+1);$('targets').append(b)
 }
 for(const [index,kph] of speeds.entries()){
  const b=document.createElement('button');b.textContent=kph+' km/h';b.onclick=()=>command(7+index);
  $('severity').append(b)
 }
 $('offset').onclick=()=>command(14);
 $('fixCar').onclick=()=>command(11);
 $('strike').onclick=()=>command(busy?13:12);
 $('closeLab').onclick=close;
 const hide=()=>area.classList.toggle('clean');
 function paint(a){
  target=a[70];speed=a[71];busy=a[73]>.5;freeze=a[74]>.5;
  const state=[count,target,speed,busy,freeze,a[72],a[68],a[69],a[80+target],a[77],a[78],a[104]].join(',');
  if(signature===state)return;
  signature=state;
  $('testDrive').hidden=busy||!a[86];$('offset').disabled=busy;
  $('offset').textContent=a[104]===0?'居中':target<2?(a[104]<0?'偏左':'偏右'):(a[104]<0?'靠后':'靠前');
  for(const [i,b] of [...$('targets').children].entries()){
   b.hidden=i>=count;b.setAttribute('aria-pressed',String(i===target));b.disabled=busy;
  }
  for(const [i,b] of [...$('severity').children].entries()){
   b.setAttribute('aria-pressed',String(i===speed));b.disabled=busy;
  }
  $('strike').textContent=busy?(freeze?'继续':'暂停'):'C　撞击';
  $('strikeCount').textContent='撞击 '+a[72]+' 次　脱落 '+a[68]+' 件　玻璃碎裂 '+a[69]+' 块';
  const depth=a[80+target];
  $('partState').textContent=(['前保险杠','后保险杠'][target]||parts[target])+'　'+(depth>=.985?'脱落':depth>.74?"半脱垂":depth>.40?'变形':depth>.0?'擦伤':busy?'准备撞击':'完好')+
    (target>=2&&depth>=.55?' · 车窗碎裂':target===0&&a[77]>.066?(a[107]?' · 前挡夹层白化':' · 前挡开裂'):target===1&&a[78]>.081?(a[78]>=.77?' · 后挡碎裂':' · 后挡开裂'):'');
 }
 function key(e){
  if(!['Escape','Backspace','KeyH','KeyR','KeyC','KeyV','KeyQ','Enter','Space','Digit1','Digit2','Digit3','Tab','ArrowRight','ArrowLeft'].includes(e.code))return;
  e.preventDefault();if(e.repeat)return;
  switch(e.code){
   case 'Escape':case 'Backspace':close();return;
   case 'KeyH':hide();return;
   case 'KeyV':if(!$('testDrive').hidden)$('testDrive').click();return;
   case 'KeyR':command(11);return;
   case 'KeyQ':if(!busy)command(14);return;
   case 'KeyC':case 'Enter':command(12);return;
   case 'Space':if(busy)command(13);return;
   case 'Tab':case 'ArrowLeft':case 'ArrowRight':command(1+(target+count+(e.code==='ArrowLeft'||e.shiftKey?-1:1))%count);return;
   default:command(6+Number(e.code.slice(-1)));
  }
 }

 const resetGesture=orbit(canvas,active,(x,y)=>{dx+=x*.37;dy-=y*.27},amount=>zoom+=amount);
 canvas.addEventListener('wheel',e=>{if(active()){e.preventDefault();zoom+=Math.max(-.21,Math.min(.21,e.deltaY*.0013))}},{passive:false});
 return {key,paint,
  open(){
   count=[2,4,5,6].includes(setup.car)?4:6;signature='';target=0;speed=2;busy=true;freeze=false;
   held=dx=dy=zoom=0;resetGesture();area.classList.remove('clean');
   $('trialModel').textContent=$('edition').textContent;
  },
  read(a){a[88]=held;a[89]=dx;a[90]=dy;a[91]=zoom;held=dx=dy=zoom=0}
 }
}
