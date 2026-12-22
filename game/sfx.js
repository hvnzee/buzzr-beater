// Retro arcade sound effects, synthesized live with Web Audio (no sound files).
// window.SFX.play(name, opts). Sound starts after the first tap or key press (browser rule),
// and the speaker button in the header mutes everything (remembered on this device).
(()=>{
let ctx=null,master=null,noiseBuf=null,on=true;
try{on=localStorage.getItem('bb-sound')!=='off'}catch(e){}
function ac(){
  if(ctx)return ctx;
  const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;
  try{ctx=new C()}catch(e){return null}
  // a gentle limiter so phone speakers can be loud without crackling
  const comp=ctx.createDynamicsCompressor();comp.threshold.value=-10;comp.ratio.value=4;comp.connect(ctx.destination);
  master=ctx.createGain();master.gain.value=.85;master.connect(comp);
  noiseBuf=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  return ctx;
}
// iPhone and iPad mute Web Audio when the ring/silent switch is on, unless the page says it plays media
const IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let tag=null;
function mediaSession(){
  try{if(navigator.audioSession){navigator.audioSession.type='playback';return}}catch(e){}
  if(!IOS||tag)return;
  // older iOS: a silent looping <audio> puts the page in media playback mode
  try{const n=4410,b=new ArrayBuffer(44+n*2),v=new DataView(b),w=(o,t)=>{for(let i=0;i<t.length;i++)v.setUint8(o+i,t.charCodeAt(i))};
    w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,44100,true);v.setUint32(28,88200,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);
    tag=new Audio(URL.createObjectURL(new Blob([b],{type:'audio/wav'})));tag.loop=true;tag.setAttribute('playsinline','');tag.setAttribute('x-webkit-airplay','deny');tag.play().catch(()=>{tag=null})}catch(e){tag=null}
}
// browsers only let sound start inside a real tap, click or key press; touch "down" alone doesn't count on phones
function unlock(){
  if(!on)return;const c=ac();if(!c)return;
  mediaSession();
  if(c.state!=='running'){try{const r=c.resume();r&&r.catch&&r.catch(()=>{})}catch(e){}}
  // old iOS also wants a sound started during the gesture
  try{const s=c.createBufferSource();s.buffer=c.createBuffer(1,1,22050);s.connect(c.destination);s.start(0)}catch(e){}
}
['pointerup','touchend','click','keydown','pointerdown'].forEach(e=>addEventListener(e,unlock,{capture:true,passive:true}));
// after a call, Siri or switching apps iOS suspends audio; the next tap brings it back
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(tag)tag.pause()}else if(tag&&on)tag.play().catch(()=>{})});

// a square/triangle "chip" note with a short envelope
function tone(f,t0,dur,{type='square',vol=.18,slide=0,att=.005}={}){
  const o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.setValueAtTime(f,t0);
  if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(30,f*slide),t0+dur);
  g.gain.setValueAtTime(0,t0);g.gain.linearRampToValueAtTime(vol,t0+att);g.gain.exponentialRampToValueAtTime(.001,t0+dur);
  o.connect(g);g.connect(master);o.start(t0);o.stop(t0+dur+.02);
}
function noise(t0,dur,{vol=.3,f=1200,q=.8,type='bandpass',to=0}={}){
  const s=ctx.createBufferSource(),fl=ctx.createBiquadFilter(),g=ctx.createGain();s.buffer=noiseBuf;fl.type=type;fl.frequency.setValueAtTime(f,t0);fl.Q.value=q;
  if(to)fl.frequency.exponentialRampToValueAtTime(to,t0+dur);
  g.gain.setValueAtTime(vol,t0);g.gain.exponentialRampToValueAtTime(.001,t0+dur);
  s.connect(fl);fl.connect(g);g.connect(master);s.start(t0);s.stop(t0+dur+.02);
}
const N=n=>440*Math.pow(2,(n-69)/12); // midi note to Hz
const seq=(t,notes,step,o)=>notes.forEach((n,i)=>n&&tone(N(n),t+i*step,step*1.6,o));

const S={
  click(t){tone(N(84),t,.04,{vol:.08})},
  tick(t,o){tone(o?.hi?N(88):N(81),t,.05,{vol:o?.hi?.14:.08,type:'square'})},
  // shot clock / round countdown beeps
  count(t,o){tone(N(o?.n===1?79:72),t,.16,{vol:.2})},
  go(t){seq(t,[72,76,79,84],.06,{vol:.16})},
  buzzer(t){tone(N(45),t,.7,{type:'sawtooth',vol:.22});tone(N(46),t,.7,{type:'square',vol:.12})},
  // answers
  correct(t,o){const tier=o?.tier|0;
    const runs=[[72,76,79],[72,76,79,84],[74,79,83,86,91],[72,76,79,84,88,91,96]];
    seq(t,runs[Math.min(3,tier)],tier>=3?.055:.065,{vol:.15});
    if(tier>=3){tone(N(96),t+.42,.5,{type:'triangle',vol:.18});noise(t+.4,.4,{vol:.08,f:6000,q:.4,type:'highpass'})}},
  // rare: a bright sparkle run; legendary: a short fanfare with a shimmer on top
  rare(t){seq(t,[76,79,83,88,91],.05,{vol:.14,type:'triangle'});tone(N(95),t+.26,.45,{type:'sine',vol:.14});noise(t+.22,.35,{vol:.06,f:7000,q:.5,type:'highpass'})},
  legend(t){seq(t,[72,76,79,84],.07,{vol:.15});tone(N(88),t+.3,.25,{vol:.15});tone(N(91),t+.3,.25,{vol:.1,type:'triangle'});
    tone(N(96),t+.52,.8,{type:'triangle',vol:.2});tone(N(84),t+.52,.8,{type:'square',vol:.06});noise(t+.5,.7,{vol:.09,f:8000,q:.4,type:'highpass'});noise(t,.18,{vol:.18,f:400,to:4000,q:.8})},
  wrong(t){tone(N(50),t,.12,{type:'square',vol:.16});tone(N(46),t+.11,.22,{type:'square',vol:.16})},
  dupe(t){tone(N(64),t,.08,{vol:.12});tone(N(60),t+.08,.14,{vol:.12})},
  // solo shot
  shoot(t){noise(t,.25,{vol:.12,f:600,to:2400,q:1})},
  swish(t,o){noise(t,.35,{vol:.22,f:3500,q:.7,to:1500});const tier=o?.tier|0;seq(t+.08,[[67,72],[69,74,79],[71,76,83],[72,79,84,91],[72,79,84,88,96]][Math.min(4,tier)],.06,{vol:.13})},
  airball(t){tone(N(60),t,.5,{type:'triangle',vol:.18,slide:.5});tone(N(55),t+.1,.5,{type:'square',vol:.06,slide:.5})},
  // party
  pass(t){noise(t,.22,{vol:.14,f:900,to:3500,q:1.2});tone(N(79),t+.04,.08,{vol:.07})},
  turn(t){seq(t,[79,0,84],.07,{vol:.16})},
  boom(t){noise(t,1.1,{vol:.55,f:1400,to:60,q:.5,type:'lowpass'});tone(110,t,.8,{type:'sine',vol:.45,slide:.25});tone(70,t+.02,.9,{type:'square',vol:.12,slide:.3})},
  hurt(t){seq(t,[64,60,55],.1,{vol:.14,type:'square'})},
  bonus(t){seq(t,[84,88,91,96],.05,{vol:.12,type:'triangle'})},
  join(t){seq(t,[76,83],.05,{vol:.1})},
  win(t){seq(t,[72,72,72,76,0,72,76,79,0,0,84],.11,{vol:.14});tone(N(84),t+1.2,.7,{type:'triangle',vol:.16})},
  lose(t){seq(t,[67,66,65,64],.16,{vol:.12,type:'triangle'})},
  fuse(t){noise(t,.12,{vol:.05,f:5000,q:2,type:'bandpass'})},
};
window.SFX={
  play(name,o){if(!on||!S[name]||!ctx)return;const c=ctx;if(c.state!=='running'){try{c.resume().catch(()=>{})}catch(e){}return}try{S[name](c.currentTime+.01,o)}catch(e){}},
  get on(){return on},
  get state(){return ctx?ctx.state:"none"},
  set(v,user){on=!!v;try{localStorage.setItem('bb-sound',on?'on':'off')}catch(e){}if(on&&user){unlock();const c=ctx;if(c&&c.state!=='running')c.resume().then(()=>this.play('click')).catch(()=>{});else this.play('click')}if(!on&&tag)tag.pause();if(on&&tag&&user)tag.play().catch(()=>{});document.querySelectorAll('[data-sfx-toggle]').forEach(b=>{b.setAttribute('aria-pressed',on);b.querySelector('span').textContent=on?'Sound on':'Sound off';b.classList.toggle('off',!on)})}
};
addEventListener('DOMContentLoaded',()=>{document.querySelectorAll('[data-sfx-toggle]').forEach(b=>b.onclick=()=>SFX.set(!on,true));SFX.set(on)});
})();
