// Drift pursuit uses only the accepted road-frame pose and velocity. The
// client never awards points. Station is single-use even across seat swaps.
const unit=n=>Math.max(0,Math.min(1,n));
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const degrees=180/Math.PI;
export function scoreRow(p,now,players){
 const s=p.slide;
 // A disconnected seat keeps its result, never a live angle or combo.
 const live=q=>q?.ws&&q.ready&&!q.finish&&q.stamp&&q.slide?.last&&now-q.slide.last<=325;
 const active=live(p),paired=active&&s.partner>=0&&live(players.get(s.partner));
 return [p.id,Math.floor(s?.points||0),active?Math.round(s.angle):0,paired?Math.round(s.sync*100):0,
  paired?s.partner:-1,Math.floor(s?.metres||0),Math.floor(s?.paired||0),active?Math.floor(s.chain):0];
}
export function advanceSlide(r,p,now,limit){
 const {d,flow:v,prev}=p;
 const s=p.slide??={points:0,furthest:0,metres:0,paired:0,chain:0,last:0};
 s.angle=0;s.sync=0;s.partner=-1;
 const step=Math.min(3000,d[0])-s.furthest;
 s.furthest=Math.max(s.furthest,Math.min(3000,d[0]));
 // A batch can arrive in one server tick. The server has already bounded
 // and monotonically clamped these sample times to its own recent window.
 const gap=prev?p.at-prev.at:0;
 const stale=prev&&now-prev.stamp>600;
 if(prev&&d[10]>prev.d[10]){
  s.block=now+880;s.chain=0;
  s.points=Math.max(0,s.points-65*(d[10]-prev.d[10]));
 }
 if(!prev||stale||gap>450||now-s.last>325)s.chain=0;
 if(!v||!prev||stale||gap<=0||gap>450||step<=0||s.block>now||d[9]||d[3]<6.5||
    v[0]<3||Math.abs(v[2])>3.6||Math.abs(d[1])>limit)return;
 // Reject discontinuities and motion inconsistent with the reported drift.
 // Road metric (on an inside turn) need not equal world travel exactly.
 const dt=gap*.001,dist=d[0]-prev.d[0],lateral=d[1]-prev.d[1];
 if(Math.abs(Math.hypot(v[0],v[1])-d[3])>3||
    Math.abs(dist-v[0]*dt)>1.6+.43*d[3]*dt||Math.abs(lateral-v[1]*dt)>1+.22*d[3]*dt||
    Math.abs(wrap(d[2]-prev.d[2]))>.12+dt*5)return;
 const a=degrees*wrap(d[2]-Math.atan2(v[1],v[0])),angle=Math.abs(a);
 if(angle<8||angle>69)return;
 s.angle=a;s.last=now;
 let best=0;
 // Use the better single partner. Extra cars in a pack cannot multiply
 // the same metre of track. Allow either lead or chase and coasting swaps.
 for(const q of r.players.values()){
  if(q===p||!q.ws||!q.ready||q.finish||!q.slide?.angle||q.slide.angle*a<=0||
     now-q.stamp>280||!q.flow||!q.stamp||now-q.slide.last>280)continue;
  const t=Math.min(.16,Math.max(-.16,(p.at-q.at)*.001));
  const distance=Math.hypot(q.d[0]+t*q.flow[0]-d[0],q.d[1]+t*q.flow[1]-d[1]);
  if(distance<2.45||distance>23)continue;
  const sync=unit((23-distance)/16)*unit(1-Math.abs(a-q.slide.angle)/24)*
   unit(1-Math.abs(q.d[3]-d[3])/13)*unit(1-Math.abs(wrap(d[2]-q.d[2]))/.96);
  if(sync>best){best=sync;s.partner=q.id}
 }
 const metres=Math.min(step,(v[0]*1.15+1.5)*dt);
 s.sync=best;s.metres+=metres;s.chain+=metres;
 if(best>.12)s.paired+=metres;
 const quality=(.36+.64*unit((angle-8)/28))*unit((70-angle)/20);
 s.points+=metres*quality*(1+unit(s.chain/65)*.32)*(1+best*1.8)*10;
}

// The warm checkpoint can precede cutover by several seconds. Carry the
// final counters (including the last penalty) alongside the commit proof.
// Numeric tuples fit all six seats under the 1408-byte WebSocket limit.
export function packSlides(players){
 const rows=[];
 for(const p of players){
  const s=p.slide;if(!s)continue;
  rows.push([p.id,p.d[10],s.furthest,s.points,s.metres,s.paired,s.chain,s.last,s.block||0,
   Math.round(s.angle*10000),Math.round(s.sync*1000000),s.partner]);
 }
 return JSON.stringify(rows);
}
export function resumeSlides(players,data){
 for(const [id,hits,furthest,points,metres,paired,chain,last,block,a,sync,partner] of JSON.parse(data)){
  const p=players.get(id);
  p.d[10]=hits;
  p.slide={furthest,points,metres,paired,chain,last,block,angle:a/10000,sync:sync/1000000,partner};
 }
}
