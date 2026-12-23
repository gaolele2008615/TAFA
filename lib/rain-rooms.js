import {randomInt, randomBytes} from 'node:crypto';
import {WebSocketServer} from 'ws';

const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const channels=new Set(['https://ilovetafa.cn','https://www.ilovetafa.cn']);
const MAX_SEATS=4, MAX_ROOMS=96, GRACE=40000, RACE_TTL=15*60*1000, MAX_QUEUE=32768;
const grid=i=>[i<2?0:-5.7,i%2?1.31:-1.31,0,0,0,0,0,0,0,0,0,0];
const finite=(v,min,max)=>Number.isFinite(v)&&min<=v&&v<=max;
const normName=n=>Array.from(String(typeof n==='string'?n:'').normalize('NFC').replace(/[^\p{L}\p{N}_ -]/gu,'').trim()).slice(0,12).join('');
function unique(rooms){
 let id;
 do{id=Array.from({length:6},()=>alphabet[randomInt(32)]).join('')}while(rooms.has(id));
 return id;
}
function send(ws,m){
 if(ws?.readyState===1&&ws.bufferedAmount<MAX_QUEUE)ws.send(JSON.stringify(m));
}
function issue(ws,code){send(ws,{t:'error',code});}
function valid(d) {
 const limits=[[-36,3045],[-24,24],[-3.16,3.16],[-9,35],[0,1],[-.8,.8],[-80,80],[-90,90],[-2,3],[0,1],[0,1500],[0,1]];
 return Array.isArray(d)&&d.length===12&&limits.every(([lo,hi],i)=>finite(d[i],lo,hi))&&d.slice(9).every(Number.isInteger);
}
function originOK(req){
 try{
  const origin=new URL(req.headers.origin);
  if(channels.has(origin.origin))return true;
  if(process.env.VERCEL){
   return origin.protocol==='https:'&&[process.env.VERCEL_URL,process.env.VERCEL_BRANCH_URL].includes(origin.host);
  }
  return origin.host===req.headers.host&&['http:','https:'].includes(origin.protocol);
 }catch{return false}
}
export function attach(server,clock=Date.now){
 const rooms=new Map();
 const wss=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:1024,clientTracking:true});
 server.on('upgrade',(req,socket,head)=>{
  if(req.url?.split('?')[0]!=='/api/rain'||!originOK(req)||wss.clients.size>=400){
   socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
  }
  wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
 });
 const broadcast=(r,m)=>{for(const p of r.players.values())send(p.ws,m)};
 function snapshot(r){
  return {t:'room',code:r.code,host:r.host,rain:r.rain,round:r.round,phase:r.phase,at:r.at,now:clock(),
   players:[...r.players.values()].map(p=>({id:p.id,name:p.name,online:!!p.ws,ready:p.ready,finish:p.finish,d:p.d}))};
 }
 function update(r){broadcast(r,snapshot(r))}
 function changeHost(r){
  if(!r.players.get(r.host)?.ws)r.host=[...r.players.values()].find(p=>p.ws)?.id??r.host;
 }
 function checkFinish(r){
  if(r.phase==='run'&&![...r.players.values()].some(p=>!p.finish))r.phase='result';
 }
 function remove(r,p){
  if(!r.players.delete(p.id))return;
  if(!r.players.size){rooms.delete(r.code);return}
  changeHost(r);checkFinish(r);update(r);
 }
 function reset(r) {
  r.phase='wait';r.at=0;r.round++;
  for(const p of r.players.values()){
   p.d=grid(p.id);p.finish=0;p.ready=!!p.ws&&p.loaded;p.stamp=0;
  }
  update(r);
 }
 function drive(r,p,m,now){
  if(r.phase!=='run'||now<r.at||m.round!==r.round||p.finish||!valid(m.d))return;
  const d=m.d;
  // Soft plausibility bounds allow packet loss, physical spin-outs and recovery.
  const elapsed=(now-r.at)/1000;
  if(d[0]>elapsed*53+9||d[0]>(p.d[0]+55*(now-(p.stamp||r.at))/1000+12)||d[10]<p.d[10])return;
  if(d[11]&&(d[0]<2999||p.d[0]<2960||elapsed<70||Math.abs(d[1])>4))return;
  p.d=d;p.stamp=now;r.used=now;
  if(d[11]){
   p.finish=now-r.at+2000*d[10];checkFinish(r);update(r);return;
  }
  for(const other of r.players.values())if(other!==p)send(other.ws,{t:'car',id:p.id,round:r.round,now,d});
 }
 function connect(ws,m){
  if(m.version!==1){issue(ws,'version');return}
  const now=clock();let r,p;
  if(m.t==='create'){
   if(rooms.size>=MAX_ROOMS){issue(ws,'busy');return}
   let code=unique(rooms);
   r={code,players:new Map(),host:0,rain:[0,1,2].includes(m.rain)?m.rain:1,round:1,phase:'wait',used:now,at:0};
   rooms.set(code,r);
  }else{
   r=rooms.get(m.code);
   if(!r){issue(ws,'missing');return}
  }
  if(m.token){
   p=[...r.players.values()].find(x=>x.key===m.token);
   if(!p){issue(ws,'expired');return}
   if(p.ws){let old=p.ws;old.ctx=null;old.close(4008,'replaced')}
  }else{
   if(r.phase!=='wait'){issue(ws,'racing');return}
   if(r.players.size>=MAX_SEATS){issue(ws,'full');return}
   let id=0;while(r.players.has(id))id++;
   p={id,key:randomBytes(24).toString('hex'),name:normName(m.name)||'车手 '+(id+1),d:grid(id),ready:false,loaded:false,stamp:0,finish:0};
   r.players.set(id,p);
  }
  p.ws=ws;p.lost=0;r.used=now;
  p.loaded=!!m.loaded;p.ready=p.loaded;
  ws.ctx={r,p};changeHost(r);
  send(ws,{t:'welcome',code:r.code,id:p.id,token:p.key,now});update(r);
 }
 wss.on('connection',ws=>{
  ws.alive=true;ws.last=clock();ws.budget=40;ws.born=ws.last;ws.pulse=ws.last;
  ws.on('pong',()=>{ws.alive=true});ws.on('error',()=>ws.terminate());
  ws.on('close',()=>{
   if(!ws.ctx)return;
   const {r,p}=ws.ctx;
   if(p.ws!==ws)return;
   p.ws=null;p.lost=clock();p.loaded=false;p.ready=false;
   update(r);
  });
  ws.on('message',(bytes,binary)=>{
   const now=clock();
   ws.budget=Math.min(40,ws.budget+(now-ws.last)*.026)-1;ws.last=now;
   if(ws.budget<0||binary){ws.close(1008,'traffic');return}
   let m;try{m=JSON.parse(bytes.toString())}catch{ws.close(1007,'json');return}
   if(!m||typeof m.t!=='string')return;
   if(m.t==='ping'){send(ws,{t:'pong',echo:Number(m.echo)||0,now});return}
   if(!ws.ctx){
    if(m.t==='create'||m.t==='join')connect(ws,m);
    return;
   }
   let {r,p}=ws.ctx;
   if(m.t==='leave'){ws.ctx=null;remove(r,p);ws.close(1000);return}
   if(m.t==='car'){drive(r,p,m,now);return}
   if(m.t==='ready'){p.ready=p.loaded=true;r.used=now;update(r);return}
   if(m.t==='retire'&&r.phase==='run'&&!p.finish&&now>=r.at){p.finish=-1;checkFinish(r);update(r);return}
   if(r.host!==p.id){issue(ws,'owner');return}
   if(m.t==='rain'&&[0,1,2].includes(m.rain)){r.rain=m.rain;update(r);return}
   if(m.t==='reset'&&r.phase!=='wait'){r.used=now;reset(r);return}
   if(m.t==='start'&&r.phase==='wait'){
    if(r.players.size<2||[...r.players.values()].some(x=>!x.ws||!x.ready)){issue(ws,'wait');return}
    r.phase='run';r.at=now+3800;r.used=now;update(r);
   }
  });
 });
 const sweep=setInterval(()=>{
  const now=clock();
  for(const ws of wss.clients){
   if(!ws.ctx&&now-ws.born>15000){ws.close(1000);continue}
   if(now-ws.pulse>=12000){
    if(!ws.alive){ws.terminate();continue}
    ws.alive=false;ws.pulse=now;ws.ping();
   }
  }
  for(const r of rooms.values()){
   if(now-r.used>RACE_TTL){
    for(const p of r.players.values())if(p.ws){p.ws.ctx=null;p.ws.close(4009,'idle')}
    rooms.delete(r.code);continue;
   }
   for(const p of r.players.values())if(!p.ws&&now-p.lost>GRACE)remove(r,p);
   const host=r.players.get(r.host);
   if(host&&!host.ws&&now-host.lost>7500){changeHost(r);if(host.id!==r.host)update(r)}
   if(r.phase==='run'&&now-r.at>RACE_TTL){
    for(const p of r.players.values())if(!p.finish)p.finish=-1;
    checkFinish(r);update(r);
   }
  }
 },1000);sweep.unref();
 wss.on('close',()=>clearInterval(sweep));
 return wss;
}
