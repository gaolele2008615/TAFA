const mapCount=10,carCount=6,seatCount=6;
const message={legacy:'房间内有旧版车手，请让对方刷新游戏，或改用其他车辆',version:'请刷新页面更新游戏版本',missing:'没有找到房间，请检查房间码',racing:'此房间正在比赛，请等房主返回准备区',full:'房间已有 6 人',expired:'座位已释放，请重新加入',busy:'当前房间已满，请稍后重试',owner:'只有房主可以操作',wait:'至少两位车手载入完毕后才能开始',
 legacySeats:'旧版车手在房时最多 4 人，请让对方刷新页面更新游戏',
 name:'请输入含汉字、字母或数字的车手名，留空可自动分配',slowName:'改名太快，请稍后重试',namePhase:'回到准备区后才能修改车手名'};
const time=()=>performance.now(),epoch=()=>performance.timeOrigin+time();
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export class Room{
 constructor(event){
  this.event=event;this.id=-1;this.state=null;this.tracks=new Map();this.contacts=[];
  this.offset=0;this.best=Infinity;this.rtt=140;this.jitter=0;this.tries=this.ack=this.seen=0;
  this.wake=()=>{if(!document.hidden&&!this.closing){
   if(this.current){
    // An inactive tab may have parked the callback queue. Allow a fresh
    // foreground echo without delaying recovery of a silent downlink.
    this.unanswered=null;this.pulse();
   }else if(!this.next){clearTimeout(this.retry);this.dial(false)}
  }};
  window.addEventListener('online',this.wake);document.addEventListener('visibilitychange',this.wake);
 }
 now(){return epoch()+this.offset}
 send(m){
  if(m.t==='name'&&this.canRename===false){this.event('info',message.version);return false}
  if(this.current&&this.ws?.readyState===1&&this.ws.bufferedAmount<(m.t==='car'?4096:16384)){
   this.ws.send(JSON.stringify(m));return true;
  }
  return false;
 }
 open(params){this.params=params;this.closing=false;this.dial(false)}
 // Negotiate a replacement before the 300 s host cutoff. Keep the active
 // socket and all interpolation buffers until the new seat is acknowledged.
 dial(swap){
  if(this.closing||this.next||swap&&!this.current)return;
  let w;
  try{w=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/rain')}
  catch{this.retryLater(swap);return}
  this.next=w;
  const expired=()=>{if(this.next===w){this.next=null;w.close();this.retryLater(this.current)}};
  let watchdog=setTimeout(expired,10000);
  let sentAt=time(),sentReady=false,offer=null;
  w.onopen=()=>{
   if(w!==this.next||this.closing){w.close();return}
   sentAt=time();
   const hello=this.token?{t:'join',code:this.code,token:this.token,loaded:this.params.loaded,swap,handoff:1,ack:this.ack,round:this.state?.round}:this.params;
   sentReady=!!hello.loaded;
   const target=swap&&time()<this.gatherUntil?this.destination:undefined;
   w.send(JSON.stringify({...hello,version:3,maps:mapCount,cars:carCount,seats:seatCount,group:1,target}));
  };
  w.onmessage=e=>{
   if(this.closing||w!==this.ws&&w!==this.next)return;
   const arrived=time();let m;
   try{m=JSON.parse(e.data)}catch{return}
   if(w===this.next){
    if(m.t==='error'){
     if(this.current||m.code==='missing'&&(this.token||this.tries<4)||m.code==='busy'&&this.tries<2){w.close();return}
     this.fail(message[m.code]||'进入失败');return;
    }
    if(m.t==='candidate'){
     if(!swap||!this.current||w.to){w.close();return}
     // A running race may straddle a deployment. Never transfer a new
     // course or car to an older worker that cannot simulate it.
     const seats=m.seats??4;
     if(this.state&&(this.state.seats>seats||this.state.course>=(m.maps??9)||
        this.state.players.some(p=>p.id>=seats||p.car>=(m.cars??5)))){w.close();return}
     w.to=m.to;
     clearTimeout(watchdog);watchdog=setTimeout(expired,16000);
     if(!this.send({t:'candidate',to:m.to,ref:m.ref,seats}))w.close();
     return;
    }
    if(m.t==='prepared'&&m.id===w.checkpoint){
     w.prepared=m.id;
     if(!this.send({t:'approved',id:m.id}))w.close();
     return;
    }
    if(m.t==='moved'&&w.prepared&&m.id===w.prepared){
     m={...m,t:'welcome',token:this.token,code:this.code,id:this.id};
    }
    if(m.t==='welcome'&&m.pending===1){
     if(!swap||offer||this.id!==m.id||this.code!==m.code||this.token!==m.token){w.close();return}
     // Receiving an offer proves the new downlink works. Keep the old
     // link serving the driver until the server accepts this confirmation.
     offer=m;sentReady=!!this.params.loaded;
     w.send(JSON.stringify({t:'activate',round:this.state?.round,ack:this.ack,loaded:sentReady}));
     return;
    }
    if(m.t==='active'&&offer){m={...offer,now:m.now};offer=null}
    if(m.t!=='welcome')return;
    m.seats??=this.state?.seats??4;
    // Old workers defaulted unknown selections to index 0. Release a
    // newly allocated seat instead of silently starting the wrong race.
    if(!this.token&&((this.params.t==='create'&&m.course!==(this.params.course??0))||m.car!==(this.params.car??0))){
     w.send(JSON.stringify({t:'leave'}));this.fail(message.version);return;
    }
    clearTimeout(watchdog);clearTimeout(this.retry);clearTimeout(this.renew);clearTimeout(this.notice);
    const old=this.ws,first=!this.token,paused=this.notified;
    this.destination=null;this.gatherUntil=0;
    this.current=true;this.ws=w;this.next=null;this.last=arrived;this.downSince=0;this.notified=false;
    if(old&&old!==w)old.close();
    this.id=m.id;this.token=m.token;this.code=m.code;this.tries=0;
    if(first)this.offset=m.now-performance.timeOrigin-(arrived+sentAt)*.5;
    this.best=Infinity;
    if(first)this.event('welcome',m);
    else if(paused)this.event('info','已回到原车位');
    // Loading may finish on the old socket while the replacement is in flight.
    if(!sentReady&&this.params.loaded)this.send({t:'ready'});
    this.probed=-Infinity;this.swapAfter=0;this.unanswered=null;
    clearInterval(this.heartbeat);this.heartbeat=setInterval(()=>this.pulse(false),650);
    this.renew=setTimeout(()=>this.dial(true),clamp(m.renew||249000,120000,268000));
    this.pulse();return;
   }
   this.last=arrived;
   // A different worker has no active copy of this room. All online
   // players keep driving here until their target sockets are ready.
   if(m.t==='gather'){
    this.destination=m.to;this.gatherUntil=arrived+11900;
    clearTimeout(this.retry);
    if(this.next?.to&&this.next.to!==m.to)this.next.close();
    if(!this.next)this.dial(true);
    return;
   }
   if(m.t==='cancelMove'){
    if(this.destination===m.to){this.destination=null;this.gatherUntil=0}
    if(this.next?.to===m.to)this.next.close();
    return;
   }
   if(m.t==='checkpoint'){
    if(this.next?.readyState===1&&this.next.to===m.to){
     this.next.checkpoint=m.id;
     this.next.send(JSON.stringify({t:'claim',id:m.id}));
    }
    return;
   }
   if(m.t==='commitMove'){
    if(this.next?.readyState===1&&this.next.prepared===m.id){
     this.next.send(JSON.stringify({t:'go',id:m.id,grant:m.grant}));
    }
    return;
   }
   if(m.t==='error'){
    // Release a rejected lobby edit immediately, using the last confirmed name.
    if((m.code==='name'||m.code==='slowName')&&this.state?.phase==='wait')this.event('room',this.state);
    this.event('info',message[m.code]||'请稍后重试');return;
   }
   if(m.t==='pong'){
    const dt=arrived-m.echo;if(dt<0||dt>5000)return;
    if(this.unanswered!=null&&m.echo>=this.unanswered)this.unanswered=null;
    const first=!isFinite(this.best);
    this.jitter=first?0:.8*this.jitter+.2*Math.abs(dt-this.rtt);
    this.rtt=first?dt:.78*this.rtt+.22*dt;
    this.best=Math.min(dt,this.best+1.2);
    if(dt<=this.best+16){
     const next=m.now-performance.timeOrigin-arrived+dt*.5;
     this.offset=first||Math.abs(next-this.offset)>360?next:this.offset+.24*(next-this.offset);
    }
    return;
   }
   if(m.t==='room'){
    this.canRename=m.seats!=null;
    m.seats??=4;
    if(![4,seatCount].includes(m.seats)||m.players.some(p=>!Number.isInteger(p.id)||p.id<0||p.id>=m.seats)){
     this.fail(message.version);return;
    }
    if(this.state?.round!==m.round){
     this.tracks.clear();this.contacts.length=0;this.ack=this.seen=0;
    }
    for(const id of this.tracks.keys())if(!m.players.some(p=>p.id===id))this.tracks.delete(id);
    this.state=m;
    for(const p of m.players)if(p.id!==this.id){
     if(!p.online||p.finish)this.tracks.delete(p.id);
     else this.push(p.id,p.d,p.at||m.now,p.flow);
    }
    this.event('room',m);return;
   }
   if(m.round!==this.state?.round)return;
   if(m.t==='impact'){
    if(m.seq<=this.seen)return;
    this.seen=m.seq;
    if(this.contacts.length>=12)this.ack=this.contacts.shift().seq;
    this.contacts.push(m);return;
   }
   if(m.t==='car'){
    const p=this.state?.players.find(v=>v.id===m.id);
    if(p){
     p.d=m.d;p.lights=m.lights;p.car=m.car;p.wear=m.wear;p.bends=m.bends;p.at=m.at;p.flow=m.flow;
     this.push(m.id,m.d,m.at||m.now,m.flow);
    }
   }
  };
  w.onclose=e=>{
   clearTimeout(watchdog);
   if(this.closing)return;
   if(w===this.next){
    if(w.checkpoint&&this.current&&this.destination===w.to)this.send({t:'decline',id:w.checkpoint});
    this.next=null;this.retryLater(this.current);return
   }
   if(w!==this.ws)return;
   this.ws=null;this.current=false;this.downSince=time();
   // Failed background attempts must never penalise the first recovery
   // when the live socket really goes away.
   this.tries=0;this.destination=null;this.gatherUntil=0;clearTimeout(this.retry);
   if(this.next?.to&&!this.next.prepared)this.next.close();
   clearTimeout(this.renew);clearInterval(this.heartbeat);
   if(e.code===4008||e.code===4009){
    this.fail(e.code===4009?'房间长时间无人驾驶，已结束':'此座位已在其他窗口连接');return;
   }
   clearTimeout(this.notice);
   this.notice=setTimeout(()=>{if(!this.current&&!this.closing){this.notified=true;this.event('info','连接中断，正在恢复原车位…')}},1250);
   if(!this.next)this.retryLater(false);
  };
  w.onerror=()=>{if(w.readyState<2)w.close()};
 }
 pulse(force=true){
  if(!this.current)return;
  const now=time(),age=now-this.last;
  const driving=this.state?.phase==='run'&&!document.hidden;
  // An open TCP socket may silently stop delivering frames. Probe it early
  // during a race. Keep the normal ping budget when cars are moving.
  const silent=driving?clamp(2150+3*this.rtt+4*this.jitter,2750,7400):9000;
  // In a one-way failure remote positions still arrive, yet our
  // controls and impacts never reach the room. A successful write
  // does not prove delivery. Keep the oldest unanswered probe until
  // an echo on this very socket confirms the return path.
  const noReturn=driving&&this.unanswered!=null&&
    now-this.unanswered>clamp(3040+4*this.rtt+5*this.jitter,3250,11000);
  if((age>silent||noReturn)&&!this.next&&now>=this.swapAfter)this.dial(true);
  if(age>23500&&this.ws){this.ws.close();return}
  if(force||now-this.probed>=(driving?(age>=1050||this.unanswered!=null?1150:1850):3100)){
   if(this.unanswered==null)this.unanswered=now;
   if(this.send({t:'ping',echo:now}))this.probed=now;
  }
 }
 retryLater(swap){
  if(this.closing||this.next)return;
  if(!swap&&!this.downSince)this.downSince=time();
  if(!swap&&time()-this.downSince>(this.token?83000:22000)){
   this.fail(this.token?'网络中断过久，车位已释放':'未能连上房间，请检查网络后重试');return;
  }
  const n=this.tries=Math.min(this.tries+1,10);
  const finding=swap&&this.destination&&time()<this.gatherUntil;
  const ms=finding?Math.min(1180,360*n):swap?Math.min(6500,1100*n):Math.min(3900,150*1.72**(n-1));
  const delay=ms*(.8+.4*Math.random());
  if(swap)this.swapAfter=time()+delay;
  clearTimeout(this.retry);this.retry=setTimeout(()=>this.dial(!!this.current),delay);
 }
 fail(reason){this.close();this.event('lost',reason)}
 push(id,d,at,flow){
  let q=this.tracks.get(id)||[];
  const prev=q.at(-1);
  if(prev&&at<=prev.at)return;
  if(prev&&(at-prev.at>535||Math.abs(d[0]-prev.d[0])>36))q=[];
  const v=flow||[d[3]*Math.cos(d[2]),d[3]*Math.sin(d[2]),0];
  q.push({d,at,v});
  if(q.length>10)q.shift();this.tracks.set(id,q);
 }
 sample(out){
  if(!this.state)return;
  // A cached player can still expose the old 128-float bridge. Do not
  // let a fifth car overwrite the first four damage records or disappear.
  if(out.length<176&&this.state.players.some(p=>p.id>=4)){
   if(!this.closing)this.fail(message.version);return;
  }
  const now=this.now();
  while(this.contacts.length){
   const impact=this.contacts.shift();this.ack=impact.seq;
   const age=now-impact.now;
   if(age>1250)continue;
   out[80]=1;out.set(impact.f,81);out[92]=clamp(age*.001,0,.24);out[93]=impact.other;break;
  }
  if(!this.current&&this.downSince&&time()-this.downSince>1550)out[3]=0;
  for(const p of this.state.players){
   const extra=p.id>=4?128+24*(p.id-4):0;
   if(p.wear?.length===4)out.set(p.wear,extra?extra+12:64+4*p.id);
   if(p.bends?.length===4)out.set(p.bends,extra?extra+16:96+4*p.id);
   if(p.id===this.id||!p.online||p.finish)continue;
   const q=this.tracks.get(p.id);if(!q?.length)continue;
   const last=q.at(-1),age=now-last.at;
   if(age>690&&this.state.phase==='run'&&now-this.state.at>950)continue;
   const dist=Math.abs(last.d[0]-(this.station||0));
   // Nearby rivals are projected to contact time. Far cars run behind
   // a small adaptive buffer to avoid magnifying Wi-Fi timing noise.
   const close=clamp((22-dist)/15,0,1);
   const target=now-(1-close)*clamp(58+this.rtt*.84+this.jitter*1.35,65,245)-close*8;
   let k=q.length-1;while(k>0&&q[k].at>target)k--;
   const a=q[k],b=q[k+1]||a;
   const t=clamp((target-a.at)/Math.max(1,b.at-a.at),0,1);
   const i=extra||16+12*p.id;out[i]=1;out[i+11]=p.car+carCount*p.lights;
   for(let j=0;j<10;j++){
    const delta=b.d[j]-a.d[j];out[i+1+j]=a.d[j]+(j===2?wrap(delta):delta)*t;
   }
   const dt=clamp((target-b.at)*.001,0,.085+.127*close);
   out[i+1]+=dt*b.v[0];out[i+2]+=dt*b.v[1];out[i+3]=wrap(out[i+3]+dt*b.v[2]);
   if(!extra){out[112+3*p.id]=b.v[0];out[113+3*p.id]=b.v[1];out[114+3*p.id]=age}
  }
 }
 drive(round,frame,lights){
  this.station=frame[0];
  const quant=n=>Math.round(n*1000)/1000;
  this.send({t:'car',round,at:Math.round(this.now()),ack:this.ack,d:Array.from(frame.subarray(0,12),quant),
   flow:Array.from(frame.subarray(96,99),quant),lights,wear:Array.from(frame.subarray(64,68)),bends:Array.from(frame.subarray(100,104))});
 }
 ready(){this.params.loaded=true;this.send({t:'ready'})}
 close(){
  this.closing=true;clearTimeout(this.retry);clearTimeout(this.renew);clearTimeout(this.notice);clearInterval(this.heartbeat);
  window.removeEventListener('online',this.wake);document.removeEventListener('visibilitychange',this.wake);
  this.send({t:'leave'});this.ws?.close();this.next?.close();this.ws=this.next=null;this.current=false;
 }
}
