(()=>{
const host=document.getElementById('tafa-ai'), root=host.attachShadow({mode:'open'})
const syncOpening=()=>{host.hidden=document.documentElement.classList.contains('intro-pending')}
syncOpening()
new MutationObserver(syncOpening).observe(document.documentElement,{attributes:true,attributeFilter:['class']})
const icon=(path)=>'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+path+'"/></svg>'
const star='<svg width="32" height="32" viewBox="0 0 36 36" aria-hidden="true"><rect x="1" y="1" width="34" height="34" rx="8" fill="#b6342d"/><g fill="none" stroke="#fff8ed" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="M6 13L18 6l12 7H6zm3 4h18M11 18v8m7-8v8m7-8v8M7 29h22"/></g></svg>'
const arrow=icon('M12 20V4M5 11l7-7 7 7')
root.innerHTML=`<link rel="stylesheet" href="./ai-chat.css?v=4">
<button id="open" aria-label="问问天美小印" aria-expanded="false" aria-controls="panel">${star}<span>问问天美小印</span></button>
<section id="panel" role="dialog" aria-label="天美小印 助手" hidden>
<header><span class="seal">${star}</span><div><strong>天美小印</strong><small>DeepSeek · 非官方助手</small></div>
<button id="reset" aria-label="新对话" title="新对话">${icon('M4 7v13h13v-5M9 4H4v3M10 14l1-4 9-9 3 3-9 9z')}</button>
<button id="close" aria-label="收起">${icon('M6 6l12 12M18 6L6 18')}</button></header>
<main>
<div id="welcome">
<div class="art"><div class="kicker">TAFA / 校园漫游</div><h2>你好，我是天美小印</h2><p>我读过这份校园指南，也能陪你聊点别的。</p>
<svg viewBox="0 0 360 90" aria-hidden="true"><circle cx="272" cy="39" r="29" fill="#ffdcac"/>
<g fill="#edf5ff" stroke="#6688b2" stroke-width="1.2" stroke-linejoin="round">
<path d="M0 82h360M23 82V54l63-12 56 13v27M220 82V53l63-13 57 14v28M20 54h122m78 0h123M24 60h116m82 0h118"/>
<path d="M106 82V35h148v47M96 35l84-29 84 29zM111 31l69-19 69 19zM102 40h156M98 82v-5h164v5M103 73h154"/>
<path d="M114 41h10v32h-10zM135 41h10v32h-10zM215 41h10v32h-10zM236 41h10v32h-10zM161 73V53q19-20 38 0v20M180 44v29"/>
<path d="M36 66v9m14-9v9m14-9v9m14-9v9m14-9v9m176-9v9m14-9v9m14-9v9m14-9v9m14-9v9" stroke-width="5"/>
<path d="M47 19q6-2 10 4 2-7 9-7M70 9q4-1 7 3 2-5 6-5" fill="none"/></g></svg></div>
${['北苑的一元早餐怎么吃？','历史建筑保护工程在哪个校区？','宿舍床多大，能自己买被子吗？'].map(s=>'<button class="prompt">'+s+icon('M5 12h14m-6-6 6 6-6 6')+'</button>').join('')}
</div>
<div id="log" role="log" aria-live="polite"></div>
</main>
<footer><div class="modes">
<button id="search" aria-pressed="true">${icon('M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20')}智能搜索</button>
<button id="deep" aria-pressed="true">${icon('M9 18C9 15 5 15 5 9a7 7 0 0 1 14 0c0 6-4 6-4 9zM10 22h4M12 18v-7m-3-2 3 2 3-2')}深度思考</button></div><form><textarea rows="1" maxlength="1600" placeholder="输入你的问题…" aria-label="输入你的问题"></textarea><button id="send" aria-label="发送" disabled>${arrow}</button></form>
<small>AI 生成 · 对话由 DeepSeek 处理，请勿输入隐私</small></footer>
</section>`
const $=s=>root.querySelector(s),panel=$('#panel'),open=$('#open'),input=$('textarea'),send=$('#send'),main=$('main'),log=$('#log')
let history=[],active=null
let expanded=false, motion
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
// Use fractions of the available travel so both sizes fit after a resize.
const positionKey='tafa-yin.position.v1'
let position=null, drag=null, suppressClick=false
try{
 const saved=JSON.parse(localStorage.getItem(positionKey))
 if(saved&&[saved.x,saved.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))position=saved
}catch{}
function bounds(){
 const css=getComputedStyle(host)
 const inset=edge=>Math.max(12,parseFloat(css.getPropertyValue('--safe-'+edge))||0)
 const left=inset('left'),top=inset('top')
 return {left,top,w:Math.max(0,innerWidth-host.offsetWidth-left-inset('right')),
  h:Math.max(0,innerHeight-host.offsetHeight-top-inset('bottom'))}
}
function place(b=bounds()){
 if(host.hidden)return
 if(!position){
  const footer=document.querySelector('#intro-stage .welcome-footer')
  host.style.bottom=''
  if(footer&&document.body.dataset.uiActivePage==='intro-stage'&&panel.hidden){
   const top=footer.getBoundingClientRect().top
   if(top>host.offsetHeight+24&&top<innerHeight)host.style.bottom=Math.ceil(innerHeight-top+12)+'px'
  }
  return
 }
 Object.assign(host.style,{right:'auto',bottom:'auto',left:Math.round(b.left+b.w*position.x)+'px',top:Math.round(b.top+b.h*position.y)+'px'})
 panel.style.transformOrigin=100*position.x+'% '+100*position.y+'%'
}
const clamp=n=>Math.min(1,Math.max(0,n))
function down(e){
 if(!e.isPrimary||e.button!==0||drag||e.target.closest('#close,#reset'))return
 suppressClick=false
 const box=host.getBoundingClientRect()
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:box.left,top:box.top,moved:false}
 e.currentTarget.setPointerCapture(e.pointerId)
}
function move(e){
 if(!drag||drag.id!==e.pointerId)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 if(!drag.moved&&Math.hypot(dx,dy)<6)return
 drag.moved=true
 host.toggleAttribute('data-dragging',true)
 const b=bounds()
 position={x:b.w?clamp((drag.left+dx-b.left)/b.w):(position?.x??1),
           y:b.h?clamp((drag.top+dy-b.top)/b.h):(position?.y??1)}
 place(b)
}
function end(e){
 if(!drag||drag.id!==e.pointerId)return
 suppressClick=drag.moved
 drag=null
 host.removeAttribute('data-dragging')
 if(suppressClick)try{localStorage.setItem(positionKey,JSON.stringify(position))}catch{}
}
for(const handle of [open,$('header')]){
 handle.addEventListener('pointerdown',down)
 handle.addEventListener('pointermove',move)
 for(const type of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(type,end)
}
open.title='点击提问，拖动调整位置'
const sizeObserver=new ResizeObserver(()=>place())
sizeObserver.observe(host)
sizeObserver.observe(document.querySelector('#intro-stage .welcome-footer'))
new MutationObserver(()=>place()).observe(document.body,{attributes:true,attributeFilter:['data-ui-active-page']})
window.addEventListener('resize',()=>place())
function toggle(show,restore=true){
 if(show===expanded)return
 expanded=show
 motion?.cancel()
 open.setAttribute('aria-expanded',String(show))
 const frames=[{opacity:0,transform:'translateY(16px) scale(.94)'},{opacity:1,transform:'translateY(0) scale(1)'}]
 if(show){
  open.hidden=true;panel.hidden=false;panel.inert=false;place()
  if(innerWidth>600)input.focus({preventScroll:true})
  else $('#close').focus({preventScroll:true})
 }else panel.inert=true
 motion=panel.animate(show?frames:frames.reverse(),{duration:reduced.matches?0:show?310:195,easing:show?'cubic-bezier(.18,.83,.25,1)':'cubic-bezier(.45,0,.75,.45)'})
 motion.onfinish=()=>{
  if(expanded)return
  panel.hidden=true;open.hidden=false;place()
  if(restore)open.focus({preventScroll:true})
  if(!reduced.matches)open.animate([{opacity:0,scale:'.92'},{opacity:1,scale:'1'}],{duration:175,easing:'ease-out'})
 }
}
document.addEventListener('pointerdown',e=>{
 if(expanded&&!e.composedPath().includes(host))toggle(false,false)
},true)
document.addEventListener('click',e=>{
 if(expanded&&!e.composedPath().includes(host))toggle(false,false)
},true)
for(const mode of root.querySelectorAll('.modes button'))mode.onclick=()=>mode.setAttribute('aria-pressed',String(mode.getAttribute('aria-pressed')!=='true'))
const enabled=id=>$(id).getAttribute('aria-pressed')==='true'
open.onclick=e=>{
 if(suppressClick&&e.detail){suppressClick=false;return}
 toggle(true)
}
$('#close').onclick=()=>toggle(false)
for(const evt of ['wheel','touchstart','touchmove','touchend'])host.addEventListener(evt,e=>e.stopPropagation(),{passive:true})
root.addEventListener('keydown',e=>{
 if(e.isComposing)return
 if(e.key==='Escape')toggle(false)
 if(e.target===input&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!active)ask(input.value)}
})
function update(){
 input.style.height='auto';input.style.height=Math.min(input.scrollHeight,100)+'px'
 for(const b of root.querySelectorAll('.modes button'))b.disabled=!!active
 send.disabled=!active&&!input.value.trim()
 send.innerHTML=active?icon('M6 6h12v12H6z'):arrow
 send.setAttribute('aria-label',active?'停止生成':'发送')
}
input.oninput=update
$('form').onsubmit=e=>{e.preventDefault();if(active)active.abort();else ask(input.value)}
$('#reset').onclick=()=>{
 active?.abort();active=null;history=[];log.replaceChildren();$('#welcome').hidden=false;input.value='';update();input.focus()
}
for(const b of root.querySelectorAll('.prompt'))b.onclick=()=>ask(b.textContent)
function bubble(role,text){
 const el=document.createElement('div');el.className=role;el.textContent=text;log.append(el);main.scrollTop=main.scrollHeight;return el
}
async function ask(value){
 const q=value.trim()
 if(!q||active)return
 const controller=active=new AbortController()
 $('#welcome').hidden=true;input.value='';update()
 bubble('user',q)
 const search=enabled('#search'),deep=enabled('#deep')
 const reply=bubble('answer',search&&deep?'正在深入思考，按需联网核实…':search?'正在判断是否需要联网…':deep?'正在深入思考…':'正在回答…')
 reply.classList.add('pending')
 const user={role:'user',content:q}
 let messages=[...history.slice(-10),user]
 while(JSON.stringify(messages).length>21000)messages.splice(0,2)
 let answer=''
 try{
  const res=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages,search,deep,page:document.body.dataset.uiActivePage}),signal:controller.signal})
  if(!res.ok)throw new Error((await res.text()).slice(0,90))
  const data=await res.json()
  if(active!==controller)return
  answer=data.answer
  reply.classList.remove('pending')
  reply.textContent=answer
  history=[...messages,{role:'assistant',content:answer}]
  campusGuide.cite(reply,answer,()=>toggle(false,false))
  if(data.limited)reply.append('（达到单次回复上限，可输入“继续”）')
  const info=document.createElement('details')
  const summary=document.createElement('summary')
  summary.textContent=[data.sources.length?'检索 '+data.sources.length+' 个网页'+(data.cited?' · 引用 '+data.cited+' 个':''):data.state==='已关闭'?'联网已关闭':data.state,data.deep?'深度思考':'快速回答'].join('  /  ')
  info.append(summary)
  if(!data.sources.length)summary.style.listStyle='none'
  data.sources.forEach(({title,domain,link},i)=>{
   const item=document.createElement(link?'a':'span')
   if(link){
    const u=new URL(link)
    if(u.protocol==='https:'&&/(^|\.)tjarts\.edu\.cn$/.test(u.hostname)){
     item.href=u.href;item.target='_blank';item.rel='noopener noreferrer'
    }
   }
   item.textContent=(i<(data.cited??data.sources.length)?'['+(i+1)+'] ':'参考 · ')+title+' · '+domain
   info.append(item)
  })
  reply.append(info)
  if(main.scrollHeight-main.scrollTop-main.clientHeight<160)main.scrollTop=main.scrollHeight
 }catch(e){
  reply.classList.remove('pending')
  reply.textContent=controller.signal.aborted?'已停止生成':e.message||'暂时无法连接'
  if(active===controller&&!answer&&!input.value)input.value=q
 }finally{if(active===controller){active=null;update()}}
}
})()
