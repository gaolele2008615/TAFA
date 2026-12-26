// One game, one canvas and one socket. Some phones only allow the native
// orientation lock after entering fullscreen. If the OS keeps a portrait
// viewport, give the whole page a landscape coordinate system instead.
const mobile=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
const root=document.documentElement;
export const viewport={turned:false,width:innerWidth,height:innerHeight};
export const localX=(dx,dy)=>viewport.turned?dy:dx;
export const localY=(dx,dy)=>viewport.turned?-dx:dy;
let originals=[],wide=null;
function landscapeRules(){
 // Read only the three stylesheets delivered by this game. Convert their
 // responsive breakpoints and physical units once. Let the CSS engine
 // continue evaluating every media rule, orientation change and resize.
 const flip={height:'width',width:'height',portrait:'landscape',landscape:'portrait'};
 const transpose=s=>s.replace(/(\d+(?:\.\d+)?)([lds]?v)([wh])\b/g,
  (_,number,kind,axis)=>number+(kind==='v'&&CSS.supports('width','100dvw')?'dv':kind)+(axis==='w'?'h':'w'));
 function ruleText(rule){
  if(rule.type===CSSRule.MEDIA_RULE){
   const condition=rule.conditionText.replace(/\b(height|width|portrait|landscape)\b/g,x=>flip[x]);
   return '@media '+condition+'{'+Array.from(rule.cssRules,ruleText).join('\n')+'}';
  }
  return transpose(rule.cssText);
 }
 originals=Array.from(document.querySelectorAll('link[data-rain-layout]')).map(el=>el.sheet);
 if(!originals.every(sheet=>sheet&&sheet.cssRules.length))return;
 const css=originals.map(sheet=>Array.from(sheet.cssRules,ruleText).join('\n')).join('\n');
 const sheet=document.createElement('style');
 sheet.dataset.landscape='';sheet.textContent=css;
 document.head.append(sheet);wide=sheet.sheet;
}
function fitScreen(){
 const turn=mobile&&innerHeight>innerWidth;
 viewport.width=turn?innerHeight:innerWidth;
 viewport.height=turn?innerWidth:innerHeight;
 if(turn===viewport.turned)return;
 if(turn&&!wide){
  try{landscapeRules()}catch{/* A content blocker can delay a stylesheet. Retry on load. */}
  if(!wide)return;
 }
 for(const sheet of originals)sheet.disabled=turn;
 wide.disabled=!turn;
 viewport.turned=turn;
 root.classList.toggle('rotated',turn);
}
let nativeLock=false;
async function preferNative(){
 if(!mobile||!screen.orientation?.lock||nativeLock)return;
 try{await screen.orientation.lock('landscape');nativeLock=true}catch{/* Render the rotated layout. */}
}
// Desktop resizes also change the logical aspect ratio used by WebGL.
// Install this listener before rain.js registers its canvas resize handler.
fitScreen();
window.addEventListener('resize',fitScreen);
window.addEventListener('pageshow',fitScreen);
window.addEventListener('load',fitScreen);
if(mobile){
 document.addEventListener('fullscreenchange',()=>{
  if(document.fullscreenElement)preferNative();else nativeLock=false;
  fitScreen();
 });
 window.addEventListener('pagehide',()=>{
  if(nativeLock){try{screen.orientation.unlock()}catch{}nativeLock=false}
 });
 preferNative();
}
