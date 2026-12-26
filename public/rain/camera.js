import {exportMix} from './motor.js?v=16';
import {viewport} from './landscape.js?v=16';
import {routes} from './garage.js?v=16';

const $=id=>document.getElementById(id);
const txt=(id,string)=>{if($(id).textContent!==string)$(id).textContent=string};
const viewNames=['驾驶位','跟车','越肩','高位'];
const message='视频包含游戏声音，不录麦克风。';
const stamp=n=>Math.max(n,0).toFixed(1)+' s';
// No stream exists during driving. The encoder only sees the replay
// canvas, so names, browser UI, the microphone and the desktop stay out.
function format(audio=false){
 if(!window.MediaRecorder||!$('track').captureStream)return '';
 try{
  if(audio)return ['video/mp4;codecs=avc3.42E01E,mp4a.40.2','video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus']
   .find(type=>MediaRecorder.isTypeSupported(type))||'';
  return ['video/mp4;codecs=avc3.42E01E','video/webm;codecs=vp9','video/webm;codecs=vp8','video/mp4','video/webm']
   .find(type=>MediaRecorder.isTypeSupported(type))||'';
 }catch{return ''}
}
export function recorder(host){
 const bar=$('scrub'),handle=bar.querySelector('b'),progress=bar.querySelector('i'),impact=bar.querySelector('em');
 const controls=$('transport'),film=$('film'),download=$('filmDownload');
 let session,uri,opened=false,span=0,hit=-1,at=0,rate=1,selected=1,view=1,req=0,target=0,drag,activeAt,prior,entered=false;
 let drawTime=0,waiting=false;
 const speeds=[...document.querySelectorAll('#movieSpeeds button')];
 function seek(t){
  at=target=Math.min(span,Math.max(0,t));req++;waiting=true;paint();
 }
 function camera(){
  if(session)return;
  view=(view+1)%4;paint();
 }
 function setSpeed(n){
  if(session)return;
  if(at>=span-.005&&n>0)seek(0);
  if(n>0)selected=n;
  rate=n;paint();
 }
 const toggle=()=>setSpeed(rate?0:selected);
 function paint(){
  txt('filmPlay',rate>0?'暂停':at>=span-.005?'重播':'播放');
  txt('filmView',viewNames[view]);txt('cursor',stamp(at));txt('duration',stamp(span));
  for(const b of speeds)b.setAttribute('aria-pressed',String(Number(b.dataset.speed)===selected));
  const percent=100*at/(span||1)+'%';
  handle.style.left=progress.style.width=percent;
  bar.setAttribute('aria-valuenow',at.toFixed(2));
 }
 function open(){
  const a=host.data();
  if(opened||!host.canOpen())return;
  span=a[147];hit=a[161];
  if(!(span>.18)){host.notice('开动一小段后即可回放');return}
  prior=host.before();
  opened=true;entered=false;activeAt=performance.now();rate=selected=1;view=Math.min(a[15],2);
  film.hidden=false;film.classList.remove('clean');document.body.classList.add('replaying');
  txt('filmPlace',routes[a[56]]);txt('filmNote',message);
  $('filmHit').hidden=impact.hidden=hit<0;
  impact.style.left=100*Math.max(0,hit)/span+'%';
  bar.setAttribute('aria-valuemax',span.toFixed(2));
  releaseFile();seek(0);$('filmClose').focus({preventScroll:true});
 }
 function releaseFile(){
  if(uri){URL.revokeObjectURL(uri);uri=null}
  download.hidden=true;download.removeAttribute('href');
 }
 function uiSaving(value){
  controls.classList.toggle('saving',value);
  for(const b of controls.querySelectorAll('button'))if(b.id!=='filmSave')b.disabled=value;
  txt('filmSave',value?'取消保存':'保存视频');
 }
 function close(restore=true){
  if(!opened)return;
  opened=false;drag=null;
  if(session)stop(false);
  releaseFile();film.hidden=true;document.body.classList.remove('replaying');
  if(restore)host.after(prior);
 }
 function stop(keep){
  const current=session;
  if(!current)return;
  current.keep=keep;current.finishing=true;
  try{if(current.rec.state!=='inactive')current.rec.stop()}catch{current.keep=false}
  current.audio?.close();
  for(const s of current.stream.getTracks())s.stop();
  if(!keep){
   session=null;uiSaving(false);txt('filmNote','已取消视频保存。');
  }
 }
 function retrySilent(current){
  if(session!==current)return;
  stop(false);
  if(opened&&current.audio&&!document.hidden)save(true);
  else txt('filmNote','视频编码失败，已停止保存。');
 }
 function save(silent=false){
  if(session){stop(false);return}
  let type=format();
  if(!type){txt('filmNote','此浏览器暂不支持视频导出，仍可回看和慢放。');return}
  releaseFile();
  let stream,audio;
  try{
   stream=$('track').captureStream(30);
   if(!stream.getVideoTracks().length)throw Error('missing video track');
   const combined=!silent&&format(true);
   if(combined){
    try{audio=exportMix()}catch{}
    if(audio){stream.addTrack(audio.track);type=combined}
   }
   const rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:6500000,...(audio?{audioBitsPerSecond:128000}:{})});
   const chunks=[];
   const current=session={rec,stream,audio,keep:true,finishing:false};
   rec.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};
   rec.onerror=()=>retrySilent(current);
   rec.onstop=()=>{
    if(session!==current)return;
    if(audio&&current.keep&&!chunks.length){retrySilent(current);return}
    audio?.close();
    for(const t of stream.getTracks())t.stop();
    session=null;uiSaving(false);
    if(!opened||!current.keep||!chunks.length){txt('filmNote','未能保存视频，请重试。');return}
    const mime=rec.mimeType||type;
    const blob=new Blob(chunks,{type:mime});
    uri=URL.createObjectURL(blob);
    download.href=uri;download.download='Rainline-'+new Date().toISOString().replace(/[:.]/g,'-')+(mime.includes('mp4')?'.mp4':'.webm');
    download.hidden=false;
    txt('filmNote',(audio?'已生成有声视频 ':'浏览器不支持录音，已生成无声视频 ')+(blob.size/1e6).toFixed(1)+' MB。若未自动保存，请点右侧下载。');
    try{download.click()}catch{}
   };
   // Seek and render the first pose before arming capture. This avoids
   // stale menu/last frames when the user saves from the end of the film.
   rate=0;seek(0);uiSaving(true);txt('filmNote','正在准备视频…');
  }catch{
   session=null;uiSaving(false);audio?.close();stream?.getTracks().forEach(t=>t.stop());
   if(audio){save(true);return}
   txt('filmNote','浏览器暂时无法录制当前画面。');
  }
 }
 function read(a){
  if(!opened)return;
  a[188]=1;a[189]=target;a[190]=rate;a[191]=view;a[192]=req;
 }
 function frame(a,now){
  if(!opened)return false;
  if(!a[149]){
   if(entered||now-activeAt>2300)close();
   return true;
  }
  entered=true;at=a[148];
  if(session?.rec.state==='recording'&&!session.finishing&&session.audio){
   try{
    if(session.audio.track.readyState!=='live'){retrySilent(session);return true}
    session.audio.frame(a);
   }catch{retrySilent(session);return true}
  }
  if(waiting)waiting=false;
  if(at>=span-.003&&rate>0){
   rate=0;if(session&&!session.finishing)stop(true);
  }
  if(session&&session.rec.state==='inactive'&&!session.finishing&&at<.08){
   const current=session;
   current.finishing=true;
   requestAnimationFrame(()=>{
    if(!opened||session!==current)return;
    try{
     current.rec.start(1000);current.finishing=false;rate=selected;
     txt('filmNote',current.audio?'正在保存有声视频，请保持页面可见。':'浏览器不支持录音，正在保存无声视频。');
    }catch{retrySilent(current)}
   });
  }
  if(now-drawTime>33||rate===0&&at>=span){paint();drawTime=now}
  return true;
 }
 function move(e){
  if(e.pointerId!==drag||session)return;
  const box=bar.getBoundingClientRect();
  const f=viewport.turned?(e.clientY-box.top)/box.height:(e.clientX-box.left)/box.width;
  seek(f*span);
 }
 bar.onpointerdown=e=>{
  if(session)return;
  e.preventDefault();drag=e.pointerId;bar.setPointerCapture(drag);rate=0;move(e);
 };
 bar.onpointermove=move;bar.onlostpointercapture=()=>drag=null;
 $('filmPlay').onclick=toggle;$('filmView').onclick=camera;
 $('filmRestart').onclick=()=>{seek(0);setSpeed(selected)};
 $('filmHit').onclick=()=>{seek(hit-1);setSpeed(.5)};
 $('filmClose').onclick=()=>close();$('filmSave').onclick=()=>save();
 for(const b of speeds)b.onclick=()=>setSpeed(Number(b.dataset.speed));
 document.addEventListener('visibilitychange',()=>{
  if(opened&&document.hidden){
   if(session){stop(false);txt('filmNote','切到后台后已取消保存，回放仍在。')}
   rate=0;paint();
  }
 });
 const key=e=>{
  if(!opened)return false;
  if(e.ctrlKey||e.metaKey||e.altKey)return true;
  if(!['Tab','Backspace','Escape','KeyI','Space','ArrowLeft','ArrowRight','KeyH'].includes(e.code))return true;
  e.preventDefault();if(e.repeat&&!e.code.startsWith('Arrow'))return true;
  if(['Backspace','Escape','KeyI'].includes(e.code))close();
  else if(!session){
   if(e.code==='Space')toggle();
   if(e.code==='Tab')camera();
   if(e.code==='ArrowLeft'||e.code==='ArrowRight'){rate=0;seek(at+(e.code==='ArrowLeft'?-1:1))}
   if(e.code==='KeyH')film.classList.toggle('clean');
  }
  return true;
 };
 return {open,close,read,frame,key,get active(){return opened}};
}
