// Online backend for the website version. Gives the game the same small interface it uses on claude.ai
// (db, room, user), backed by Supabase. The database functions are in supabase/schema.sql.
(()=>{
const CFG=window.BZ_CONFIG||{};
if(!CFG.url||!CFG.key||!window.supabase)return;
const sb=window.supabase.createClient(CFG.url,CFG.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// this browser's secret; its public id is a hash the server works out
let secret;const KEY='bz-secret',mk=()=>{const a=crypto.getRandomValues(new Uint8Array(24));return[...a].map(b=>b.toString(16).padStart(2,'0')).join('')};
try{secret=localStorage.getItem(KEY)}catch(e){}
if(!/^[0-9a-f]{48}$/.test(secret||'')){secret=mk();try{localStorage.setItem(KEY,secret)}catch(e){}}
async function rpc(fn,args={},tries=2){
  for(let i=0;;i++){
    let r;try{r=await Promise.race([sb.rpc(fn,args),sleep(8000).then(()=>({error:{message:'timeout'},status:0}))])}catch(e){r={error:e,status:0}}
    if(!r.error)return r.data;
    if(i>=tries||(r.status>=400&&r.status<500&&r.status!==429))throw r.error;
    await sleep(300*(i+1));
  }}
const snap=(id,v)=>({id,exists:v!=null,data:()=>v,metadata:{fromCache:false,hasPendingWrites:false}});
const qsnap=(rows,id)=>({docs:rows.map(v=>snap(id(v),v)),size:rows.length,empty:!rows.length,metadata:{fromCache:false}});
let myId=null;const who=()=>myId=myId||rpc('bb_me',{secret}).catch(e=>{myId=null;throw e});

// one live connection per room, shared by its listeners
const live=new Map();
function open(code){
  let L=live.get(code);if(L)return L;
  L={room:undefined,players:new Map(),here:new Set(),rf:new Set(),pf:new Set(),hf:new Set(),fresh:new Map(),n:0,dead:false,gone:0};live.set(code,L);
  L.setRoom=d=>{if(L.dead)return;if(d&&L.room&&d.ver<L.room.ver)return;L.room=d;L.rf.forEach(f=>f(snap(code,d)))};
  L.sendPlayers=()=>{if(!L.dead)L.pf.forEach(f=>f(qsnap([...L.players.values()],v=>v.uid)))};
  L.setPlayer=(u,d)=>{L.fresh.set(u,Date.now());if(d)L.players.set(u,d);else L.players.delete(u);L.sendPlayers()};
  const ch=sb.channel('room:'+code,{config:{private:true}});L.ch=ch;
  ch.on('broadcast',{event:'room'},m=>{const d=m.payload;if(d&&d.code===code)L.setRoom(d)})
    .on('broadcast',{event:'player'},m=>{const p=m.payload;if(p&&p.uid)L.setPlayer(p.uid,p.doc)});
  ch.subscribe(s=>{L.up=s==='SUBSCRIBED';if(L.up)pull()});
  async function pull(){try{const d=await rpc('bb_room',{code},0);if(d||L.room===undefined)L.setRoom(d)}catch(e){}}
  // check in: every 3 seconds normally, faster while the live connection is down
  async function beat(){
    if(L.dead)return;const t0=Date.now();
    try{const b=await rpc('bb_beat',{secret,code},0);if(L.dead)return;
      L.here=new Set(b.here||[]);L.hf.forEach(f=>f());
      if(b.ver==null){if(++L.gone>=3&&L.room)L.rf.forEach(f=>f(snap(code,null)))}else{L.gone=0;if(!L.room||b.ver>L.room.ver)pull()}
      // anything heard live since this request left is newer than its answer
      const seen=new Set();let ch=false;for(const p of b.players||[]){seen.add(p.uid);if((L.fresh.get(p.uid)||0)>=t0)continue;if(JSON.stringify(L.players.get(p.uid))!==JSON.stringify(p)){L.players.set(p.uid,p);ch=true}}
      for(const u of [...L.players.keys()])if(!seen.has(u)&&(L.fresh.get(u)||0)<t0){L.players.delete(u);ch=true}
      if(ch||!L.first){L.first=true;L.sendPlayers()}
    }catch(e){}
    if(!L.dead)L.tm=setTimeout(beat,L.up?3000:1000);
  }
  pull();beat();
  return L;
}
function hold(code){const L=open(code);L.n++;let off=false;return[L,()=>{if(off)return;off=true;if(--L.n<=0)setTimeout(()=>{if(L.n<=0&&live.get(code)===L){L.dead=true;clearTimeout(L.tm);live.delete(code);sb.removeChannel(L.ch)}},50)}]}

const none={get:async()=>snap('',null),set:async()=>{},update:async()=>{},delete:async()=>{},onSnapshot:()=>()=>{}};
function doc(path){
  const s=path.split('/');
  if(s[0]==='rooms'&&s.length===2){const code=s[1];return{
    get:async()=>snap(code,await rpc('bb_room',{code})),
    set:async d=>{await rpc('bb_save',{secret,code,doc:d},0);live.get(code)?.setRoom(d)},
    onSnapshot(f){const[L,done]=hold(code);L.rf.add(f);if(L.room)setTimeout(()=>L.rf.has(f)&&f(snap(code,L.room)),0);return()=>{L.rf.delete(f);done()}}}}
  if(s[0]==='rooms'&&s[2]==='players'){const code=s[1];return{...none,
    set:async d=>{await rpc('bb_put',{secret,code,doc:d});live.get(code)?.setPlayer(d.uid,d)},
    delete:async()=>{await rpc('bb_put',{secret,code,doc:null})}}}
  if(s[0]==='rooms'&&s[2]==='ctl')return{...none,acquire:async({ttlMs=9000})=>({acquired:!!await rpc('bb_lease',{secret,code:s[1],ttl:ttlMs},0)})};
  if(s[0]==='stats')return{...none,get:async()=>snap(s[1],await rpc('bb_stats',{secret})),set:d=>rpc('bb_stats_save',{secret,doc:d})};
  if(s[0]==='picks')return{...none,set:d=>rpc('bb_pick',{q:d.q,a:d.a})};
  return none;   // referee verdicts and match logs are not kept on the website
}
function collection(path){
  const s=path.split('/');
  if(s[0]==='rooms'&&s.length===3){const code=s[1];return{get:async()=>qsnap(await rpc('bb_players',{code}),v=>v.uid),
    onSnapshot(f){const[L,done]=hold(code);L.pf.add(f);if(L.first)setTimeout(()=>L.pf.has(f)&&L.sendPlayers(),0);return()=>{L.pf.delete(f);done()}}}}
  const get=async()=>s[0]==='rooms'?qsnap(await rpc('bb_open'),v=>v.code):s[0]==='stats'?qsnap(await rpc('bb_top'),()=>''):s[0]==='picks'?qsnap(await rpc('bb_picks'),v=>v.q+'__'+v.a):qsnap([],()=>'');
  const q={where:()=>q,orderBy:()=>q,limit:()=>q,get,
    onSnapshot(f){let on=true,tm;const go=async()=>{if(!on)return;if(!document.hidden)try{const r=await get();if(on)f(r)}catch(e){}if(on)tm=setTimeout(go,8000)};go();return()=>{on=false;clearTimeout(tm)}}};
  return q;
}
const db={doc,collection};
const user={id:who,can:async()=>true};
const room={join:async name=>{const code=name.replace(/^sn-/,'').toUpperCase(),[L,done]=hold(code);const hs=new Set();
  return{name,presence:async()=>{},peers:()=>[...L.here].map(u=>({by:u,presence:{uid:u}})),onPeers(h){hs.add(h);L.hf.add(h);return()=>{hs.delete(h);L.hf.delete(h)}},emit:async()=>{},on:()=>()=>{},leave:async()=>{hs.forEach(h=>L.hf.delete(h));done()}}}};
window.claude={use:async n=>({db,user,room})[n]??null};
window.__bz={live};
})();
