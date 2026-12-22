// Supernova: multiplayer party mode for BUZZR BEATER.
// One player's page is the host (it holds a short lease on the room and renews it).
// The host alone writes the room document: turns, the hidden fuse, hearts, scores.
// Each player writes only their own player document (profile and their latest answer).
// If the host's page goes away, its lease lapses and another player takes over.
(()=>{
const {norm,lev,sk,esc}=window.DC;
const $=i=>document.getElementById(i);
const now=()=>Date.now();
const slug=s=>norm(s).replace(/ /g,'-').slice(0,60)||'x';
const rnd=(a,b)=>a+Math.random()*(b-a);
const MAXP=8,START_HEARTS=2,MAX_HEARTS=3,METER=4;
const FORFEIT_MS=30000,awaySince={};
const FUSE=window.SN_TEST_FUSE||[10000,30000],MIN_TIMES=[5,8,12,15],CAT_MS=60000,TAKEOVER_FUSE=window.SN_TEST_FUSE||[7000,15000],BOOM_PAUSE=3200,AWAY_MS=9000;
const CODE_CH='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const AVC=['#f26a1b','#b8322a','#2b4fae','#1f8a8a','#5b3a9b','#e3a92b','#2f7d3a','#d9578b','#efe6d2','#1b1b1b'];
const AVN=['Orange','Red','Royal','Teal','Purple','Gold','Green','Pink','Paper','Black'];
const SKINS=['#f1c27d','#c68642','#8d5524','#5c3a21'];
const TIERS=[
 {n:'Common',pts:10,m:0,c:'#a89c84'},
 {n:'Uncommon',pts:25,m:1,c:'#3d9a6e'},
 {n:'Rare',pts:50,m:2,c:'#4a7bd0'},
 {n:'Legendary',pts:100,m:3,c:'#d9a23a'}];
const tierFor=f=>f>=7?0:f>=4?1:f>=2?2:3;

// ---------- questions ----------
// The category library and answer checking live in party-cats.js (data from party-bank.js).
const {QS,QI,resolve,botPick}=window.SNCats;
// kept for tests and tools: index of the answer in q.a, or -1
function localMatch(q,input){const r=resolve(q,input);return r.ok?q.a.findIndex(a=>a.i===r.i):-1}

// ---------- platform ----------
let db=null,user=null,room=null,sample=null,me=null,canWrite=true,ready=false;
let prof=load('nova-profile',null);if(!prof||prof.j==null)prof={name:(prof&&prof.name)||'',...NC.randomAv()};
function load(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
async function init(){
  if(ready)return;ready=true;
  try{[db,user,room,sample]=await Promise.all(['db','user','room','sample'].map(n=>window.claude?.use?.(n)??null))}catch(e){}
  try{me=user?await user.id():null}catch(e){me=null}
  try{const w=user?await user.can('data.write'):null;if(w===false)canWrite=false}catch(e){}
  view.home();
  const last=load('sn-room',null);
  if(last&&db&&me)joinCode(last,true);
}

// ---------- state ----------
let code=null,S=null,H=null,isHost=false,players={},unsub=[],named=null,seen={},lastTry=0,timers=[],subN=0,myTurnSent=null,lastBoom=0,seenSaid={},lastHolder=null,statsDone=load('sn-stats-done',[]);
const R=()=>db.doc('rooms/'+code),PD=u=>db.doc('rooms/'+code+'/players/'+u),LEASE=()=>db.doc('rooms/'+code+'/ctl/host');
const state=()=>isHost?H:S;
// everyone's clock is lined up to the host's, so the ball inflates in step on every screen
let skew=0,skewS=[],skewHost=null;
function sampleSkew(d){if(!d||!d.act)return;if(d.host!==skewHost){skewHost=d.host;skewS=[]}skewS.push(Date.now()-d.act);if(skewS.length>12)skewS.shift();skew=Math.min(...skewS)}
const hnow=()=>isHost?Date.now():Date.now()-skew;
// how far the hidden fuse has burned, 0 to 1 (frozen while the ref checks an answer)
function fuseP(g,t){if(!g||!g.fuseAt)return 0;const s0=g.fuse0||g.turnAt||t,len=Math.max(1,g.fuseAt-s0),at=g.check?g.check.at:t;return Math.max(0,Math.min(1,(at-s0)/len))}
const isBot=u=>typeof u==='string'&&u.startsWith('bot-');
const online=u=>{if(isBot(u))return true;if(!named)return true;const t=seen[u];return t!==undefined&&now()-t<AWAY_MS};

function msg(t,err){const m=$('snmsg');if(m){m.textContent=t;m.className='hint'+(err?' err':'')}}

async function create(pub,bots=0){
  if(!guard())return;
  let c=null;
  for(let i=0;i<8&&!c;i++){const k=Array.from({length:5},()=>CODE_CH[Math.floor(Math.random()*CODE_CH.length)]).join('');
    try{const s=await db.doc('rooms/'+k).get();if(!s.exists)c=k}catch(e){msg('Could not reach the game server. Try again.',1);return}}
  if(!c){msg('Could not make a room code. Try again.',1);return}
  code=c;
  const L=await LEASE().acquire({holder:me,ttlMs:9000}).catch(()=>({acquired:false}));
  if(!L.acquired){msg('That room was just taken. Try again.',1);code=null;return}
  H={code,pub:!!pub,skin:0,status:'lobby',host:me,created:now(),act:now(),ver:1,order:[me],P:{[me]:pv()},g:null,mid:null,winner:null};
  isHost=true;
  await R().set(H);
  await PD(me).set({uid:me,...pp(),at:now(),sub:null});
  for(let i=0;i<bots;i++)addBot(1);
  enter();
}
async function joinCode(c,silent){
  if(!guard())return;
  c=String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
  if(c.length<4){msg('Room codes have 4 to 6 characters.',1);return}
  let s;try{s=await db.doc('rooms/'+c).get()}catch(e){msg('Could not reach the game server.',1);return}
  if(!s.exists){if(!silent)msg('No room with code '+c+'.',1);save('sn-room',null);return}
  const d=s.data();
  if(d.status==='over'&&silent){save('sn-room',null);return}
  const inGame=d.P&&d.P[me];
  if(d.status==='lobby'&&!inGame&&Object.keys(d.P||{}).length>=MAXP){msg('That room is full.',1);return}
  code=c;S=d;
  if(d.status==='lobby'||inGame)await PD(me).set({uid:me,...pp(),at:inGame?(d.P[me].at||now()):now(),sub:null}).catch(()=>{});
  enter();
}
async function quick(){
  if(!guard())return;
  msg('Looking for an open public room...');
  try{
    const q=await db.collection('rooms').where('pub','==',true).where('status','==','lobby').limit(50).get();
    const open=q.docs.map(d=>d.data()).filter(d=>now()-(d.act||0)<5*60000&&Object.keys(d.P||{}).length<MAXP).sort((a,b)=>Object.keys(b.P).length-Object.keys(a.P).length);
    if(open.length)return joinCode(open[0].code);
  }catch(e){}
  create(true);
}
function guard(){
  if(!db||!me){msg('Multiplayer needs you signed in to claude.ai on this page.',1);return false}
  if(!canWrite){msg('You can watch, but to play the owner needs to give you Contributor or Editor access.',1);return false}
  if(!prof.name.trim()){msg('Pick a nickname first.',1);$('snname')?.focus();return false}
  return true;
}
const pp=()=>({name:prof.name.trim().slice(0,16),av:NC.norm(prof)});
const pv=()=>({...pp(),hearts:START_HEARTS,score:0,meter:0,mc:[],out:false,ans:0,leg:0,place:0,at:now()});

async function enter(){
  save('sn-room',code);
  unsub.forEach(f=>f());unsub=[];
  unsub.push(R().onSnapshot(s=>{if(!s.exists){leave(true);return}const d=s.data();sampleSkew(d);if(isHost&&H&&d.ver<H.ver)return;if(isHost&&d.host!==me&&d.ver>=H.ver){isHost=false}S=d;draw()},()=>{}));
  unsub.push(db.collection('rooms/'+code+'/players').onSnapshot(q=>{players={};q.docs.forEach(d=>{const v=d.data();if(v&&v.uid)players[v.uid]=v});if(isHost)hostTick();draw()},()=>{}));
  if(room){try{named=await room.join('sn-'+code.toLowerCase());named.presence({uid:me});
    const mark=()=>{const t=now();for(const p of named.peers()){const u=p.by||p.presence?.uid;if(u)seen[u]=t}};
    unsub.push(named.onPeers(mark));timers.push(setInterval(mark,1000));mark()}catch(e){named=null}}
  timers.push(setInterval(lease,3000));lease();
  let tk=0;timers.push(setInterval(()=>{if(isHost)hostTick();const st=state()?.status;if(st==='play'||st==='boom')drawFrame();else if(st==='lobby'&&++tk%4===0)draw()},250));
  view.room();draw();
}
async function leave(gone){
  const c=code;
  timers.forEach(clearInterval);timers=[];unsub.forEach(f=>f());unsub=[];
  try{await named?.leave()}catch(e){}named=null;
  if(c&&!gone&&S?.status==='lobby')try{await db.doc('rooms/'+c+'/players/'+me).delete()}catch(e){}
  code=null;S=H=null;isHost=false;players={};seen={};save('sn-room',null);
  view.home();
}

// ---------- host election ----------
async function lease(){
  const st=S||H;if(!st||!code)return;
  const member=st.P&&st.P[me];if(!member&&!isHost)return;
  if(st.status==='over'&&!isHost)return;
  try{
    const r=await LEASE().acquire({holder:me,ttlMs:9000});
    if(r.acquired&&!isHost){
      H=JSON.parse(JSON.stringify(S));isHost=true;H.host=me;
      if(H.status==='play'&&H.g){const t=now(),p0=Math.min(.85,fuseP(H.g,t)),rest=rnd(...TAKEOVER_FUSE);H.g.check=null;H.g.fuseAt=t+rest;H.g.fuse0=t-p0*rest/(1-p0);H.g.note={t:'host',at:now()}}
      if(H.status==='boom'&&H.g)H.g.nextAt=now()+1500;
      commit();
    }else if(!r.acquired&&isHost){isHost=false}
  }catch(e){}
}

// ---------- host engine ----------
let writing=false,dirty=false,busy=false,processed={};
function commit(){dirty=true;if(!writing)flush()}
async function flush(){
  writing=true;
  while(dirty&&isHost){dirty=false;H.ver=(H.ver||0)+1;H.act=now();const snap=JSON.parse(JSON.stringify(H));
    try{await R().set(snap)}catch(e){dirty=true;await new Promise(r=>setTimeout(r,800))}}
  writing=false;draw();
}
const alive=st=>st.order.filter(u=>st.P[u]&&!st.P[u].out);
function nextAfter(st,u){const a=alive(st);if(!a.length)return null;const ord=st.order;let i=ord.indexOf(u);
  for(let k=1;k<=ord.length;k++){const v=ord[(i+k)%ord.length];if(st.P[v]&&!st.P[v].out&&v!==u&&online(v))return v}
  for(let k=1;k<=ord.length;k++){const v=ord[(i+k)%ord.length];if(st.P[v]&&!st.P[v].out&&v!==u)return v}
  return a[0]}
function hostTick(){
  if(!isHost||!H)return;const t=now();
  if(H.status==='lobby'){
    const bots=H.order.filter(u=>isBot(u)&&H.P[u]);
    const list=Object.values(players).filter(p=>!isBot(p.uid)&&(p.uid===me||online(p.uid)||t-(p.at||0)<20000)).sort((a,b)=>(a.at||0)-(b.at||0)).slice(0,MAXP-bots.length);
    const P={};bots.forEach(u=>P[u]=H.P[u]);list.forEach(p=>P[p.uid]={...pv(),name:clean(p.name),av:NC.norm(p.av),at:p.at||t});
    const order=[...list.map(p=>({u:p.uid,at:p.at||t})),...bots.map(u=>({u,at:H.P[u].at}))].sort((a,b)=>a.at-b.at).map(x=>x.u);
    if(JSON.stringify(order)!==JSON.stringify(H.order)||order.some(u=>JSON.stringify([P[u].name,P[u].av])!==JSON.stringify([H.P[u]?.name,H.P[u]?.av]))){H.P=P;H.order=order;commit()}
    else if(t-H.act>60000)commit();
    return;
  }
  const g=H.g;if(!g)return;
  if(H.status==='boom'){if(t>=g.nextAt){
    // anyone not connected can't carry on: they forfeit before the next round
    const gone=alive(H).filter(u=>!online(u));if(gone.length&&alive(H).length-gone.length>=1){gone.forEach(u=>{H.P[u].out=true;H.P[u].hearts=0;H.P[u].place=alive(H).length+1})}
    alive(H).length<=1?finish():newRound(g.boom?.u)}return}
  if(H.status!=='play')return;
  if(t-(H.act||0)>4000)commit();
  // players gone for good forfeit, so nobody wins by leaving
  for(const u of alive(H)){if(online(u)){delete awaySince[u];continue}awaySince[u]=awaySince[u]||t;
    if(t-awaySince[u]>FORFEIT_MS){H.P[u].out=true;H.P[u].hearts=0;H.P[u].place=alive(H).length+1;g.note={t:'forfeit',u,at:t};if(g.holder===u){g.holder=nextAfter(H,u);g.turn++;g.turnAt=t}
      if(alive(H).length<=1){finish();return}commit()}}
  if(!g.check&&t>=g.fuseAt){boom();return}
  // holder gone: pass it on so the game keeps moving
  if(!online(g.holder)&&!g.check&&t-(g.turnAt||0)>AWAY_MS){const nx=nextAfter(H,g.holder);if(nx&&nx!==g.holder){g.note={t:'away',u:g.holder,at:t};g.holder=nx;g.turn++;g.turnAt=t;commit()}return}
  // computer players take their turn
  if(isBot(g.holder)){botTurn(g,t);return}
  // the holder's latest answer
  const p=players[g.holder],sub=p&&p.sub;
  if(!busy&&sub&&sub.turn===g.turn&&sub.n>(processed[g.holder+'#'+g.turn]||0)){processed[g.holder+'#'+g.turn]=sub.n;judge(g.holder,sub)}
}
// ---------- bots ----------
// Bots live in the room doc and are played by whoever is host, so they survive a host handover.
const BOT_NAMES=['Buckets','Swish','Glass','Dime','Brick','Hops','Splash','Rim','Boards','Handles','Sixth Man','Hang Time'];
const BOT_LVL=[{n:'Rookie',wait:[3500,9500],miss:.35,w:[8,3,1,.2]},{n:'Pro',wait:[2200,6500],miss:.18,w:[3,4,3,1]},{n:'Legend',wait:[1500,4500],miss:.08,w:[1,2,4,4]}];
let botPlan=null,botN=0,botLvl=1;
function addBot(lvl){
  if(!isHost||!H||H.status!=='lobby'||H.order.length>=MAXP)return;
  const taken=new Set(H.order.map(u=>H.P[u]?.name));const pool=BOT_NAMES.map(n=>'Bot '+n).filter(n=>!taken.has(n));
  const u='bot-'+Math.random().toString(36).slice(2,8),l=Math.max(0,Math.min(2,lvl|0));
  H.P[u]={...pv(),name:pool[Math.floor(Math.random()*pool.length)]||'Bot',av:NC.randomAv(H.order.map(u=>H.P[u]?.av?.k)),bot:true,lvl:l,at:now()};
  H.order=[...H.order,u];commit();
}
function kickBot(u){if(!isHost||!H||H.status!=='lobby'||!isBot(u))return;H.order=H.order.filter(x=>x!==u);delete H.P[u];commit()}
function botTurn(g,t){
  if(busy||g.check)return;
  const L=BOT_LVL[H.P[g.holder]?.lvl|0]||BOT_LVL[1];
  if(!botPlan||botPlan.turn!==g.turn||botPlan.u!==g.holder){botPlan={u:g.holder,turn:g.turn,at:t+rnd(...L.wait),tries:0};return}
  if(t<botPlan.at)return;
  const q=QI[g.qid],used=new Set(g.used.map(x=>x.k));
  botPlan.tries++;botPlan.at=t+rnd(1200,2600);
  const ans=botPick(q,used,L.w);
  if(!ans)return; // stumped: it just holds the ball
  let text;
  const said=g.used.length?g.used[Math.floor(Math.random()*g.used.length)]:null;
  if(botPlan.tries===1&&said&&Math.random()<L.miss){ // a human-looking slip: repeat something already said
    text=said.canon;
  }else{
    text=ans;
  }
  judge(g.holder,{turn:g.turn,n:++botN,text});
}
const clean=s=>String(s||'Player').replace(/[\u0000-\u001f]/g,'').trim().slice(0,16)||'Player';
function newRound(after){
  const q=pickQ(H);H.usedQ=[...(H.usedQ||[]),q.id];
  const a=alive(H);let holder=after&&H.P[after]&&!H.P[after].out?after:(after?nextAfter(H,after):a[Math.floor(Math.random()*a.length)]);
  H.status='play';const pg=H.g,t=now();
  const catLen=window.SN_TEST_CAT||CAT_MS;
  H.g={round:(pg?.round||0)+1,set:(pg?.set||0)+1,pops:0,qid:q.id,used:[],said:pg?.said||{},holder,turn:(pg?.turn||0)+1,turnAt:t,fuse0:t,fuseAt:t+rnd(...FUSE),catLen,catEnd:t+catLen,check:null,fb:null,note:null,boom:null,nextAt:0};
  commit();
}
// difficulty: Mixed ramps from mostly Easy to mostly Hard as rounds go on
const DIFFS={casual:'Casual',mix:'Mixed',E:'Easy',M:'Medium',H:'Hard'};
function pickQ(st){
  const used=st.usedQ||[],rd=(st.g?.set||0)+1,prev=st.g&&QI[st.g.qid];
  const forced=window.SN_TEST_Q&&window.SN_TEST_Q[rd-1];if(forced&&QI[forced])return QI[forced];
  const dv=st.diff||'casual';
  if(dv==='casual'){let pool=QS.filter(q=>q.casual&&!used.includes(q.id)&&(!prev||q.c!==prev.c));if(!pool.length)pool=QS.filter(q=>q.casual&&!used.includes(q.id));if(!pool.length)pool=QS.filter(q=>q.casual);return pool[Math.floor(Math.random()*pool.length)]}
  let d=dv!=='mix'?dv:null;
  if(!d){const w=rd<=2?[60,35,5]:rd<=5?[30,50,20]:[15,45,40];let r=Math.random()*100;d=r<w[0]?'E':r<w[0]+w[1]?'M':'H'}
  let pool=QS.filter(q=>q.d===d&&!used.includes(q.id)&&(!prev||q.c!==prev.c));
  if(!pool.length)pool=QS.filter(q=>q.d===d&&!used.includes(q.id));
  if(!pool.length)pool=QS.filter(q=>!used.includes(q.id));
  if(!pool.length)pool=QS;
  return pool[Math.floor(Math.random()*pool.length)];
}
function start(){
  if(!isHost||H.status!=='lobby')return;
  if(H.order.length<2){msg('You need at least 2 players.',1);return}
  H.order.forEach(u=>Object.assign(H.P[u],{hearts:START_HEARTS,score:0,meter:0,mc:[],out:false,ans:0,leg:0,place:0}));
  H.mid=code+'-'+now().toString(36);H.winner=null;H.g=null;H.usedQ=[];
  warmRef();newRound(null);
}
function warmRef(){ // the referee asks for consent once, from the host's click
  if(!sample||refOK!==null)return;
  sample.json('Reply with exactly this JSON and nothing else: {"ok":true}',{modelTier:'quick'}).then(()=>refOK=true,e=>{refOK=e?.code==='not_granted'?false:null});
}
let refOK=null;
async function judge(u,sub){
  const g=H.g,q=QI[g.qid],text=String(sub.text||'').replace(/[\u0000-\u001f]/g,'').trim().slice(0,40);
  const reject=m=>{g.fb={u,turn:g.turn,n:sub.n,ok:false,msg:m,text,at:now()};commit()};
  if(norm(text).length<2)return reject('Type a real answer.');
  let canon=null,tr=3,key=null;const usedK=new Set(g.used.map(x=>x.k));
  const r=resolve(q,text,usedK);
  if(r.ok){canon=r.name;tr=r.tier;key=r.key}
  else if(r.unknown&&q.fresh){
    // a brand-new player who isn't in our records yet: the ref checks, the fuse pauses (at most twice a turn)
    busy=true;const pause=(g.refN=(g.refTurn===g.turn?g.refN:0)+1)<=2;g.refTurn=g.turn;const left=g.fuseAt-now();
    if(pause){g.check={u,text,at:now()};commit()}
    const v=await ref(q,text);
    busy=false;if(!isHost||H.g!==g)return;
    if(pause){const pa=now()-(g.check?.at||now());g.check=null;g.fuseAt=now()+Math.max(1500,left);g.fuse0=(g.fuse0||g.turnAt)+pa;if(g.catEnd)g.catEnd+=pa}
    if(!v)return reject(r.msg);
    if(!v.valid)return reject(`"${text}" doesn't fit this prompt. Try again.`);
    // if the ref names someone we do know, our records decide
    const r2=resolve(q,v.canonical,usedK);
    if(r2.ok){canon=r2.name;tr=r2.tier;key=r2.key}
    else if(!r2.unknown)return reject(r2.msg);
    else{canon=v.canonical;tr=tierFor(v.fame);key='x:'+window.SNCats.same(canon)}
  }else return reject(r.msg);
  if(g.used.some(x=>x.k===key))return reject(`${canon} was already said. Try another.`);
  const T=TIERS[tr],P=H.P[u];
  P.score+=T.pts;P.ans++;if(tr===3)P.leg++;P.meter+=T.m;P.mc=[...(P.mc||[]),...Array(T.m).fill(tr)];
  let bonus=false;if(P.meter>=METER){P.meter-=METER;P.mc=P.mc.slice(METER);if(P.hearts<MAX_HEARTS){P.hearts++;bonus=true}}
  const ans={u,canon,k:key,tier:tr,pts:T.pts,bonus,at:now()};g.used.push(ans);
  // each player's latest answer outlives the category, so a pop or a category change never wipes it off the court
  g.said={...(g.said||{}),[u]:{...ans,qid:g.qid,turn:g.turn}};
  g.fb={u,turn:g.turn,n:sub.n,ok:true,at:now()};
  // once a category has gone around the room for a while (no visible clock), the next player gets a new one; the fuse keeps burning
  const tt=now(),cq=QI[g.qid],cleft=cq?cq.size-g.used.filter(x=>!String(x.k).startsWith('x:')).length:99;
  if((g.catEnd&&tt>=g.catEnd)||cleft<Math.max(6,alive(H).length*2)){const nq=pickQ(H);H.usedQ=[...(H.usedQ||[]),nq.id];
    Object.assign(g,{qid:nq.id,used:[],set:(g.set||0)+1,catEnd:tt+(window.SN_TEST_CAT||CAT_MS),note:{t:'newcat',at:tt}})}
  // the fuse keeps burning through passes; whoever gets the ball always has the room's minimum time (8 seconds by default)
  const PASS_FLOOR=(H.minT||8)*1000;if(g.fuseAt-tt<PASS_FLOOR){const p=Math.min(.996,fuseP(g,tt));g.fuseAt=tt+PASS_FLOOR;g.fuse0=tt-p*PASS_FLOOR/(1-p)}
  g.holder=nextAfter(H,u)||u;g.turn++;g.turnAt=now();
  commit();
}
async function ref(q,text){
  const key=q.id+'__'+slug(text);
  try{const c=await db.doc('verdicts/'+key).get();if(c.exists){const v=c.data();if(typeof v.valid==='boolean'&&typeof v.canonical==='string')return v}}catch(e){}
  if(!sample||refOK===false)return null;
  const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),15000);
  try{
    const v=await sample.json(q.kind==='w'?`You are the referee for a basketball trivia party game. Today's date is ${new Date().toDateString()}.
Prompt: "${q.q}"
A player typed: "${text}"
Decide whether the typed text is a real, correct answer to this prompt that basketball fans would recognize. Be forgiving of misspellings and common alternate names, as long as it clearly means one real thing. Say false for anything wrong, made up, too vague, a joke, an answer to a different prompt, or anything you are not confident is correct.
Reply with only JSON: {"valid": true or false, "canonical": "the standard name of the answer, or empty", "fame": a whole number 1 to 10 where 10 means nearly every fan would name it first and 1 means very obscure}`:`You are the referee for an NBA trivia game. Today's date is ${new Date().toDateString()}.
Prompt: "${q.q}"
A player typed: "${text}"
Decide whether the typed text names one specific person or team that correctly answers the prompt, using real NBA records. Be forgiving of misspellings, missing first names and well-known nicknames, as long as it clearly points to one answer. Say false for anything wrong, made up, not NBA, a joke, or anything you are not confident is correct.
Reply with only JSON: {"valid": true or false, "canonical": "the full official name of the person or team, or empty", "fame": a whole number 1 to 10 where 10 means nearly every fan would name it first for this prompt and 1 means very obscure}`,{signal:ac.signal,modelTier:'default'});
    if(!v||typeof v.valid!=='boolean')return null;
    const out={valid:v.valid,canonical:String(v.canonical||text).slice(0,60),fame:Math.max(1,Math.min(10,Math.round(+v.fame)||5))};
    if(!out.canonical.trim())out.valid=false;
    db.doc('verdicts/'+key).set({...out,q:q.id,text,at:now()}).catch(()=>{});
    refOK=true;return out;
  }catch(e){if(e?.code==='not_granted')refOK=false;return null}finally{clearTimeout(tm)}
}
function boom(){
  const g=H.g,u=g.holder,P=H.P[u];
  P.hearts=Math.max(0,P.hearts-1);
  const out=P.hearts<=0;if(out){P.out=true;P.place=alive(H).length+1}
  g.boom={u,at:now(),out};g.nextAt=now()+BOOM_PAUSE;H.status='boom';
  commit();
}
function finish(){
  const a=alive(H);const w=a[0]||H.order.slice().sort((x,y)=>H.P[y].score-H.P[x].score)[0];
  if(a[0])H.P[a[0]].place=1;
  H.status='over';H.winner=w;H.g.nextAt=0;commit();
  const res=H.order.map(u=>({uid:u,name:H.P[u].name,score:H.P[u].score,place:H.P[u].place||1,answers:H.P[u].ans,legendary:H.P[u].leg,bot:!!H.P[u].bot}));
  db.doc('matches/'+H.mid).set({code,at:now(),rounds:H.g.round,winner:w,players:res}).catch(()=>{});
}
function again(){if(!isHost)return;H.status='lobby';H.g=null;H.winner=null;H.mid=null;H.order.forEach(u=>Object.assign(H.P[u],pv(),{name:H.P[u].name,av:H.P[u].av,at:H.P[u].at}));commit()}
async function recordStats(st){
  if(!st.mid||statsDone.includes(st.mid)||!st.P[me])return;
  statsDone=[...statsDone.slice(-40),st.mid];save('sn-stats-done',statsDone);
  const P=st.P[me];
  try{const r=db.doc('stats/'+me),s=await r.get(),o=s.exists?{...s.data()}:{games:0,wins:0,points:0,answers:0,legendary:0,best:0};
    o.games++;if(st.winner===me)o.wins++;o.points+=P.score;o.answers+=P.ans;o.legendary+=P.leg;o.best=Math.max(o.best||0,P.score);o.name=P.name;o.av=P.av;o.at=now();
    await r.set(o)}catch(e){}
}

// ---------- player actions ----------
async function submit(text){
  const st=state();if(!st||st.status!=='play')return;
  if(st.g.holder!==me){if(text.trim()){const i=$('snin');shake(i);setTurnMsg('Not your turn yet. Your answer stays in the box until you get the ball.')}return}
  text=text.trim().slice(0,40);if(!text)return;$('snin').value='';
  subN++;myTurnSent={turn:st.g.turn,n:subN,text};
  setTurnMsg('Checking '+text+'...');
  try{await PD(me).set({uid:me,...pp(),at:st.P[me]?.at||now(),sub:{turn:st.g.turn,n:subN,text,at:now()}})}catch(e){setTurnMsg('Could not send. Try again.',1)}
}

// ---------- rendering ----------
// Pixel art: each sprite is a grid of letters, drawn as crisp SVG rects (runs merged per row).
function pix(rows,pal,cls=''){
  const w=rows[0].length,h=rows.length;let r='';
  rows.forEach((row,y)=>{for(let x=0;x<w;){const ch=row[x];let e=x+1;while(e<w&&row[e]===ch)e++;if(pal[ch])r+=`<rect x="${x}" y="${y}" width="${e-x}" height="1" fill="${pal[ch]}"/>`;x=e}});
  return `<svg viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" class="${cls}" aria-hidden="true">${r}</svg>`}
const heart=NC.heart;
// full-body vector characters with their wardrobe
const sprite=(av,cls='spr')=>NC.avatar(av,cls);
const jersey=(av,size)=>sprite(av);
const avCol=av=>NC.COLORS[NC.norm(av).c][1];
const NOVA=NC.ball(0);
// floating holographic streetball court with asteroid bleachers around it
const COURT=(()=>{let rocks='';for(let i=0;i<14;i++){const a=i/14*Math.PI*2+.22,R=232+(i%3)*9,x=250+Math.cos(a)*R,y=250+Math.sin(a)*R*.97,r=13+(i*7%9);
  const crowd=Array.from({length:3},(_,j)=>`<circle cx="${(x-8+j*8).toFixed(0)}" cy="${(y-r+2).toFixed(0)}" r="3.4" fill="${['#00F0FF','#FF007A','#FFD700','#FF5500'][(i+j)%4]}"/>`).join('');
  rocks+=`<g class="rock" style="--d:${(i%5)*.6}s"><path d="M${x-r} ${y} L${x-r*.6} ${y-r*.8} L${x+r*.3} ${y-r} L${x+r} ${y-r*.3} L${x+r*.8} ${y+r*.6} L${x-r*.2} ${y+r*.9} Z" fill="#2A2350" stroke="#070818" stroke-width="3.5" stroke-linejoin="round"/><path d="M${x-r*.5} ${y-r*.6} L${x+r*.2} ${y-r*.75} L${x} ${y-r*.3} Z" fill="#4A3F84"/>${crowd}</g>`}
  return `<svg class="holo-court" viewBox="0 0 500 500" aria-hidden="true">
<defs><radialGradient id="hcf" cx="50%" cy="42%"><stop offset="0" stop-color="#00F0FF" stop-opacity=".30"/><stop offset=".7" stop-color="#3B3FD8" stop-opacity=".22"/><stop offset="1" stop-color="#FF007A" stop-opacity=".18"/></radialGradient>
<pattern id="hcg" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#00F0FF" stroke-opacity=".14" stroke-width="1"/></pattern><clipPath id="hcc"><circle cx="250" cy="250" r="168"/></clipPath>
<filter id="hcn" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
<g class="bleach">${rocks}</g>
<ellipse cx="250" cy="438" rx="150" ry="18" fill="#00F0FF" opacity=".14" class="hover-glow"/>
<circle cx="250" cy="258" r="176" fill="#070818"/>
<circle cx="250" cy="250" r="172" fill="#0B0E26" stroke="#070818" stroke-width="8"/>
<circle cx="250" cy="250" r="168" fill="url(#hcf)"/><circle cx="250" cy="250" r="168" fill="url(#hcg)"/>
<g clip-path="url(#hcc)" fill="none" stroke="#00F0FF" stroke-width="4" filter="url(#hcn)" class="lines">
<path d="M82 250H418"/><circle cx="250" cy="250" r="44"/><circle cx="250" cy="250" r="14" fill="#00F0FF" fill-opacity=".35"/>
<path d="M206 82V150H294V82" stroke="#FF007A"/><path d="M206 418V350H294V418" stroke="#FF007A"/>
<path d="M150 82V110A100 100 0 0 0 350 110V82"/><path d="M150 418V390A100 100 0 0 1 350 390V418"/>
<circle cx="250" cy="150" r="24" stroke-dasharray="7 7"/><circle cx="250" cy="350" r="24" stroke-dasharray="7 7"/></g>
<circle cx="250" cy="250" r="168" fill="none" stroke="#FF007A" stroke-width="4" filter="url(#hcn)"/>
<circle cx="250" cy="250" r="176" fill="none" stroke="#00F0FF" stroke-opacity=".5" stroke-width="2" stroke-dasharray="3 9" class="spinring"/>
</svg>`})();
// trading card for a player
function tcard(p,{badge='',bc='',no='',foot='',kick=''}={}){return `${kick}<div class="ph" style="--c:${avCol(p?.av)}">${badge?`<span class="badge ${bc}">${badge}</span>`:''}${no?`<span class="no">${no}</span>`:''}${sprite(p?.av)}</div><b class="nm">${esc(p?.name||'Player')}</b><div class="ft">${foot}</div>`}

function draw(){
  if(!$('snroom'))return;const st=state();if(!st)return;
  $('sncode').textContent=st.code;
  $('snpub').textContent=st.pub?'Public room':'Private room';
  const lobby=st.status==='lobby';
  $('snlobby').hidden=!lobby;$('sngame').hidden=lobby;
  $('sngame').classList.toggle('full',!lobby);document.body.classList.toggle('sn-full',!lobby);if(!lobby)fitVV();
  if(lobby)drawLobby(st);else drawGame(st);
  if(st.status==='over')recordStats(st);
}
function drawLobby(st){
  const ids=st.order||[];
  $('snslots').innerHTML=Array.from({length:MAXP},(_,i)=>{const u=ids[i],p=u&&st.P[u];
    if(!p)return `<li class="slot empty"><span>Open seat</span></li>`;
    const bot=isBot(u);
    return `<li class="slot tcard${online(u)?'':' away'}">${tcard(p,{badge:u===st.host?'Host':bot?'Bot':'',bc:bot?'bot':'',no:'#'+(i+1),kick:bot&&isHost?`<button type="button" class="kick" data-kick="${u}" aria-label="Remove ${esc(p.name)}">×</button>`:'',foot:`<span>${u===me?'You':bot?(BOT_LVL[p.lvl|0]||BOT_LVL[1]).n:NC.CHARS[NC.norm(p.av).k].n}</span><span>${online(u)?'Ready':'Reconnecting'}</span>`})}</li>`}).join('');
  const amHost=isHost;
  if(ids.length>lastJoin&&lastJoin)SFX.play('join');lastJoin=ids.length;
  $('snbots').hidden=!amHost;$('snaddbot').disabled=ids.length>=MAXP;
  const dv=st.diff||'casual';$('sndiff').querySelectorAll('button').forEach(b=>{b.classList.toggle('on',b.dataset.d===dv);b.setAttribute('aria-pressed',b.dataset.d===dv);b.disabled=!amHost});
  $('sndiffnote').textContent=dv==='casual'?`Basketball basics and huge lists (${QS.filter(q=>q.casual).length} categories). Great for new fans.`:dv==='mix'?'Everything, starting easy and getting harder.':`${QS.filter(q=>q.d===dv).length} ${DIFFS[dv].toLowerCase()} categories.`;
  $('snstart').hidden=!amHost;$('snstart').disabled=ids.length<2;
  $('snwait').textContent=amHost?(ids.length<2?'Waiting for at least one more player. Share the code.':`${ids.length} players ready. Start when everyone's in.`):`Waiting for ${esc(st.P[st.host]?.name||'the host')} to start.`;
  const skv=st.skin|0;$('snskin').querySelectorAll('button').forEach(b=>{b.classList.toggle('on',+b.dataset.k===skv);b.setAttribute('aria-pressed',+b.dataset.k===skv);b.disabled=!amHost});$('snskinnote').textContent=amHost?'Host picks the ball.':`Host picked ${NC.BALLS[skv].n}.`;
  $('snminrow').hidden=!amHost||!!st.pub;const mv=st.minT||8;$('snmin').querySelectorAll('button').forEach(b=>{b.classList.toggle('on',+b.dataset.k===mv);b.setAttribute('aria-pressed',+b.dataset.k===mv)});
  $('sntoggle').hidden=!amHost;$('sntoggle').textContent=st.pub?'Make private':'Make public';
  if(!st.P[me]&&ids.length>=MAXP)msg('This room is full. You can watch.',1);
}
function seatPos(i,n){const a=(i/n)*Math.PI*2-Math.PI/2;const c=n>=6;return{x:50+(c?43:40)*Math.cos(a),y:50+(c?44:38)*Math.sin(a)}}
// the ring by your hearts: one segment per rarity point, in the color of the answer that earned it
function ring(mc){const w=360/METER;return`conic-gradient(${Array.from({length:METER},(_,i)=>`${mc[i]!=null?TIERS[mc[i]].c:'#2a2d63'} ${i*w+4}deg ${(i+1)*w-4}deg,#0b0c2a ${(i+1)*w-4}deg ${(i+1)*w+4}deg`).join(',').replace(/^/,'#0b0c2a 0deg 4deg,')})`}
function drawGame(st){
  const g=st.g;if(!g)return;const q=QI[g.qid];
  $('sncat').innerHTML=`<span class="dtag d${q.d}">${q.diff}</span> ${esc(q.c)}`;
  if(swapQ!==g.qid){if(swapQ&&st.status==='play'){const h=$('snq');h.classList.remove('swap');void h.offsetWidth;h.classList.add('swap');SFX.play('go')}swapQ=g.qid}
  const al=st.order.filter(u=>st.P[u]&&!st.P[u].out).length;$('snhcode').textContent=st.code;$('snhround').innerHTML=st.status==='over'?'<b>Final</b>':`<small>Category</small><b>${g.set||g.round}</b>`;
  $('snhstate').textContent=st.status==='boom'?'Boom!':'Alive';$('snhalive').textContent=`${al}/${st.order.length}`;
  const mp=st.P[me],lv=$('snlives'),ls=(g.said||{})[me],full=!!(ls&&ls.bonus&&hnow()-ls.at<1800),lsig=mp?JSON.stringify([mp.hearts,mp.mc,mp.out,ls?.at,full]):'x';
  if(lv.dataset.sig!==lsig){lv.dataset.sig=lsig;lv.style.background=ring(full?Array(METER).fill(ls.tier):mp?.mc||[]);lv.classList.toggle('out',!mp||mp.out);lv.classList.toggle('full',full);if(full)setTimeout(drawFrame,1900);
    const tg=ls&&mp&&!mp.out?`<span class="rt" style="--c:${TIERS[ls.tier].c}">${TIERS[ls.tier].n}</span>`:'';
    lv.setAttribute('aria-label',mp&&!mp.out?`${mp.hearts} hearts. Rarity meter ${mp.meter} of ${METER}.${ls?` Last answer: ${TIERS[ls.tier].n}.`:''}`:'Out');
    lv.innerHTML=(mp&&!mp.out?`${heart(true)}<b>${mp.hearts}</b>`:'<b class="o">Out</b>')+tg}
  $('snq').textContent=q.q;
  $('snpool').textContent=`${q.size} possible answers`;
  // seats
  const ar=$('snarena'),ids=st.order;
  ids.forEach((u,i)=>{let el=ar.querySelector(`[data-u="${u}"]`);const p=st.P[u],pos=seatPos(i,ids.length);
    if(!el){el=document.createElement('div');el.className='seat';el.dataset.u=u;ar.appendChild(el)}
    el.style.left=pos.x+'%';el.style.top=pos.y+'%';
    el.classList.toggle('hold',g.holder===u&&st.status!=='over');el.classList.toggle('out',!!p.out);el.classList.toggle('me',u===me);el.classList.toggle('away',!online(u));
    const sig=JSON.stringify([p.name,p.av,p.hearts,p.out,p.score,online(u)]);
    if(el.dataset.sig!==sig){el.dataset.sig=sig;
      el.innerHTML=`<div class="av">${sprite(p.av)}</div><b${p.name.length>11?' class="ln"':''}>${esc(p.name)}</b><span class="hearts">${Array.from({length:Math.max(p.hearts,START_HEARTS)},(_,k)=>heart(k<p.hearts,k>=START_HEARTS)).join('')}</span><small>${p.out?'Out':p.score+' pts'}${online(u)?'':' · away'}</small>`}});
  ar.querySelectorAll('.seat').forEach(el=>{if(!ids.includes(el.dataset.u))el.remove()});
  drawBubbles(st,ids);
  // ball
  const hi=ids.indexOf(g.boom&&st.status==='boom'?g.boom.u:g.holder),hp=seatPos(Math.max(0,hi),ids.length),nova=$('snnova');
  const sk=String(st.skin|0);if(nova.dataset.skin!==sk){nova.dataset.skin=sk;nova.querySelector('.nbody').innerHTML=NC.ball(st.skin|0)}
  const lean=st.status==='play'?.13:0,bx=50+(hp.x-50)*lean,by=50+(hp.y-50)*lean;
  nova.style.left=bx+'%';nova.style.top=by+'%';nova.classList.toggle('gone',st.status==='boom'||st.status==='over');
  if(st.status==='play'&&lastRound!==g.round){lastRound=g.round;nova.classList.remove('spawn','pass');void nova.offsetWidth;nova.classList.add('spawn')}
  if(st.status==='play'&&!fuseRaf)fuseRaf=requestAnimationFrame(fuseLoop);
  // passes and booms
  Object.values(g.said||{}).filter(a=>seenSaid[a.u]!==a.at).sort((a,b)=>a.at-b.at).forEach(a=>{seenSaid[a.u]=a.at;if(hnow()-a.at<6000)floatTag(a,st)});
  if(g.boom&&g.boom.at!==lastBoom){lastBoom=g.boom.at;if(hnow()-g.boom.at<6000)explode(g.boom,st)}
  // chips
  const chs=g.used.length?g.used.slice().reverse().map(a=>`<li style="--c:${TIERS[a.tier].c}"><b>${esc(a.canon)}</b><span>${TIERS[a.tier].n} · +${a.pts}${a.bonus?' · bonus heart':''} · ${esc(st.P[a.u]?.name||'')}</span></li>`).join(''):'<li class="none">No answers yet this category.</li>',chEl=$('snchips');if(chEl.dataset.sig!==chs){chEl.dataset.sig=chs;chEl.innerHTML=chs}
  // turn box
  const mine=g.holder===me&&st.status==='play',inp=$('snin'),btn=$('snsend');
  if(mine&&turnSnd!==g.turn){turnSnd=g.turn;SFX.play('turn')}
  if(mine&&st.status==='play'&&now()-fuseSnd>420-250*fuseP(g,hnow())){fuseSnd=now();SFX.play('fuse')}
  if(st.status==='play'&&lastStatus==='boom')SFX.play('go');lastStatus=st.status;
  if(lastQ!==g.qid){lastQ=g.qid;inp.value=''}
  const canType=st.status==='play'&&st.P[me]&&!st.P[me].out;
  inp.disabled=!canType;btn.disabled=!mine;inp.placeholder=mine?'Name an answer':'Get an answer ready';
  $('snturn').classList.toggle('mine',mine);
  if(st.status==='play'){
    if(g.check)setTurnMsg(`The ref is checking "${g.check.text}". Fuse paused.`);
    else if(mine&&myTurnSent&&myTurnSent.turn===g.turn&&!(g.fb&&g.fb.n===myTurnSent.n))setTurnMsg('Checking '+myTurnSent.text+'...');
    else if(mine){
      const fb=g.fb&&g.fb.u===me&&g.fb.turn===g.turn&&myTurnSent&&g.fb.n===myTurnSent.n&&!g.fb.ok?g.fb:null;
      if(fb){setTurnMsg(fb.msg,1);if(inp.dataset.fb!==String(fb.at)){inp.dataset.fb=fb.at;inp.value='';shake(inp);SFX.play(/already/.test(fb.msg)?'dupe':'wrong')}}
      else if(!(myTurnSent&&myTurnSent.turn===g.turn))setTurnMsg(inp.value.trim()?'Your answer is loaded. Hit Send.':(g.note&&g.note.t==='newcat'&&hnow()-g.note.at<4000?'New category! ':'')+'Name an answer to pass the ball.');
      if(document.activeElement!==inp&&lastHolder!==g.holder)inp.focus({preventScroll:true});
    }else{
      const away=g.note&&g.note.t==='newcat'&&hnow()-g.note.at<4000?'New category! ':g.note&&hnow()-g.note.at<5000&&(g.note.t==='away'||g.note.t==='forfeit')?`${st.P[g.note.u]?.name} ${g.note.t==='away'?'dropped out, so it moved on':'left the game'}. `:'';
      const who=st.P[g.holder]?.name||'Someone',v=inp.value.trim();let tail='',bad=0;
      if(canType&&v){const k=v+'|'+g.used.length;if(prepMemo.k!==k){prepMemo.k=k;const r=resolve(q,v,new Set(g.used.map(x=>x.k)));prepMemo.dup=!r.ok&&/already/i.test(r.msg||'')}
        if(prepMemo.dup){tail=` "${v}" was already said.`;bad=1}else tail=' Your answer is ready.'}
      else if(canType)tail=' Type now to get ready.';
      setTurnMsg(`${away}${who} is up.${tail}`,bad)}
    $('snturnlbl').textContent=mine?'Your turn':'';
  }else if(st.status==='boom'){
    const v=st.P[g.boom.u];setTurnMsg((g.boom.out?`${v.name} is out! `:`${v.name} loses a heart. `)+'New category coming...');$('snturnlbl').textContent='Boom!';
  }
  lastHolder=g.holder;
  drawCount(st);
  // board
  const rows=ids.slice().sort((a,b)=>(st.P[a].out-st.P[b].out)||(st.P[b].score-st.P[a].score));
  drawBoard(rows,st);
  // over
  const ov=$('snover');ov.hidden=st.status!=='over';
  if(st.status==='over'&&endSnd!==st.mid){endSnd=st.mid;SFX.play(st.winner===me?'win':'lose')}
  if(st.status==='over'){
    const w=st.P[st.winner];const pod=ids.slice().sort((a,b)=>(st.P[a].place||9)-(st.P[b].place||9)||st.P[b].score-st.P[a].score);
    $('snwin').innerHTML=`<div class="tcard">${tcard(w,{badge:'Winner',foot:`<span>${w?.score||0} pts</span><span>${w?.ans||0} ${w?.ans===1?'answer':'answers'}</span>`})}<span class="mvp">MVP</span></div><h2>${esc(w?.name||'Nobody')} wins!</h2><p>Last one standing with ${w?.score||0} points.</p>
<ol class="final">${pod.map((u,i)=>`<li><b>${i+1}. ${esc(st.P[u].name)}</b><span>${st.P[u].score} pts · ${st.P[u].ans} ${st.P[u].ans===1?'answer':'answers'}${st.P[u].leg?` · ${st.P[u].leg} legendary`:''}</span></li>`).join('')}</ol>`;
    $('snagain').hidden=!isHost;
  }
}
function drawBoard(rows,st){
  const ol=$('snboard'),old={};[...ol.children].forEach(li=>{if(li.dataset.u)old[li.dataset.u]=li.getBoundingClientRect().top;else li.remove()});
  rows.forEach((u,i)=>{const p=st.P[u];let li=ol.querySelector(`li[data-u="${u}"]`);
    if(!li){li=document.createElement('li');li.dataset.u=u}
    li.className=(p.out?'out':'')+(u===me?' me':'');
    const sig=JSON.stringify([i,p.name,p.av,p.hearts,p.score,p.meter]);
    if(li.dataset.sig!==sig){const prev=li.dataset.pts;li.dataset.sig=sig;li.dataset.pts=p.score;
      li.innerHTML=`<span class="rk">${i+1}</span>${sprite(p.av,'mini')}<b>${esc(p.name)}</b><span class="hearts sm">${Array.from({length:p.hearts},()=>heart(true)).join('')||'Out'}</span><span class="pts${prev!=null&&+prev!==p.score?' bump':''}">${p.score}</span><span class="meter" title="Rarity meter: ${p.meter} of ${METER} toward a bonus heart">${Array.from({length:METER},(_,k)=>`<i style="background:${p.mc?.[k]!=null?TIERS[p.mc[k]].c:'#2a2d63'}"></i>`).join('')}</span>`}
    if(ol.children[i]!==li)ol.insertBefore(li,ol.children[i]||null)});
  [...ol.children].forEach(li=>{if(!rows.includes(li.dataset.u)){li.remove();return}const o=old[li.dataset.u];if(o==null)return;const d=o-li.getBoundingClientRect().top;
    if(d){li.style.transition='none';li.style.transform=`translateY(${d}px)`;void li.offsetWidth;li.style.transition='';li.style.transform=''}});
}
// answer bubbles over each player's avatar, so nobody has to scroll to see what was said
let wardT=0,swapQ=null,lastQ=null,lastRound=null,prepMemo={},fuseRaf=0,fz={last:0},fuseSnd=0,turnSnd=null,lastStatus=null,lastJoin=0,endSnd=null;
function drawBubbles(st,ids){
  const ar=$('snarena'),g=st.g,t=hnow();
  ar.classList.toggle('crowd',ids.length>=6);
  ids.forEach((u,i)=>{let b=ar.querySelector(`.bub[data-u="${u}"]`);const pos=seatPos(i,ids.length);
    if(!b){b=document.createElement('div');b.className='bub';b.dataset.u=u;b.setAttribute('aria-live','polite');ar.appendChild(b)}
    b.style.left=pos.x+'%';b.style.top=pos.y+'%';b.classList.toggle('sl',pos.x<30);b.classList.toggle('rgt',pos.x>70);b.classList.toggle('dn',pos.y>85);
    const last=(g.said||{})[u],old=last&&last.qid!==g.qid;b.classList.toggle('old',!!old);let html='',kind='';
    if(st.status==='play'&&g.check&&g.check.u===u){kind='chk';html=`<b>${esc(g.check.text)}?</b><small>Ref checking</small>`}
    else if(st.status==='play'&&g.fb&&g.fb.u===u&&!g.fb.ok&&g.fb.turn===g.turn&&t-g.fb.at<3500&&g.fb.text){kind='no';html=`<b><s>${esc(g.fb.text)}</s></b><small>${/already/.test(g.fb.msg)?'Already said':'Not it'}</small>`}
    else if(st.status==='play'&&g.holder===u){kind='think';html=`<span class="dots"><i></i><i></i><i></i></span>${last?`<small style="--c:${TIERS[last.tier].c}">Last: ${esc(last.canon)}</small>`:''}`}
    else if(last){const T=TIERS[last.tier];kind='ok';html=`<b>${esc(last.canon)}</b><small style="--c:${T.c}">${T.n} +${last.pts}</small>`}
    const sig=kind+html;if(b.dataset.sig!==sig){b.dataset.sig=sig;b.className='bub '+kind+(pos.x<30?' sl':'')+(pos.x>70?' rgt':'')+(pos.y>85?' dn':'')+(old?' old':'');b.innerHTML=html;b.hidden=!html;
      if(html&&kind!=='think'){b.classList.remove('pop');void b.offsetWidth;b.classList.add('pop')}
      if(last&&kind==='ok')b.style.setProperty('--c',TIERS[last.tier].c);else b.style.removeProperty('--c')}});
  ar.querySelectorAll('.bub').forEach(b=>{if(!ids.includes(b.dataset.u))b.remove()});
}
function drawCount(st){
  const ar=$('snarena');let c=ar.querySelector('.count');const g=st.g;
  const left=st.status==='boom'&&g?.boom?g.nextAt-hnow():0,n=Math.ceil(left/1000);
  if(left>0&&left<=2000&&n>=1){if(!c){c=document.createElement('div');c.className='count';ar.appendChild(c)}
    if(c.dataset.n!==String(n)){c.dataset.n=n;c.innerHTML=`<b>${n}</b><small>Next round</small>`;SFX.play('count',{n})}}
  else c?.remove();
}
function drawFrame(){const st=state();if(st&&st.status!=='lobby')drawGame(st)}
function setTurnMsg(t,err){const m=$('snturnmsg');if(m&&m.textContent!==t){m.textContent=t}if(m)m.classList.toggle('err',!!err)}
function shake(el){el.classList.remove('shake');void el.offsetWidth;el.classList.add('shake')}
function seatEl(u){return $('snarena').querySelector(`[data-u="${u}"]`)}
function floatTag(a,st){
  const el=seatEl(a.u);if(!el)return;const T=TIERS[a.tier],f=document.createElement('div');f.className='ftag';f.style.cssText=`left:${Math.max(26,Math.min(74,parseFloat(el.style.left)))}%;top:${el.style.top};--c:${T.c}`;
  f.dataset.t=a.tier;f.textContent=`+${a.pts}${a.bonus?' +1 heart':''}`;$('snarena').appendChild(f);setTimeout(()=>f.remove(),1900);
  if(a.tier>=2)reveal(a,st,T);
  SFX.play(a.tier>=3?'legend':a.tier>=2?'rare':'correct',{tier:a.tier});setTimeout(()=>SFX.play('pass'),a.tier>=2?420:180);if(a.bonus)setTimeout(()=>SFX.play('bonus'),a.tier>=2?900:450);
  if(a.u===me){const tb=$('snturn'),sp=document.createElement('span');sp.className='stamp';sp.style.setProperty('--c',T.c);sp.textContent=a.tier>=3?'Legendary!':a.tier>=2?'Clutch!':a.tier>=1?'Nice!':'Good';
    tb.classList.remove('good');void tb.offsetWidth;tb.classList.add('good');tb.appendChild(sp);setTimeout(()=>sp.remove(),950)}
  const n=$('snnova');n.classList.remove('pass');void n.offsetWidth;n.classList.add('pass');
}
// rare and legendary answers get their moment: a burst from the middle of the court with the answer in lights
function reveal(a,st,T){
  const ar=$('snarena');ar.querySelectorAll('.rev').forEach(e=>e.remove());
  const leg=a.tier>=3,who=st.P[a.u]?.name||'',r=document.createElement('div');r.className='rev'+(leg?' leg':'');r.style.setProperty('--c',T.c);r.setAttribute('aria-hidden','true');
  const bits=Array.from({length:leg?30:16},(_,i)=>{const an=i/(leg?30:16)*Math.PI*2+Math.random()*.3,d=(leg?110:80)+Math.random()*(leg?120:70);
    return `<i class="spk${leg&&i%2?' cf':''}" style="--dx:${(Math.cos(an)*d).toFixed(0)}px;--dy:${(Math.sin(an)*d).toFixed(0)}px;--r:${(Math.random()*540-270).toFixed(0)}deg;--d:${(Math.random()*.15).toFixed(2)}s;background:${leg&&i%2?['#d9a23a','#f2661c','#f6efdd','#4a7bd0'][i%4]:T.c}"></i>`}).join('');
  r.innerHTML=`<i class="rays"></i><i class="halo"></i>${bits}<div class="rcard"><p class="rt">${leg?'Legendary':'Rare'}</p><p class="rn">${esc(a.canon)}</p><p class="rs">${esc(who)} +${a.pts}${leg?' · deep cut':''}</p></div>`;
  ar.appendChild(r);if(leg){ar.classList.remove('glint');void ar.offsetWidth;ar.classList.add('glint')}
  setTimeout(()=>r.remove(),leg?2300:1700);
}
// the ball swells as the hidden fuse burns: slow breathing early, faster pulses and shaking later, red glow at the end
const RM=matchMedia('(prefers-reduced-motion: reduce)');
function fuseLoop(ts){
  fuseRaf=0;const st=state(),n=$('snnova');if(!n||!st||!st.g||st.status!=='play'){fz.last=0;return}
  const body=n.firstElementChild.nextElementSibling,glow=n.firstElementChild;
  const dt=fz.last?Math.min(.1,(ts-fz.last)/1000):0;fz.last=ts;
  const p=fuseP(st.g,hnow()),still=RM.matches;
  const hz=.7+4.8*p*p*p,amp=still?0:.018+.05*p*p;fz.ph=((fz.ph||0)+dt*hz)%1;
  const beat=Math.pow(Math.max(0,Math.sin(fz.ph*Math.PI*2)),3);
  const size=1+.62*Math.pow(p,1.25),sc=size*(1+amp*beat);
  const quake=still?0:Math.pow(Math.max(0,(p-.38)/.62),2)*(p>.86?9:6);
  const sx=quake*(Math.sin(ts*.061)+Math.sin(ts*.137))/2,sy=quake*(Math.sin(ts*.083)+Math.sin(ts*.119))/2,rot=quake*.7*Math.sin(ts*.047);
  body.style.transform=`translate(${sx.toFixed(2)}px,${sy.toFixed(2)}px) rotate(${rot.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
  const heat=Math.max(0,Math.min(1,(p-.55)/.35));
  glow.style.transform=`scale(${(size*(1.05+.25*heat+.12*beat*heat)).toFixed(3)})`;glow.style.opacity=(heat*(.55+.45*beat)).toFixed(3);
  n.style.setProperty('--p',p.toFixed(3));
  fz.ang=((fz.ang||0)+dt*(still?0:40+620*p*p))%360;const sp=n.querySelector('.bspin');if(sp)sp.setAttribute('transform',`rotate(${fz.ang.toFixed(1)})`);
  const stage=p<.4?'calm':p<.7?'build':p<.86?'tense':'crit';if(n.dataset.stage!==stage)n.dataset.stage=stage;
  fuseRaf=requestAnimationFrame(fuseLoop);
}
function explode(b,st){
  const n=$('snnova'),ar=$('snarena'),el=seatEl(b.u);
  const fx=document.createElement('div');fx.className='boom';fx.style.left=n.style.left||'50%';fx.style.top=n.style.top||'50%';
  const panel=(i)=>`linear-gradient(${i*37%180}deg,transparent 44%,#000 44% 56%,transparent 56%),${i%3?'#1A1024':'#2C1A3C'}`;
  fx.innerHTML='<i class="burst"></i><i class="flash"></i><i class="ring"></i><i class="ring r2"></i><i class="core"></i>'+Array.from({length:30},(_,i)=>{const a=i/30*Math.PI*2+Math.random()*.25,d=80+Math.random()*120,big=i%3===0;
    return `<i class="bit${big?' panel':''}" style="--dx:${(Math.cos(a)*d).toFixed(0)}px;--dy:${(Math.sin(a)*d).toFixed(0)}px;--r:${(Math.random()*720-360).toFixed(0)}deg;background:${big?panel(i):['#FF5500','#FFD700','#FF007A','#00F0FF','#F2F4FF'][i%5]}"></i>`}).join('')+`<b class="bword">${b.out?'OUT!':'KA-BOOM!'}</b>`;
  ar.appendChild(fx);ar.classList.remove('shakeit');void ar.offsetWidth;ar.classList.add('shakeit');
  if(el){el.classList.add('hit');setTimeout(()=>el.classList.remove('hit'),1400)}
  setTimeout(()=>fx.remove(),2200);
  SFX.play('boom');if(b.u===me)setTimeout(()=>SFX.play('hurt'),650);
}
// the game fills exactly the visible screen, and shrinks above the phone keyboard so the prompt, court and answer box stay in view
function fitVV(){const el=$('sngame');if(!el)return;const v=window.visualViewport;el.style.setProperty('--vh',Math.round(v?v.height:innerHeight)+'px');el.style.setProperty('--vt',Math.round(v?v.offsetTop:0)+'px')}
if(window.visualViewport){visualViewport.addEventListener('resize',fitVV);visualViewport.addEventListener('scroll',fitVV)}addEventListener('resize',fitVV);
function toggleSide(v){const a=$('snside');if(!a)return;a.classList.toggle('open',v);$('snhboard').setAttribute('aria-expanded',v)}
// ---------- views ----------
// open wardrobe: every character and item is free. Calls onChange after each pick.
const WTABS=[['k','Character'],['h','Add-ons'],['j','Jersey'],['c','Color'],['f','Kicks']];
function wardrobe(box,onChange){let tab='k';
  const items=t=>t==='k'?NC.CHARS.map((c,i)=>[i,c.n,sprite({...NC.norm(prof),k:i,...NC.DEFAULT_KIT[i]},'wv')])
    :t==='h'?NC.HEADGEAR.map((x,i)=>[i,x.n,sprite({...NC.norm(prof),h:i},'wv')])
    :t==='j'?NC.JERSEYS.map((x,i)=>[i,x.n,sprite({...NC.norm(prof),j:i},'wv')])
    :t==='c'?NC.COLORS.map(([n,c],i)=>[i,n,`<i class="sw" style="background:${c}"></i>`])
    :NC.KICKS.map((x,i)=>[i,x.n,sprite({...NC.norm(prof),f:i},'wv kv')]);
  const paint=()=>{const cur=NC.norm(prof)[tab];
    box.innerHTML=`<div class="wtabs" role="tablist">${WTABS.map(([k,n])=>`<button type="button" role="tab" data-t="${k}" aria-selected="${k===tab}" class="${k===tab?'on':''}">${n}</button>`).join('')}</div>
<div class="wgrid${tab==='c'?' cols':''}">${items(tab).map(([i,n,v])=>`<button type="button" data-i="${i}" aria-pressed="${i===cur}" class="${i===cur?'on':''}" title="${esc(n)}">${v}<span>${esc(n)}</span></button>`).join('')}</div>
${tab==='k'?`<p class="wdesc">${esc(NC.CHARS[cur].d)}</p>`:''}${tab==='j'?`<label class="wnum">Jersey number <input id="wnum" inputmode="numeric" maxlength="2" value="${esc(NC.fmtNum(prof.n))}" aria-label="Jersey number, 00 to 99"></label>`:''}`;
    box.querySelectorAll('.wtabs button').forEach(b=>b.onclick=()=>{tab=b.dataset.t;paint()});
    box.querySelectorAll('.wgrid button').forEach(b=>b.onclick=()=>{const i=+b.dataset.i;prof[tab]=i;if(tab==='k')Object.assign(prof,NC.DEFAULT_KIT[i]);paint();onChange()});
    const ni=box.querySelector('#wnum');if(ni)ni.oninput=()=>{ni.value=ni.value.replace(/\D/g,'').slice(0,2);prof.n=ni.value||'0';onChange()};
  };paint()}
const view={
  home(){
    const box=$('party');if(!box)return;document.body.classList.remove('sn-full');
    box.innerHTML=`<section class="snhome">
<div class="snhero"><div class="snhero-ball">${NOVA}</div><div><p class="cat">Party mode, 2 to 8 players</p><h2>Supernova</h2><p>Pass the lit ball around your crew. On your turn, name a right answer to pass it on. Nobody knows when it blows. Get caught holding it when it pops and you lose a heart, and a new category starts. Two hearts each, last player standing wins, and rare answers earn bonus hearts. No crew around? Practice against bots.</p></div></div>
<div class="sngrid">
<div class="card"><h3>Your player</h3>
<div class="avrow"><div><label class="lbl" for="snname">Nickname</label><input id="snname" maxlength="16" placeholder="Pick a nickname" value="${esc(prof.name)}" autocomplete="off"></div>
<div class="tcard" id="snprev"></div></div>
<div id="snward"></div>
</div>
<div class="card"><h3>Play</h3>
<div class="actions"><button id="snquick">Quick match</button><button class="ghost" id="sncreate">Create private room</button><button class="ghost" id="snsolo">Practice vs bots</button></div>
<form id="snjoin" class="joinrow" autocomplete="off"><input id="sncodein" placeholder="Room code" maxlength="6" autocapitalize="characters" spellcheck="false" aria-label="Room code"><button class="ghost">Join</button></form>
<p class="hint" id="snmsg"></p>
<h3 class="sub">Open public rooms</h3><ul class="publist" id="snpublic"><li class="none">Looking...</li></ul>
</div>
<div class="card"><h3>Your stats</h3><div id="snmine" class="mystats"><p class="none">Play a match to start your record.</p></div>
<h3 class="sub">Top players</h3><ol class="toplist" id="sntop"><li class="none">Loading...</li></ol></div>
</div>
<p class="fine">${QS.length} categories, from basketball basics anyone can play (moves, fouls, positions, slang) to deep NBA history. NBA answers are checked against Basketball-Reference records of every NBA, ABA and BAA player (${esc(window.SNCats.src.split(', through ')[1]||'')}). Close spellings, nicknames and last names count, but only when it's clear who you mean. For basics prompts, and for brand-new players on "this season" prompts, an answer we haven't listed goes to Claude as the referee, and the fuse pauses while it decides.</p>
</section>`;
    const me_=()=>({name:prof.name.trim()||'Your name',av:NC.norm(prof)});
    const upd=()=>{prof.name=$('snname').value;save('nova-profile',prof);$('snprev').innerHTML=tcard(me_(),{badge:'All free',foot:`<span>${NC.CHARS[NC.norm(prof).k].n}</span><span>#${NC.fmtNum(prof.n)}</span>`})};
    $('snname').oninput=upd;wardrobe($('snward'),upd);upd();
    $('snquick').onclick=quick;$('sncreate').onclick=()=>create(false);$('snsolo').onclick=()=>create(false,3);
    $('snjoin').onsubmit=e=>{e.preventDefault();joinCode($('sncodein').value)};
    if(!db||!me)msg(db?'Sign in to claude.ai to play with friends.':'Multiplayer is connecting...',!db);
    else if(!canWrite)msg('You can look around, but to play the owner needs to give you Contributor or Editor access.',1);
    homeData();
  },
  room(){
    $('party').innerHTML=`<section id="snroom">
<div class="sntop"><div><p class="cat" id="snpub"></p><div class="codebox">Room <b id="sncode"></b><button class="ghost sm" id="sncopy">Copy code</button></div></div><button class="ghost sm" id="snleave">Leave</button></div>
<div id="snlobby"><h2>Lobby</h2><p class="hint" id="snwait"></p><ul class="slots" id="snslots"></ul>
<div class="botrow" id="sndiffrow"><span class="lbl2">Difficulty</span><div class="lvl" id="sndiff" role="group" aria-label="Category difficulty">${Object.entries(DIFFS).map(([k,v])=>`<button type="button" data-d="${k}">${v}</button>`).join('')}</div><span class="hint" id="sndiffnote"></span></div>
<div class="botrow" id="snskinrow"><span class="lbl2">Supernova Ball</span><div class="lvl balls" id="snskin" role="group" aria-label="Ball skin">${NC.BALLS.map((b,i)=>`<button type="button" data-k="${i}" title="${b.n}">${NC.ball(i)}<span>${b.n}</span></button>`).join('')}</div><span class="hint" id="snskinnote"></span></div>
<div class="botrow"><span class="lbl2">Your look</span><button class="ghost" id="snwardbtn" aria-expanded="false">Open wardrobe</button><span class="hint">Everything is free.</span></div><div class="lward" id="snlward" hidden></div>
<div class="botrow" id="snminrow" hidden><span class="lbl2">Minimum time</span><div class="lvl" id="snmin" role="group" aria-label="Minimum time per turn">${MIN_TIMES.map(k=>`<button type="button" data-k="${k}">${k}s</button>`).join('')}</div><span class="hint">Private rooms: the least time anyone gets when the ball reaches them.</span></div>
<div class="botrow" id="snbots" hidden><span class="lbl2">No crew? Add bots</span><div class="lvl" id="snlvl" role="group" aria-label="Bot skill">${BOT_LVL.map((l,i)=>`<button type="button" data-l="${i}" aria-pressed="${i===botLvl}" class="${i===botLvl?'on':''}">${l.n}</button>`).join('')}</div><button class="ghost" id="snaddbot">Add bot</button></div>
<div class="actions"><button id="snstart">Start game</button><button class="ghost" id="sntoggle">Make public</button></div><p class="hint" id="snmsg"></p></div>
<div id="sngame" hidden><div class="gscreen">
<div class="ghud">
<button type="button" class="hbtn" id="snhleave" aria-label="Leave game"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2h7v3H8V3H3v10h5v-2h1v3H2zM10 5l4 3-4 3V9H6V7h4z" fill="currentColor"/></svg></button>
<div class="hbox"><small>Room</small><b id="snhcode"></b></div>
<div class="hmid" id="snhround"></div>
<div class="hbox r"><small id="snhstate">Alive</small><b id="snhalive"></b></div>
<button type="button" class="hbtn" data-sfx-toggle aria-label="Sound"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h3l4-3v10l-4-3H2zM11 5h1v6h-1zM13 3h1v10h-1z" fill="currentColor"/></svg><span class="sr">Sound on</span></button>
<button type="button" class="hbtn" id="snhboard" aria-label="Scores and answers" aria-expanded="false"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12v2H2zM2 7h12v2H2zM2 11h12v2H2z" fill="currentColor"/></svg></button>
</div>
<div class="prompt"><p class="cat" id="sncat"></p><h2 id="snq"></h2><p class="pool" id="snpool"></p></div>
<div class="gfield"><div class="arena" id="snarena"><div class="court-ring">${COURT}</div><div class="nova" id="snnova" data-stage="calm" data-skin="0"><i class="nglow"></i><div class="nbody">${NOVA}</div></div></div>
<p class="upline"><b id="snturnlbl"></b><span id="snturnmsg"></span></p></div>
<div class="gbar" id="snturn"><div class="mylives" id="snlives" role="img" title="Your hearts and rarity meter"></div><form id="snform" autocomplete="off"><input id="snin" placeholder="Name an answer" maxlength="40" aria-label="Your answer" spellcheck="false" autocapitalize="words" autocorrect="off" enterkeyhint="send"><button id="snsend">Send</button></form></div>
</div>
<aside class="board" id="snside"><div class="sidehead"><h3>Leaderboard</h3><button type="button" class="ghost sm" id="snsideclose">Close</button></div><ol id="snboard"></ol><p class="fine">The bar under each name fills in the color of each answer's rarity. Fill it with Uncommon (1), Rare (2) and Legendary (3) answers to earn a bonus heart.</p><h3 class="sub">Said this category</h3><ul class="chips" id="snchips"></ul></aside>
<div class="over" id="snover" hidden><div class="card"><div id="snwin"></div><div class="actions"><button id="snagain">Play again</button><button class="ghost" id="snexit">Back to party home</button></div></div></div>
</div></section>`;
    $('sncopy').onclick=async()=>{try{await navigator.clipboard.writeText(code);$('sncopy').textContent='Copied'}catch(e){$('sncopy').textContent=code}setTimeout(()=>$('sncopy')&&($('sncopy').textContent='Copy code'),1500)};
    $('snleave').onclick=()=>leave();$('snexit').onclick=()=>leave();
    $('snstart').onclick=start;$('snagain').onclick=again;
    $('snaddbot').onclick=()=>addBot(botLvl);
    $('snskin').onclick=e=>{const b=e.target.closest('button[data-k]');if(!b||!isHost||H.status!=='lobby')return;H.skin=+b.dataset.k;commit();draw()};
    $('snwardbtn').onclick=()=>{const w=$('snlward'),open=w.hidden;w.hidden=!open;$('snwardbtn').setAttribute('aria-expanded',open);$('snwardbtn').textContent=open?'Close wardrobe':'Open wardrobe';
      if(open)wardrobe(w,()=>{save('nova-profile',prof);clearTimeout(wardT);wardT=setTimeout(()=>{const st=state();if(st&&st.status==='lobby'&&me)PD(me).set({uid:me,...pp(),at:st.P[me]?.at||now(),sub:null}).catch(()=>{})},250)})};
    $('snmin').onclick=e=>{const b=e.target.closest('button[data-k]');if(!b||!isHost||H.status!=='lobby'||H.pub)return;H.minT=+b.dataset.k;commit();draw()};
    $('sndiff').onclick=e=>{const b=e.target.closest('button[data-d]');if(!b||!isHost||H.status!=='lobby')return;H.diff=b.dataset.d;commit();draw()};
    $('snlvl').onclick=e=>{const b=e.target.closest('button[data-l]');if(!b)return;botLvl=+b.dataset.l;$('snlvl').querySelectorAll('button').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',x===b)})};
    $('snslots').onclick=e=>{const b=e.target.closest('button[data-kick]');if(b)kickBot(b.dataset.kick)};
    $('sntoggle').onclick=()=>{if(isHost){H.pub=!H.pub;commit()}};
    $('snform').onsubmit=e=>{e.preventDefault();submit($('snin').value)};
    let leaveArm=0;$('snhleave').onclick=()=>{const b=$('snhleave');if(Date.now()-leaveArm<3000){leave();return}leaveArm=Date.now();b.classList.add('arm');b.setAttribute('aria-label','Tap again to leave');setTimeout(()=>{b.classList.remove('arm');b.setAttribute('aria-label','Leave game')},3000)};
    $('snhboard').onclick=()=>toggleSide(!$('snside').classList.contains('open'));$('snsideclose').onclick=()=>toggleSide(false);
    document.querySelectorAll('#sngame [data-sfx-toggle]').forEach(b=>{b.onclick=()=>SFX.set(!SFX.on,true);b.classList.toggle('off',!SFX.on);b.setAttribute('aria-pressed',SFX.on)});
  }
};
let pubUnsub=null;
async function homeData(){
  if(!db)return;
  pubUnsub?.();
  pubUnsub=db.collection('rooms').where('pub','==',true).where('status','==','lobby').limit(30).onSnapshot(q=>{
    const el=$('snpublic');if(!el)return;
    const rs=q.docs.map(d=>d.data()).filter(d=>now()-(d.act||0)<5*60000);
    el.innerHTML=rs.length?rs.map(r=>`<li><b>${esc(r.P?.[r.host]?.name||'Room')}'s room</b><span>${Object.keys(r.P||{}).length}/${MAXP}</span><button class="ghost sm" data-code="${esc(r.code)}">Join</button></li>`).join(''):'<li class="none">No open rooms right now. Quick match makes one.</li>';
    el.onclick=e=>{const b=e.target.closest('button[data-code]');if(b)joinCode(b.dataset.code)};
  },()=>{});
  if(me)db.doc('stats/'+me).get().then(s=>{const el=$('snmine');if(!el||!s.exists)return;const o=s.data();
    el.innerHTML=[['Games',o.games],['Wins',o.wins],['Points',o.points],['Legendary',o.legendary],['Best game',o.best]].map(([k,v])=>`<div><b>${v|0}</b><small>${k}</small></div>`).join('')}).catch(()=>{});
  db.collection('stats').orderBy('wins','desc').limit(10).get().then(q=>{const el=$('sntop');if(!el)return;
    el.innerHTML=q.docs.length?q.docs.map(d=>{const o=d.data();return `<li>${sprite(o.av,'mini')}<b>${esc(o.name||'Player')}</b><span>${o.wins|0} wins · ${o.points|0} pts</span></li>`}).join(''):'<li class="none">No matches played yet.</li>'}).catch(()=>{});
}
window.Party={show(){if(!ready)init();else if(!code)view.home()},hide(){pubUnsub?.();pubUnsub=null}};
window.__sn={QS,localMatch,tierFor,state:()=>state(),isHost:()=>isHost,fuse:()=>{const st=state();return st&&st.g?fuseP(st.g,hnow()):0},skew:()=>skew};
})();
