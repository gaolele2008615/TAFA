// Keep the garage preference separate from the server's assigned seat name.
// A roster update must never eat an in-progress edit or an IME composition.
const byId=id=>document.getElementById(id);
const home=byId('name'),room=byId('roomName'),save=byId('saveName'),dice=byId('roomRandomName');
const places=['北岸','远山','星港','极光','银湾','落日','云海','松林','深蓝','雾岭','海风','雪原','暮色','长夜'];
const callsigns=['白隼','赤狐','飞鱼','猎鹰','海燕','游侠','信使','旅人','巡航','闪电','飞驰','流星'];
let current='',pending='',dirty=false,composing=false,canEdit=false,started=false,send;
function randomName(previous){
 const total=places.length*callsigns.length;
 const i=Math.floor(Math.random()*total);
 const pick=n=>places[Math.floor(n/callsigns.length)]+callsigns[n%callsigns.length];
 return pick(i)===previous?pick((i+1)%total):pick(i);
}
// Normalize at commit, not during IME composition. The service owns name
// collisions; unlike a local guess its suffix accounts for all six seats.
const splitter=globalThis.Intl?.Segmenter?new Intl.Segmenter('und',{granularity:'grapheme'}):null;
function clean(text){
 const name=text.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu,'')
  .replace(/\s+/gu,' ').replace(/[^\p{L}\p{M}\p{N}_ -]/gu,'').replace(/ +/g,' ').trim();
 const parts=[];
 for(const item of splitter?splitter.segment(name):name){
  const token=splitter?item.segment:item;
  if(token.length<=8&&!/^\p{M}/u.test(token))parts.push(token);
  if(parts.length===12)break;
 }
 const result=parts.join('').trimEnd();
 return /[\p{L}\p{N}]/u.test(result)?result:'';
}
function limit(input){
 if(input.value.length<=12)return;
 // On long pastes, discard unsupported characters before applying the limit.
 let count=0;
 for(const item of splitter?splitter.segment(input.value):input.value){
  if(++count>12){input.value=clean(input.value);break}
 }
}
function remember(name){
 try{localStorage.setItem('rain.name',name)}catch{}
}
function reflect(){
 const value=clean(room.value);
 const invalid=canEdit&&!value&&room.value.length>0;
 room.setAttribute('aria-invalid',String(invalid));
 save.disabled=!canEdit||!value||value===pending;
 save.dataset.edit=value===current;
 save.textContent=pending&&pending===value?'同步中':'改名';
 save.title=invalid?'昵称中需要文字或数字':value===current?'编辑车手昵称':'保存新昵称';
}
export function initIdentity(onRename){
 send=onRename;
 if(started)return;
 started=true;
 routeShortcuts();
 try{home.value=clean(localStorage.getItem('rain.name')||home.value)}catch{}
 for(const input of [home,room]){
  function changed(){
   limit(input);
   if(input===home)remember(clean(home.value));
   else{dirty=true;reflect()}
  }
  input.addEventListener('input',e=>{if(!e.isComposing)changed()});
  input.addEventListener('compositionend',changed);
 }
 home.addEventListener('blur',()=>{home.value=clean(home.value);remember(home.value)});
 home.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();home.blur()}
 });
 byId('randomName').onclick=()=>{home.value=randomName(home.value);remember(home.value)};
 room.addEventListener('compositionstart',()=>{dirty=composing=true});
 room.addEventListener('compositionend',()=>{composing=false});
 room.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229)return;
  if(e.key==='Escape'){e.preventDefault();room.value=pending||current;dirty=false;reflect();room.blur()}
 });
 dice.onclick=()=>{room.value=randomName(room.value);dirty=true;reflect()};
 byId('rename').onsubmit=e=>{
  e.preventDefault();
  const value=clean(room.value);
  if(!canEdit||composing||!value||value===pending)return;
  if(value===current){room.focus();room.select();return}
  if(send(value)===false)return;
  pending=home.value=room.value=value;dirty=false;remember(value);
  room.blur();reflect();
  // Older rooms can ignore this message. Keep the new preference for
  // the next room, allow a retry, and never leave the control spinning.
  setTimeout(()=>{
   if(pending!==value)return;
   pending='';if(!dirty)room.value=current;reflect();
  },4500);
 };
 syncIdentity('',false);
}
export function syncIdentity(displayName,canRename,seats=6){
 const value=clean(displayName||'');
 canEdit=!!canRename;
 // An accepted duplicate can map back to exactly the driver's old name.
 // Never wait for a string match before showing an authoritative snapshot.
 if(value&&(value!==current||pending)&&home.value&&home.value!==value){
  home.value=value;remember(value);
 }
 if(!canEdit||!value)dirty=composing=false;
 current=value;pending='';
 if(!dirty&&room.value!==(value||home.value))room.value=value||home.value;
 room.disabled=dice.disabled=!canEdit;
 reflect();
 const count=byId('members').childElementCount,capacity=byId('occupancy');
 const people=(canEdit||value?count:0)+' / '+(seats===4?4:6)+' 人';
 if(capacity.textContent!==people)capacity.textContent=people;
}

// Very short landscape phones have room for the actions, but the route
// shelf is below the fold. Use logical offsets so a quarter turn is safe.
function routeShortcuts(){
 const lobby=byId('lobby'),home=byId('home'),places=byId('places');
 function link(id,text,controls){
  const b=document.createElement('button');
  b.id=id;b.type='button';b.className='routeJump';b.textContent=text;b.hidden=true;
  b.setAttribute('aria-controls',controls);
  return b;
 }
 const pick=link('pickRoute','选赛道 ↓','routes'),back=link('backToCar','↑ 回车库','home');
 lobby.querySelector('header').append(pick);
 lobby.querySelector('.routeLabel').prepend(back);
 function resize(){
  const card=places.firstElementChild;
  let bottom=card?.offsetHeight||0;
  for(let node=card;node&&node!==lobby;node=node.offsetParent)bottom+=node.offsetTop;
  const folded=!home.hidden&&lobby.clientHeight>0&&lobby.clientHeight<=520&&lobby.clientWidth<=900&&
   bottom>lobby.clientHeight+1&&lobby.scrollHeight>lobby.clientHeight+1;
  pick.hidden=back.hidden=!folded;
 }
 function top(){lobby.scrollTop=0}
 pick.onclick=()=>{lobby.scrollTop=lobby.scrollHeight};
 back.onclick=top;
 places.addEventListener('click',e=>{
  // Arrow/browse buttons also dispatch a programmatic click to update the
  // preview. Only a direct card selection should close the shelf.
  if(!pick.hidden&&e.isTrusted&&e.target.closest('button'))top();
 });
 const observer=new ResizeObserver(resize);
 for(const node of [lobby,home,places])observer.observe(node);
 resize();
}
