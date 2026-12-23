const message={version:'请刷新页面更新游戏版本',missing:'没有找到房间，请检查房间码或让房主重新建房',racing:'此房间正在比赛，请等房主返回准备区',full:'房间已有 4 人',expired:'座位已释放，请重新加入',busy:'当前房间已满，请稍后重试',owner:'只有房主可以操作',wait:'至少两位车手载入完毕后才能开始'};
export class Room {
 constructor(event){this.event=event;this.id=-1;this.state=null;this.tracks=new Map();this.offset=0;this.best=Infinity;this.tries=0}
 now(){return performance.timeOrigin+performance.now()+this.offset}
 send(m){if(this.ws?.readyState===1&&this.ws.bufferedAmount<8192){this.ws.send(JSON.stringify(m));return true}return false}
 open(params){
  this.params=params;this.closing=false;this.ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/rain');
  const w=this.ws;
  const watchdog=setTimeout(()=>{if(this.ws===w&&!this.current)w.close()},12000);
  w.onopen=()=>{
   if(w!==this.ws)return;
   this.last=performance.now();
   this.send(this.token?{t:'join',name:params.name,code:this.code,token:this.token,version:1,loaded:params.loaded}:{...params,version:1});
   const ping=()=>{if(performance.now()-this.last>14000)w.close();else this.send({t:'ping',echo:performance.now()})};
   ping();this.heartbeat=setInterval(ping,3800);
  };
  w.onmessage=e=>{
   if(w!==this.ws)return;
   this.last=performance.now();
   let m;try{m=JSON.parse(e.data)}catch{return}
   if(m.t==='error'){
    if(m.code==='missing'&&this.tries<4){w.close();return}
    if(!this.current){this.close();this.event('lost',message[m.code]||'进入失败');return}
    this.event('info',message[m.code]);return;
   }
   if(m.t==='pong'){
    const rtt=this.last-m.echo;
    if(rtt<this.best){
     this.best=rtt;this.offset=m.now-performance.timeOrigin-this.last+rtt/2;
    }return;
   }
   if(m.t==='welcome'){
    this.id=m.id;this.token=m.token;this.code=m.code;this.current=true;this.tries=0;clearTimeout(watchdog);
    if(!isFinite(this.best))this.offset=m.now-performance.timeOrigin-this.last;
    this.event('welcome',m);return;
   }
   if(m.t==='room'){
    if(this.state?.round!==m.round)this.tracks.clear();
    this.state=m;
    for(const p of m.players)if(p.id!==this.id)this.push(p.id,p.d,m.now);
    this.event('room',m);return;
   }
   if(m.t==='car'&&this.state?.round===m.round){
    let p=this.state.players.find(v=>v.id===m.id);
    if(p){p.d=m.d;this.push(m.id,m.d,m.now)}
   }
  };
  w.onclose=e=>{
   clearTimeout(watchdog);if(w!==this.ws)return;
   clearInterval(this.heartbeat);this.current=false;
   if(this.closing)return;
   if(e.code===4008||e.code===4009||this.tries>=6){
    this.close();this.event('lost',e.code===4009?'房间长时间无人驾驶，已结束':e.code===4008?'此座位已在其他窗口连接':'未能连上房间，请检查网络或重新创建');return;
   }
   this.event('info','正在重新连接…');this.tries++;
   this.retry=setTimeout(()=>this.open(this.params),Math.min(2800,350*this.tries)+Math.random()*250);
  };
 }
 push(id,d,at){
  let q=this.tracks.get(id)||[];
  if(!q.length||at>q[q.length-1].at)q.push({d,at});
  if(q.length>6)q.shift();this.tracks.set(id,q);
 }
 sample(out){
  if(!this.state)return;
  const time=this.now()-Math.min(260,105+(isFinite(this.best)?this.best/2:45));
  for(const p of this.state.players){
   if(p.id===this.id||!p.online||p.finish)continue;
   const q=this.tracks.get(p.id);if(!q?.length)continue;
   while(q.length>2&&q[1].at<=time)q.shift();
   const a=q[0],b=q[1]||a;
   const t=Math.max(0,Math.min(1,(time-a.at)/Math.max(1,b.at-a.at)));
   const i=16+12*p.id;out[i]=1;
   for(let j=0;j<10;j++){
    let delta=b.d[j]-a.d[j];if(j===2)delta=Math.atan2(Math.sin(delta),Math.cos(delta));
    out[i+1+j]=a.d[j]+delta*t;
   }
   const dt=Math.min(.12,Math.max(0,time-b.at)/1000);
   out[i+1]+=dt*b.d[3]*Math.cos(b.d[2]);out[i+2]+=dt*b.d[3]*Math.sin(b.d[2]);
  }
 }
 ready(){this.params.loaded=true;this.send({t:'ready'})}
 close(){
  this.closing=true;clearTimeout(this.retry);clearInterval(this.heartbeat);
  this.send({t:'leave'});this.ws?.close();this.ws=null;this.current=false;
 }
}
