// The browser owns the audio clock. The game supplies RPM and wheel/surface loads.
let hornLow,hornHigh,ctx, gain, engine, road, air, scrape, rev, thump, whistle, wiper, noise, lastGear=0, lastHit=0, lastTime=0;
let bus,echoReturn,rumble,exhaust;
let recording=false,filmTime=-1,previousMute=true;
export function unlock(){
 if(!window.AudioContext)return;
 if(!ctx){
  ctx=new AudioContext();
  gain=ctx.createGain();gain.gain.value=0;gain.connect(ctx.destination);
  // Reverberate motor, tyres and horn inside covered roads. The export
  // bus stays downstream of the effect. Rain and thunder remain dry.
  bus=ctx.createGain();bus.connect(gain);
  const first=ctx.createDelay(.12),late=ctx.createDelay(.12),damp=ctx.createBiquadFilter();
  const feedback=ctx.createGain(),early=ctx.createGain(),tail=ctx.createGain();
  first.delayTime.value=.041;late.delayTime.value=.103;
  early.gain.value=.61;tail.gain.value=.39;
  damp.type='lowpass';damp.frequency.value=1950;
  echoReturn=ctx.createGain();echoReturn.gain.value=0;feedback.gain.value=.31;
  bus.connect(first).connect(early).connect(damp);
  bus.connect(late).connect(tail).connect(damp);
  damp.connect(feedback).connect(first);feedback.connect(late);
  damp.connect(echoReturn).connect(gain);
  function node(source,filter,hz=1000,out=bus){
   const tone=ctx.createBiquadFilter(),amp=ctx.createGain();
   tone.type=filter;tone.frequency.value=hz;amp.gain.value=0;
   source.connect(tone).connect(amp).connect(out);source.start();return {source,amp:amp.gain,hz:tone.frequency};
  }
  const motor=ctx.createOscillator();
  motor.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(21),new Float32Array([0,.34,0,.14,1,.15,.028,0,.51,0,0,0,.38,0,.02,0,.16,0,0,0,.17])));
  hornLow=node(ctx.createOscillator(),'lowpass',1800);hornLow.source.frequency.value=412;
  hornHigh=node(ctx.createOscillator(),'lowpass',2300);hornHigh.source.frequency.value=512;
  hornLow.source.type=hornHigh.source.type='triangle';
  engine=node(motor,'lowpass',1200);rev=motor.frequency;
  noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);let a=noise.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1;
  function wind(kind,f,out){const source=ctx.createBufferSource();source.buffer=noise;source.loop=true;return node(source,kind,f,out)}
  air=wind('highpass',1200,gain);road=wind('lowpass',310);scrape=wind('bandpass',1680);wiper=wind('bandpass',380,gain);
  whistle=node(ctx.createOscillator(),'lowpass',2200);thump=wind('lowpass',280);
  rumble=wind('bandpass',67,gain);exhaust=wind('lowpass',1500);
 }
 if(ctx.state==='suspended')ctx.resume().catch(()=>{});
}
export function silence(){if(gain&&!recording)gain.gain.setTargetAtTime(0,ctx.currentTime,.022)}
function prime(a){lastGear=a[18];lastHit=a[10];collision=a[121];clank=a[123]}
export function mix(a,off){
 // The transport still sends HUD frames while recording. Only the encoder
 // may drive its sink, regardless of the driver's speaker preference.
 if(!recording)render(a,!!off);
}
function render(a,off){
 if(!ctx)return;
 const t=ctx.currentTime;if(t-lastTime<.024&&off===previousMute)return;
 lastTime=t;previousMute=off;
 const at=a[149]?a[148]:-1;
 // Seeking over several gears is not a gear change or a new impact.
 if((at<0)!==(filmTime<0)||at>=0&&(at<filmTime-.001||at-filmTime>.3))prime(a);
 filmTime=at;
 const tune=(p,v,r=.032)=>p.setTargetAtTime(v,t,r);
 const ev=a[55]===1||a[55]===3,quiet=a[31]===6;
 const blip=ev||quiet?0:a[187]||0,flash=ev||quiet?0:a[186]||0;
 const v=Math.abs(a[3])/32,r=Math.min(1,a[17]+.135*blip);
 tune(echoReturn.gain,quiet?0:.44*(a[185]||0),.024);
 tune(rumble.amp,quiet?0:1.08*(a[188]||0),.035);
 tune(exhaust.amp,flash*flash*.92,.004);
 const horn=off?0:a[163]||0;
 tune(hornLow.amp,horn*.21,.01);tune(hornHigh.amp,horn*.16,.01);
 tune(gain.gain,off?0:.72);contactSound(a,t);if(a[31]===6){for(const n of [air,engine,road,scrape,wiper,whistle])tune(n.amp,0);return}
 tune(rev,19.6+117.4*r);tune(engine.hz,780+1700*r);
 tune(engine.amp,ev?0:.09+.102*a[25]+.073*r+.083*blip);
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
  tap.connect(g);g.connect(bus);g.gain.setValueAtTime(.0001,start);g.gain.linearRampToValueAtTime(level,start+.003);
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
 if(recording||!ctx?.createMediaStreamDestination||ctx.state!=='running'||!gain)return;
 const sink=ctx.createMediaStreamDestination();
 const track=sink.stream.getAudioTracks()[0];
 if(!track||track.readyState!=='live')return;
 let active=true,first=true;
 function reset(){
  gain.gain.cancelScheduledValues(ctx.currentTime);
  gain.gain.setValueAtTime(0,ctx.currentTime);
  lastTime=-1;
 }
 reset();gain.disconnect();gain.connect(sink);recording=true;
 return {track,frame(a){
  if(!active)return;
  if(first){prime(a);first=false}
  render(a,false);
 },close(){
  if(!active)return;
  active=false;recording=false;reset();gain.disconnect();gain.connect(ctx.destination);track.stop();
 }};
}
