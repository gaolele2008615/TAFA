// Championship state belongs to the room. No score or clock supplied by a
// driver is trusted; finishing time comes from the ordinary race authority.
const places=[10,8,6,4,2,1];
const legs=()=>[null,null,null];
const freshDriver=p=>({id:p.id,name:p.name,car:p.car,points:0,
 times:legs(),awards:legs(),drifts:legs(),hits:legs()});
export function newCup(first,routes,mapCount){
 if(routes===undefined)routes=[...new Set([first,10,7,6])].slice(0,3);
 if(!Array.isArray(routes)||routes.length!==3||routes[0]!==first||new Set(routes).size!==3||
    !routes.every(n=>Number.isInteger(n)&&n>=0&&n<mapCount))return null;
 return {leg:1,routes:[...routes],locked:false,standings:[],honors:[]};
}
export function updateCup(r){
 const c=r.cup;if(!c)return;
 if(!c.locked){c.standings=Array.from(r.players.values(),freshDriver);return}
 // A waiting driver may rename themselves between legs. Keep their seat,
 // times and points together. Closed seats cannot be reused until a new cup.
 for(const row of c.standings)row.name=r.players.get(row.id)?.name??row.name;
}
// Both telemetry fields are cumulative within a leg. Never add deltas
// from retransmissions. Bound increases against elapsed server time, with
// slack for batched frames (Impact.cs has an 820 ms impact cooldown).
export function measureLeg(r,p,m,now){
 const total=now-r.at,dt=now-(p.statAt||r.at),hits=m.d[10];
 if(hits>1+Math.floor(total/780)||hits-p.d[10]>1+Math.floor(dt/740))return false;
 const best=m.best,old=p.best||0;
 if(Number.isFinite(best)&&best>old&&best<=.068*total+1&&best-old<=.073*dt+5)
  p.best=Math.round(best*10)/10;
 p.statAt=now;
 return true;
}
function record(row,i,p){
 row.times[i]=p.finish||-1;
 if(p.finish>0){
  row.drifts[i]=p.best||0;
  row.hits[i]=p.d[10];
 }
}
export function removeCupDriver(r,p){
 if(!r.cup||r.phase!=='run')return;
 const c=r.cup,row=c.standings.find(x=>x.id===p.id);
 if(row)record(row,c.leg-1,p);
}
export function cancelLeg(r){
 if(r.cup)for(const row of r.cup.standings){
  const i=r.cup.leg-1;
  row.times[i]=row.hits[i]=row.drifts[i]=null;
 }
}
function rank(a,b){
 const wins=x=>x.awards.filter(v=>v===places[0]).length;
 const finishes=x=>x.times.filter(v=>v>0).length;
 const elapsed=x=>x.times.reduce((s,t)=>s+(t>0?t:0),0);
 return b.points-a.points||wins(b)-wins(a)||finishes(b)-finishes(a)||
        elapsed(a)-elapsed(b)||a.id-b.id;
}
function honors(c){
 const best={};
 function consider(kind,row,value,i=null){
  if(!(value>0))return;
  const old=best[kind];
  if(old&&(kind==='fastest'?old.value<=value:old.value>=value))return;
  best[kind]={kind,id:row.id,name:row.name,car:row.car,value,
    leg:i==null?null:i+1,course:i==null?null:c.routes[i]};
 }
 for(const row of c.standings){
  consider('champion',row,row.points);
  let hits=0;
  for(let i=0;i<c.routes.length;i++)if(row.times[i]>0){
   consider('fastest',row,row.times[i],i);
   consider('drift',row,row.drifts[i],i);
   hits+=row.hits[i]||0;
  }
  consider('hits',row,hits);
 }
 return [best.champion,best.fastest,best.drift,best.hits].filter(Boolean);
}
export function settleLeg(r){
 const c=r.cup;if(!c)return;
 const i=c.leg-1;
 for(const row of c.standings){
  // A driver may have left after finishing, or before the start of this
  // leg. Preserve a recorded finish but give an absent driver zero points.
  const p=r.players.get(row.id);
  if(p?.finish)record(row,i,p);
  row.times[i]??=-1;
  row.awards[i]=0;
 }
 const order=c.standings.filter(row=>row.times[i]>0).sort((a,b)=>a.times[i]-b.times[i]||a.id-b.id);
 for(let k=0;k<order.length;k++)order[k].awards[i]=places[k];
 for(const row of c.standings)row.points=row.awards.reduce((s,p)=>s+p,0);
 c.standings.sort(rank);
 if(c.leg===3)c.honors=honors(c);
}
