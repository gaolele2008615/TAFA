// The browser owns the audio clock. The game supplies RPM and wheel/surface loads.
let hornLow,hornHigh,ctx, gain, engine, road, air, scrape, rev, thump, whistle, wiper, noise, lastGear=0, lastHit=0, lastTime=0;
export function unlock(){
 if(!window.AudioContext)return;
 if(!ctx){
  ctx=new AudioContext();
  gain=ctx.createGain();gain.gain.value=0;gain.connect(ctx.destination);
  function node(source,filter,hz=1000){
   const tone=ctx.createBiquadFilter(),amp=ctx.createGain();
   tone.type=filter;tone.frequency.value=hz;amp.gain.value=0;
   source.connect(tone).connect(amp).connect(gain);source.start();return {source,amp:amp.gain,hz:tone.frequency};
  }
  const motor=ctx.createOscillator();
  motor.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(21),new Float32Array([0,.34,0,.14,1,.15,.028,0,.51,0,0,0,.38,0,.02,0,.16,0,0,0,.17])));
  hornLow=node(ctx.createOscillator(),'lowpass',1800);hornLow.source.frequency.value=412;
  hornHigh=node(ctx.createOscillator(),'lowpass',2300);hornHigh.source.frequency.value=512;
  hornLow.source.type=hornHigh.source.type='triangle';
  engine=node(motor,'lowpass',1200);rev=motor.frequency;
  noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);let a=noise.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1;
  function wind(kind,f){const source=ctx.createBufferSource();source.buffer=noise;source.loop=true;return node(source,kind,f)}
  air=wind('highpass',1200);road=wind('lowpass',310);scrape=wind('bandpass',1680);wiper=wind('bandpass',380);
  whistle=node(ctx.createOscillator(),'lowpass',2200);thump=wind('lowpass',280);
 }
 if(ctx.state==='suspended')ctx.resume().catch(()=>{});
}
export function silence(){if(gain)gain.gain.setTargetAtTime(0,ctx.currentTime,.022)}
export function mix(a,off){
 if(!ctx)return;
 const t=ctx.currentTime;if(t-lastTime<.024)return;lastTime=t;
 const tune=(p,v,r=.032)=>p.setTargetAtTime(v,t,r);
 const v=Math.abs(a[3])/32,r=a[17];
 const horn=off?0:a[163]||0;
 tune(hornLow.amp,horn*.21,.01);tune(hornHigh.amp,horn*.16,.01);
 tune(gain.gain,off?0:.72);contactSound(a,t);if(a[31]===6){for(const n of [air,engine,road,scrape,wiper,whistle])tune(n.amp,0);return}
 tune(rev,19.6+117.4*r);tune(engine.hz,780+1700*r);
 tune(engine.amp,(a[55]===1||a[55]===3)?0:.09+.102*a[25]+.073*r);
 tune(air.amp,.017*a[23]+.045*v+.025*a[29]);tune(road.amp,.14+.41*v+.27*a[28]);
 tune(whistle.source.frequency,190+1230*v+240*r);tune(whistle.amp,.013*v);
 tune(scrape.amp,a[24]*v*.072);tune(wiper.amp,.063*a[26]);
 if(a[10]>lastHit||a[18]!==lastGear){
  thump.amp.cancelScheduledValues(t);thump.amp.setValueAtTime(a[10]>lastHit?1.25:.31,t);tune(thump.amp,0,a[10]>lastHit?.12:.042);
 }
 lastGear=a[18];lastHit=a[10];
}
let collision=0,clank=0;
function contactSound(a,t){
 const strike=collision!==a[121],bounce=clank!==a[123];
 collision=a[121];clank=a[123];
 if(!strike&&!bounce)return;
 function layer(hz,end,level,span,delay,noiseBand){
  const start=t+delay,g=ctx.createGain(),s=noiseBand?ctx.createBufferSource():ctx.createOscillator();
  let tap=s;
  if(noiseBand){
   const f=ctx.createBiquadFilter();f.type='bandpass';f.frequency.value=hz;f.Q.value=noiseBand;
   s.buffer=noise;s.connect(f);tap=f;
  }else{
   s.frequency.setValueAtTime(hz,start);s.frequency.exponentialRampToValueAtTime(end,start+span);
  }
  tap.connect(g);g.connect(gain);g.gain.setValueAtTime(.0001,start);g.gain.linearRampToValueAtTime(level,start+.003);
  g.gain.exponentialRampToValueAtTime(.0001,start+span);s.start(start);s.stop(start+span+.01);
 }
 if(strike&&a[122]>.05){
  const k=a[122];layer(119,29,.8*k,.36,0);layer(810,0,1.6*k,.51,.006,1.2);
  layer(922,308,.18*k,.44,.022);layer(1362,841,.12*k,.26,.039);
  if(a[69]&&k>.47)for(let j=0;j<5;j++)layer(4900+810*j,0,.54*k,.26,j*.036,2.3);
 }
 if(bounce){layer(273,94,.24,.18,0);layer(1320,0,.48,.16,.009,1.3)}
}

// Export taps only our procedural bus. The recorder has no microphone input,
// and an export never changes the driver's mute preference or plays over it.
export function exportMix(){
 unlock();
 if(!ctx?.createMediaStreamDestination||ctx.state!=='running'||!gain)return;
 const sink=ctx.createMediaStreamDestination();
 const track=sink.stream.getAudioTracks()[0];
 if(!track||track.readyState!=='live')return;
 let active=true,first=true;
 function reset(){
  gain.gain.cancelScheduledValues(ctx.currentTime);
  gain.gain.setValueAtTime(0,ctx.currentTime);
  lastTime=-1;
 }
 reset();gain.disconnect();gain.connect(sink);
 return {track,frame(a){
  if(!active)return;
  if(first){lastGear=a[18];lastHit=a[10];collision=a[121];clank=a[123];first=false}
  mix(a,false);
 },close(){
  if(!active)return;
  active=false;reset();gain.disconnect();gain.connect(ctx.destination);track.stop();
 }};
}
