// The browser owns the audio clock. The game supplies RPM and wheel/surface loads.
let ctx, gain, engine, road, air, scrape, rev, thump, whistle, wiper, noise, lastGear=0, lastHit=0, lastTime=0;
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
 tune(gain.gain,off?0:.72);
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
