// Supernova categories and answer checking.
// The answer lists come from party-bank.js (generated from Basketball-Reference data).
// Checking works in two steps: first work out WHICH real player, team, arena or college
// the typed text means (allowing for typos, nicknames and last names), then check
// whether that answer fits the prompt. A close spelling of a real player who does NOT
// fit is rejected, so typos never turn a wrong answer into a right one.
(()=>{
const DB=window.SN_DB;
// basketball-basics terms (party-hoops.js): one shared list of official names, so a real term
// from a different category is recognised and rejected as not fitting
const HOOPS=window.SN_HOOPS||[],TERMS=[],TERM_I=new Map(),TERM_AL=[];
for(const c of HOOPS)for(const it of c.items){const [n,...al]=it.split('|');let i=TERM_I.get(n);if(i==null){i=TERMS.length;TERMS.push(n);TERM_I.set(n,i);TERM_AL[i]=new Set()}al.forEach(a=>TERM_AL[i].add(a))}
const PLAIN=new Set((window.SN_PLAIN||'').split(' '));
const LISTS={p:DB.players,t:DB.teams,a:DB.arenas,c:DB.colleges,w:TERMS};
const FAME=Array.from({length:DB.players.length},(_,i)=>parseInt(DB.fame.substr(i*2,2),36));
const DIFF={E:'Easy',M:'Medium',H:'Hard'};

// ---------- text ----------
const SUF=new Set(['jr','sr','ii','iii','iv']);
function nn(s){
  let t=String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/%/g,' percent ').replace(/\+\s*\/\s*-/g,' plus minus ').replace(/[.'’`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  // "a c green" -> "ac green", "j j redick" -> "jj redick"
  t=t.replace(/\b([a-z]) (?=[a-z]\b)/g,'$1');
  return t.split(' ').filter(w=>!SUF.has(w)).join(' ');
}
// one key for every form of the same phrase: "the buckets" = "bucket", "3 pointer" = "three pointers", "boxing out" = "box out"
const NUMW={0:'zero',1:'one',2:'two',3:'three',4:'four',5:'five',6:'six',7:'seven',8:'eight',9:'nine',10:'ten',pct:'percent',percentage:'percent',pt:'point',pts:'point'},LEAD=new Set(['the','a','an','his','my','that','some']);
const SHORT={asst:'assistant',assist:'assistant',ops:'operations',mgr:'manager',dir:'director',exec:'executive',pres:'president',dev:'development',rep:'representative',vp:'vice president',bball:'basketball'};
function stem(w){if(NUMW[w])return NUMW[w];if(w.length<4)return w;let t=w;
  if(/ies$/.test(t)&&t.length>4)t=t.slice(0,-3)+'y';else if(/(ss|sh|ch|x|z)es$/.test(t))t=t.slice(0,-2);else if(/[^su]s$/.test(t))t=t.slice(0,-1);
  if(/ing$/.test(t)&&t.length>5)t=t.slice(0,-3);else if(/ed$/.test(t)&&t.length>4)t=t.slice(0,-2);
  if(t.length>3&&/([^aeiouls])\1$/.test(t))t=t.slice(0,-1);
  return t.length>3?t.replace(/e$/,''):t}
const forms=k=>{let w=k.split(' ');while(w.length>1&&LEAD.has(w[0]))w=w.slice(1);return w.map(stem).join('')};
// job shorthand, only when it is part of a longer title ("asst coach", "director of ops")
const longer=k=>k.includes(' ')?k.split(' ').map(w=>SHORT[w]||w).join(' '):k;
function lev(a,b,max=9){if(Math.abs(a.length-b.length)>max)return max+1;const n=a.length,m=b.length;let p2=null,p1=Array.from({length:m+1},(_,j)=>j);
  for(let i=1;i<=n;i++){const c=[i];let lo=i;for(let j=1;j<=m;j++){let v=Math.min(p1[j]+1,c[j-1]+1,p1[j-1]+(a[i-1]===b[j-1]?0:1));
    if(p2&&i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])v=Math.min(v,p2[j-2]+1);c[j]=v;if(v<lo)lo=v}if(lo>max)return max+1;p2=p1;p1=c}return p1[m]}
// how a word sounds, roughly: so "yannis antetokumbo" or "shaq oneil" still land
const SKC=new Map();
function sk(k){let v=SKC.get(k);if(v!==undefined)return v;
  v=k.replace(/ /g,'').replace(/ph/g,'f').replace(/ck|q|c(?![eiy])/g,'k').replace(/c/g,'s').replace(/z/g,'s').replace(/x/g,'ks').replace(/dg/g,'j').replace(/gh/g,'g').replace(/y/g,'i').replace(/w(?![aeiou])/g,'').replace(/h(?![aeiou])/g,'');
  v=v[0]+v.slice(1).replace(/[aeiou]/g,'');v=v.replace(/(.)\1+/g,'$1');SKC.set(k,v);return v}
// typo allowance by length: generous, because everyone is typing fast
const tolFor=n=>n<=3?0:n<=5?1:n<=8?2:n<=12?3:4;

// ---------- nicknames (only well-known ones that point to one person) ----------
const NICK={
 'LeBron James':'lebron;bron;king james;lbj','Michael Jordan':'mj;air jordan;his airness','Kobe Bryant':'kobe;black mamba;mamba','Shaquille O\'Neal':'shaq;diesel;shaquille oneal;shaq oneal',
 'Kevin Durant':'kd;durantula;slim reaper','Stephen Curry':'steph;steph curry;chef curry','Giannis Antetokounmpo':'giannis;greek freak','Nikola Jokić':'jokic;joker',
 'Luka Dončić':'luka;doncic','Victor Wembanyama':'wemby;wembanyama','Shai Gilgeous-Alexander':'sga;shai','Anthony Davis':'ad;the brow','Chris Paul':'cp3',
 'Russell Westbrook':'russ;brodie','James Harden':'the beard','Kawhi Leonard':'kawhi;the klaw','Dwyane Wade':'d wade;flash','Allen Iverson':'ai;the answer;iverson',
 'Tim Duncan':'big fundamental;timmy','Dirk Nowitzki':'dirk','Kevin Garnett':'kg;big ticket','Paul Pierce':'the truth','Carmelo Anthony':'melo','Vince Carter':'vinsanity;half man half amazing',
 'Tracy McGrady':'t mac;tmac','Magic Johnson':'magic;earvin johnson','Larry Bird':'larry legend','Kareem Abdul-Jabbar':'kareem;lew alcindor','Wilt Chamberlain':'wilt;wilt the stilt;the big dipper',
 'Julius Erving':'dr j;doctor j','Hakeem Olajuwon':'hakeem;the dream;akeem olajuwon','Karl Malone':'the mailman','Charles Barkley':'sir charles;chuck;round mound of rebound',
 'Scottie Pippen':'pip','Dennis Rodman':'the worm','Patrick Ewing':'ewing','David Robinson':'the admiral','Gary Payton':'the glove','Penny Hardaway':'penny;anfernee hardaway',
 'Pete Maravich':'pistol pete','George Gervin':'iceman;the iceman','Oscar Robertson':'big o;the big o','Jerry West':'the logo','Bill Russell':'russell',
 'Damian Lillard':'dame;dame time','Kyrie Irving':'kyrie;uncle drew','Zion Williamson':'zion','Ja Morant':'ja','Joel Embiid':'embiid;the process','Paul George':'pg13;pg',
 'Jimmy Butler':'jimmy buckets','Klay Thompson':'klay','Draymond Green':'draymond','Derrick Rose':'d rose;drose','Blake Griffin':'blake','Yao Ming':'yao','Manu Ginóbili':'manu;ginobili',
 'Tony Parker':'tp','Pau Gasol':'pau','Ray Allen':'jesus shuttlesworth','Reggie Miller':'reggie','Steve Nash':'nash','Jason Kidd':'kidd;j kidd','John Stockton':'stockton',
 'Clyde Drexler':'clyde the glide;clyde','Dominique Wilkins':'nique;human highlight film','Isiah Thomas':'zeke','Moses Malone':'moses','Bob Cousy':'cousy;houdini of the hardwood',
 'Dikembe Mutombo':'mutombo;deke','Alonzo Mourning':'zo','Ben Wallace':'big ben','Rasheed Wallace':'sheed','Ron Artest':'metta world peace;metta sandiford artest;metta',
 'Jayson Tatum':'tatum;jt','Jaylen Brown':'jb','Devin Booker':'book;dbook','Donovan Mitchell':'spida','Anthony Edwards':'ant edwards;ant;ant man','Trae Young':'ice trae',
 'Karl-Anthony Towns':'kat','DeMar DeRozan':'deebo','Kyle Lowry':'kyle lowry','Spud Webb':'spud','Muggsy Bogues':'muggsy','Manute Bol':'manute','World B. Free':'world b free;lloyd free',
 'Earl Monroe':'earl the pearl;the pearl','Walt Frazier':'clyde frazier','Elgin Baylor':'baylor','Bill Walton':'walton','Kevin McHale':'mchale','Robert Parish':'the chief',
 'James Worthy':'big game james','Michael Cooper':'coop','Chris Bosh':'cb4','Amar\'e Stoudemire':'stat;amare','Dwight Howard':'d12;superman','Lamar Odom':'lo',
 'Andrei Kirilenko':'ak47','Toni Kukoč':'kukoc','Arvydas Sabonis':'sabonis','Drazen Petrović':'petrovic','Šarūnas Marčiulionis':'marciulionis','Tyrese Haliburton':'hali',
 'Jalen Brunson':'brunson','Chet Holmgren':'chet','Paolo Banchero':'paolo','Cade Cunningham':'cade','LaMelo Ball':'melo ball','Lonzo Ball':'zo ball',
 'J.R. Smith':'jr smith','Tim Hardaway':'tim hardaway sr','Glenn Robinson':'big dog','Larry Johnson':'grandmama;lj','Shawn Kemp':'reign man','Kevin Johnson':'kj',
 'Nate Archibald':'tiny archibald;tiny','Wes Unseld':'unseld','Dave Cowens':'cowens','John Havlicek':'hondo;havlicek','Willis Reed':'the captain',
};
// today's players everyone calls by one name
for(const [n,a] of Object.entries({'DeMar DeRozan':'demar','Jrue Holiday':'jrue','Trae Young':'trae','Bam Adebayo':'bam','Khris Middleton':'khris','Kristaps Porziņģis':'kristaps;kp','Domantas Sabonis':'domantas;sabonis','LaMelo Ball':'lamelo','Lonzo Ball':'lonzo','Dejounte Murray':'dejounte','Kentavious Caldwell-Pope':'kentavious;kcp','Lauri Markkanen':'lauri','OG Anunoby':'og','De\'Aaron Fox':'deaaron;de aaron','Clint Capela':'clint','Coby White':'coby','Mikal Bridges':'mikal','Jerami Grant':'jerami','Jayson Tatum':'jayson','Jaylen Brown':'jaylen','Brook Lopez':'brook','Jimmy Butler':'jimmy','Damian Lillard':'damian','Anthony Edwards':'antman','Alperen Şengün':'alperen','Shai Gilgeous-Alexander':'shai gilgeous'}))NICK[n]=(NICK[n]?NICK[n]+';':'')+a;
NICK['Tiny Archibald']=NICK['Nate Archibald'];

// ---------- indexes, built on first use ----------
let IDX=null;
function build(){
  IDX={p:new Map(),last:new Map(),pkeys:[],t:new Map(),a:new Map(),c:new Map(),w:new Map(),wf:new Map()};
  const add=(m,k,i)=>{if(!k)return;const v=m.get(k);if(v){if(!v.includes(i))v.push(i)}else m.set(k,[i])};
  DB.players.forEach((n,i)=>{const k=nn(n);add(IDX.p,k,i);add(IDX.p,k.replace(/ /g,''),i);IDX.pkeys.push([k,i]);
    const w=k.split(' ');if(w.length>=2){add(IDX.last,w[w.length-1],i);if(w.length>=3){add(IDX.last,w.slice(-2).join(' '),i)}}});
  IDX.first=new Map();DB.players.forEach((n,i)=>{const k=nn(n);if(k.includes(' '))add(IDX.first,k.split(' ')[0],i)});
  const byName=new Map(DB.players.map((n,i)=>[n,i]));
  for(const [n,al] of Object.entries(NICK)){const i=byName.get(n);if(i==null)continue;al.split(';').forEach(a=>{const k=nn(a);add(IDX.p,k,i);IDX.pkeys.push([k,i])})}
  // teams: full name, nickname, city; plus common short names
  const TAL={'sixers':'Philadelphia 76ers','blazers':'Portland Trail Blazers','trailblazers':'Portland Trail Blazers','cavs':'Cleveland Cavaliers','mavs':'Dallas Mavericks','wolves':'Minnesota Timberwolves','t wolves':'Minnesota Timberwolves','twolves':'Minnesota Timberwolves','sonics':'Seattle SuperSonics','nats':'Syracuse Nationals','nolas':'New Orleans Pelicans','okc':'Oklahoma City Thunder','gsw':'Golden State Warriors','dubs':'Golden State Warriors','knickerbockers':'New York Knicks','celts':'Boston Celtics','nugs':'Denver Nuggets','grizz':'Memphis Grizzlies','pels':'New Orleans Pelicans','clips':'Los Angeles Clippers','la lakers':'Los Angeles Lakers','la clippers':'Los Angeles Clippers','ny knicks':'New York Knicks','kc kings':'Kansas City Kings'};
  DB.teams.forEach((n,i)=>{const k=nn(n),w=k.split(' ');add(IDX.t,k,i);add(IDX.t,k.replace(/ /g,''),i);
    add(IDX.t,w[w.length-1],i);if(w.length>=3){add(IDX.t,w.slice(-2).join(' '),i);add(IDX.t,w.slice(0,-1).join(' '),i);add(IDX.t,w.slice(0,-2).join(' '),i)}else add(IDX.t,w[0],i)});
  for(const [a,n] of Object.entries(TAL)){const i=DB.teams.indexOf(n);if(i>=0)add(IDX.t,nn(a),i)}
  const GEN=/\b(arena|center|centre|coliseum|the|memorial|auditorium|fieldhouse|stadium|forum)\b/g;
  DB.arenas.forEach((n,i)=>{const k=nn(n);add(IDX.a,k,i);add(IDX.a,k.replace(/ /g,''),i);const s=k.replace(GEN,' ').replace(/\s+/g,' ').trim();if(s&&s.length>=4)add(IDX.a,s,i)});
  const ar=n=>DB.arenas.indexOf(n);[['msg','Madison Square Garden'],['the garden','Madison Square Garden'],['staples','Staples Center'],['crypto','Crypto.com Arena']].forEach(([a,n])=>{if(ar(n)>=0)add(IDX.a,a,ar(n))});
  const CAL={'north carolina':'UNC','unc':'UNC','carolina':'UNC','connecticut':'UConn','uconn':'UConn','southern california':'USC','southern cal':'USC','louisiana state':'LSU','nevada las vegas':'UNLV','north carolina state':'NC State','nc state':'NC State','brigham young':'BYU','mississippi':'Ole Miss','texas el paso':'UTEP','michigan st':'Michigan State','ohio st':'Ohio State','st johns':"St. John's",'saint johns':"St. John's",'pitt':'Pitt','pittsburgh':'Pitt','uk':'Kentucky','ucla':'UCLA','kansas jayhawks':'Kansas','duke blue devils':'Duke'};
  DB.colleges.forEach((n,i)=>{const k=nn(n);add(IDX.c,k,i);const s=k.replace(/\b(university|college|of|the)\b/g,' ').replace(/\s+/g,' ').trim();if(s&&s!==k)add(IDX.c,s,i)});
  for(const [a,n] of Object.entries(CAL)){const i=DB.colleges.indexOf(n);if(i>=0)add(IDX.c,nn(a),i)}
  TERMS.forEach((n,i)=>{for(const a of [n,...TERM_AL[i]]){const k=nn(a);if(k.length<2)continue;add(IDX.w,k,i);add(IDX.w,k.replace(/ /g,''),i);add(IDX.wf,forms(k),i)}});
}

// ---------- categories ----------
let QS=DB.cats.map(([id,d,c,q,kind,enc,fresh])=>{
  const tier=new Map();enc.split('|').forEach((g,t)=>g&&g.split(',').forEach(x=>tier.set(parseInt(x,36),t)));
  const o={id,d,diff:DIFF[d],c,q,kind,fresh:!!fresh,open:!!fresh,tier,size:tier.size};
  // answer list in the shape the rest of the game (and its tests) expect
  Object.defineProperty(o,'a',{get(){return this._a||(this._a=[...tier].map(([i,t])=>({i,n:LISTS[kind][i],f:[8,5,3,1][t],al:[]})))}});
  return o});
// rarity from list order: the first ~20% are Common, then Uncommon, Rare, and the rest Legendary
function rankTiers(ids){const n=ids.length,c1=Math.max(3,Math.round(n*.2)),c2=c1+Math.max(4,Math.round(n*.25)),c3=c2+Math.max(5,Math.round(n*.3));
  return new Map(ids.map((id,r)=>[id,r<c1?0:r<c2?1:r<c3?2:3]))}
const mk=(id,d,c,q,kind,tier,extra={})=>{const o={id,d,diff:DIFF[d],c,q,kind,fresh:false,open:false,tier,size:tier.size,...extra};
  Object.defineProperty(o,'a',{get(){return this._a||(this._a=[...tier].map(([i,t])=>({i,n:LISTS[kind][i],f:[8,5,3,1][t],al:[]})))}});return o};
// basics: an unlisted answer goes to the referee, which accepts only real, correct ones
const OPT={moves:['dribble','move','shot','pass','layup'],fouls:['foul','violation','call'],dunks:['dunk','slam','jam'],plays:['offense','defense','play','set','action','screen','coverage','cut'],roles:['player','guy'],stats:['percentage','stat']};
for(const k in OPT)OPT[k]=new Set(OPT[k].map(stem));
for(const h of HOOPS)QS.push(mk(h.id,h.d,h.c,h.q,'w',rankTiers(h.items.map(it=>TERM_I.get(it.split('|')[0]))),{fresh:true,open:true,basics:true,opt:OPT[h.id],alts:new Map(h.items.map(it=>{const[n,...al]=it.split('|');return[TERM_I.get(n),al.map(nn)]}))}));
// the two biggest pools in the game, for brand-new fans
{const ids=DB.players.map((_,i)=>i).sort((a,b)=>FAME[b]-FAME[a]),tier=new Map(ids.map((i,r)=>[i,r<150?0:r<550?1:r<1800?2:3]));
 QS.push(mk('anyplayer','E','Anyone goes','Name any NBA player, past or present','p',tier))}
{const last=Math.max(...DB.teamLast),cur=DB.teams.map((_,i)=>i).filter(i=>DB.teamLast[i]===last);
 const ORDER=['Lakers','Celtics','Bulls','Warriors','Knicks','Heat','Spurs','Mavericks','Nets','76ers','Rockets','Suns','Bucks','Cavaliers','Thunder','Nuggets','Clippers','Raptors','Pistons','Magic','Hawks','Trail Blazers','Jazz','Kings','Timberwolves','Pacers','Wizards','Grizzlies','Pelicans','Hornets'];
 const rank=i=>{const r=ORDER.findIndex(n=>DB.teams[i].endsWith(n));return r<0?99:r};
 QS.push(mk('teamsnow','E','Anyone goes','Name a current NBA team','t',rankTiers(cur.slice().sort((a,b)=>rank(a)-rank(b)))))}
// active players with the most career regular-season points (through Nov 30, 2026); rebuilt by db/top100.py
const TOP100='LeBron James|Kevin Durant|James Harden|DeMar DeRozan|Stephen Curry|Damian Lillard|Giannis Antetokounmpo|Anthony Davis|Paul George|Kyrie Irving|Devin Booker|Nikola Jokić|Brook Lopez|Nikola Vučević|Klay Thompson|Jrue Holiday|Bradley Beal|CJ McCollum|Karl-Anthony Towns|Mike Conley|Jimmy Butler|Kawhi Leonard|Tobias Harris|Donovan Mitchell|Luka Dončić|Julius Randle|Andrew Wiggins|Al Horford|Harrison Barnes|Zach LaVine|Jayson Tatum|Shai Gilgeous-Alexander|Joel Embiid|Jaylen Brown|Khris Middleton|Pascal Siakam|De\'Aaron Fox|Trae Young|Jordan Clarkson|Dennis Schröder|Tim Hardaway Jr.|Jamal Murray|Andre Drummond|Rudy Gobert|Brandon Ingram|Buddy Hield|Jalen Brunson|Anthony Edwards|Domantas Sabonis|Bam Adebayo|Kentavious Caldwell-Pope|Jerami Grant|Aaron Gordon|Kristaps Porziņģis|Kyle Kuzma|Myles Turner|Norman Powell|Kelly Oubre Jr.|DeAndre Jordan|Mikal Bridges|Lauri Markkanen|Collin Sexton|Bobby Portis|John Collins|RJ Barrett|Tyrese Maxey|Jaren Jackson Jr.|Fred VanVleet|Darius Garland|Dillon Brooks|Jarrett Allen|Draymond Green|Clint Capela|Miles Bridges|Dejounte Murray|Tyler Herro|Derrick White|Caris LeVert|OG Anunoby|Jordan Poole|Desmond Bane|Deandre Ayton|Coby White|Jusuf Nurkić|Bogdan Bogdanović|Ja Morant|Marcus Smart|Malik Monk|Michael Porter Jr.|Keldon Johnson|Zion Williamson|Jalen Green|Steven Adams|Mason Plumlee|Anfernee Simons|Ivica Zubac|Franz Wagner|LaMelo Ball|Scottie Barnes|Kevin Huerter'.split('|');
{const ids=TOP100.map(n=>DB.players.indexOf(n)).filter(i=>i>=0),fr=new Map(ids.slice().sort((a,b)=>FAME[b]-FAME[a]).map((i,r)=>[i,r]));
 // rarity: half career-points rank, half how well known the player is
 const o=ids.map((i,r)=>[i,r+fr.get(i)]).sort((a,b)=>a[1]-b[1]).map(x=>x[0]);
 QS.push(mk('top100','E','Top scorers','Name an active NBA player in the top 100 for career points','p',rankTiers(o)))}
// first letters: every real player in the records, sorted by how well known they are
{const by={};DB.players.forEach((n,i)=>{const c=nn(n)[0].toUpperCase();if(/[A-Z]/.test(c))(by[c]=by[c]||[]).push(i)});
 for(const [c,ids] of Object.entries(by))if(ids.length>=150){ids.sort((a,b)=>FAME[b]-FAME[a]);QS.push(mk('fl_'+c,'E','First names','Name an NBA player whose first name starts with '+c,'p',rankTiers(ids),{letters:true}))}}
// casual mode: basics plus the prompts almost every fan can answer many times over
const CASUAL=new Set(['anyplayer','teamsnow','teams','now','top100']);
QS.forEach(q=>{q.casual=(q.basics&&q.d!=='H')||!!q.letters||CASUAL.has(q.id)});
const QI=Object.fromEntries(QS.map(q=>[q.id,q]));

// Resolve typed text to an answer for prompt q. usedKeys: keys already said this round.
// Returns {ok:true,i,key,name,tier} or {ok:false,msg,unknown}
function resolve(q,text,usedKeys=new Set()){
  if(!IDX)build();
  const s=nn(text),L=LISTS[q.kind],key=i=>q.kind+':'+i;
  if(s.length<2)return{ok:false,msg:'Type a real answer.'};
  const fit=i=>q.tier.has(i);
  const done=(i)=>({ok:true,i,key:key(i),name:L[i],tier:q.tier.get(i)});
  // several people share one name (Tim Hardaway & Tim Hardaway Jr.): prefer one who fits and hasn't been said
  // a right answer that sounds the same as what was typed (Scotty Pippen -> Scottie Pippen on a Bulls prompt)
  const soundsLike=()=>{const ss=sk(s);if(ss.length<4)return null;const hit=new Set();const s0=s.replace(/ /g,''),tl=tolFor(s0.length);for(const [k,i] of IDX.pkeys)if(fit(i)&&sk(k)===ss&&lev(s0,k.replace(/ /g,''),tl)<=tl)hit.add(i);
    const l=[...hit].sort((a,b)=>(FAME[b]||0)-(FAME[a]||0));return l.length&&(l.length===1||new Set(l.map(i=>L[i])).size===1||(FAME[l[0]]||0)>2*((FAME[l[1]]||0)+1))?l[0]:null};
  const pick=(cands,shown)=>{const f=cands.filter(fit);
    if(!f.length){const sl=q.kind==='p'&&soundsLike(),top=Math.max(...cands.map(i=>FAME[i]||0));if(sl!=null&&sl!==false&&(FAME[sl]||0)>2*top+1)return done(sl);const best=cands.slice().sort((a,b)=>(FAME[b]||0)-(FAME[a]||0))[0];return{ok:false,msg:`${L[best]} doesn't fit this prompt. Try again.`}}
    const fresh=f.filter(i=>!usedKeys.has(key(i)));const i=(fresh.length?fresh:f).sort((a,b)=>(FAME[b]||0)-(FAME[a]||0))[0];return done(i)};
  if(q.kind!=='p'){
    const m=IDX[q.kind];let c=m.get(s)||m.get(s.replace(/ /g,''));
    // then other forms of a listed answer, then the same with a word this prompt makes optional ("blocking foul" = "blocking")
    if(q.kind==='w'){const here=l=>l&&l.filter(fit);
      if(!c||!c.some(fit)){const f1=here(IDX.wf.get(forms(s)))||here(IDX.wf.get(forms(longer(s))));if(f1&&f1.length)c=f1;
        else if(q.opt){const f2=here(IDX.wf.get(forms(s.split(' ').filter(w=>!q.opt.has(stem(w))).join(' ')||s)));if(f2&&f2.length===1)c=f2;
          else for(const o of q.opt){const f3=here(IDX.wf.get(forms(s+' '+o)));if(f3&&f3.length===1){c=f3;break}}}}}
    // typos: look among this prompt's own answers first, then everything (so a misspelled answer from another category is still caught)
    // a real everyday word ("king") is not a typo of a basketball word ("ring"): the referee decides those
    if(!c&&q.kind==='w'&&PLAIN.has(s))return{ok:false,unknown:true,msg:`"${text}" isn't one we know for this prompt. Try again.`};
    const typo=!c;
    if(!c){const every=fuzzy(s,[...m.keys()].map(k=>[k,m.get(k)]),9,i=>L[i]);
      let here=fuzzy(s,[...m.keys()].map(k=>[k,m.get(k).filter(fit)]),9,i=>L[i]);
      // two right answers equally close: take the one that hasn't been said
      if(here.amb){const fr=here.ids.filter(i=>!usedKeys.has(key(i)));here=new Set(fr.map(i=>L[i])).size===1?{ids:fr,d:here.d}:here}
      const ok=!here.amb&&lean(here,every);
      if(ok)c=ok.ids;else if(every.amb||here.amb)return{ok:false,msg:`"${text}" is close to more than one answer. Be more specific.`};else c=every.ids}
    if(!c)return{ok:false,unknown:true,msg:q.kind==='w'?`"${text}" isn't one we know for this prompt. Try again.`:`"${text}" isn't a ${q.kind==='t'?'team':q.kind==='a'?'known arena':'college we know'}. Try again.`};
    // a nickname like "Lakers" can mean several team names: take the one that fits, newest first
    if(q.kind==='t'&&c.length>1)c=c.slice().sort((a,b)=>DB.teamLast[b]-DB.teamLast[a]);
    const f=c.filter(fit);if(!f.length)return{ok:false,msg:`${L[c[0]]} doesn't fit this prompt. Try again.`};
    // one word can belong to two answers (a "teardrop" is also a floater): the answer actually named that, then this prompt's own wording, comes first
    if(q.kind==='w'&&f.length>1){const own=i=>nn(L[i])===s?0:(q.alts&&q.alts.get(i)||[]).includes(s)?1:2,best=Math.min(...f.map(own));
      // keep only the best meaning, so saying the same word twice can't score a second answer
      const top=f.filter(i=>own(i)===best);f.length=0;f.push(...top)}
    const fr=f.filter(i=>!usedKeys.has(key(i)));return{...done((fr.length?fr:f)[0]),typo};
  }
  // players: exact name or nickname, then common first-name variants (Mike/Michael)
  let c=IDX.p.get(s)||IDX.p.get(s.replace(/ /g,''));
  if(!c&&s.includes(' ')){const w=s.split(' ');for(const alt of (FIRST[w[0]]||[])){c=IDX.p.get([alt,...w.slice(1)].join(' '));if(c)break}}
  if(c)return pick(c);
  // last name only: accept it when the best-known player with that last name fits
  if(!s.includes(' ')||IDX.last.has(s)){
    let lk=IDX.last.has(s)?s:null;
    if(!lk&&s.length>=4){const lks=[...IDX.last.keys()].filter(k=>!k.includes(' '));
      const every=fuzzy(s,lks.map(k=>[k,[k]]),2,k=>k),here=fuzzy(s,lks.filter(k=>IDX.last.get(k).some(fit)).map(k=>[k,[k]]),2,k=>k);
      // a misspelled one-word nickname or first name of a right answer ("yannis" -> Giannis)
      const nk=fuzzy(s,IDX.pkeys.filter(([k,i])=>!k.includes(' ')&&fit(i)).map(([k,i])=>[k,[i]]),2,i=>L[i]);
      // (unless it is exactly the first name of someone else who fits and is about as well known)
      const own=Math.max(0,...(IDX.first.get(s)||[]).filter(fit).map(i=>FAME[i]||0));
      if(nk.ids&&!nk.amb&&own<.25*(FAME[nk.ids[0]]||0)&&(!here.ids||here.amb||nk.d<=here.d))return pick(nk.ids);
      // a plain first name is not a typo of someone else's last name ("Jarrett" is not Barrett)
      if(IDX.first.has(s))return{ok:false,msg:`Which ${titleCase(s)}? Add a last name.`};
      const ok=!here.amb&&lean(here,every);
      if(ok)lk=ok.ids[0];else if(here.amb||every.amb)return{ok:false,msg:`"${text}" is close to more than one name. Use a full name.`};else if(every.ids)lk=every.ids[0]}
    if(lk){const all=IDX.last.get(lk).slice().sort((a,b)=>FAME[b]-FAME[a]),top=all[0],fits=all.filter(fit),T=titleCase(lk);
      if(!fits.length)return{ok:false,msg:`No ${T} fits this prompt. Try again.`};
      if(fits[0]===top){if(!usedKeys.has(key(top)))return done(top);
        return{ok:false,msg:fits.length>1?`${L[top]} was already said. For another ${T}, use a first name.`:`${L[top]} was already said. Try another.`}}
      return{ok:false,msg:`Which ${T}? Use a first name too.`}}
  }
  // typos: the closest real player, and only if that match is clear
  const every=fuzzy(s,IDX.pkeys.map(([k,i])=>[k,[i]]),9,i=>nn(DB.players[i]));
  let here=fuzzy(s,IDX.pkeys.filter(([,i])=>fit(i)).map(([k,i])=>[k,[i]]),9,i=>nn(DB.players[i]));
  // equally close to two right answers: the one not yet said, then the better-known one
  if(here.amb){const fr=here.ids.filter(i=>!usedKeys.has(key(i)));const ps=(fr.length?fr:here.ids).sort((a,b)=>(FAME[b]||0)-(FAME[a]||0));
    if(ps.length&&(FAME[ps[0]]||0)>2*((FAME[ps[1]]||0)+1))here={ids:[ps[0]],d:here.d};else if(fr.length&&new Set(fr.map(i=>nn(DB.players[i]))).size===1)here={ids:fr,d:here.d}}
  const ok=!here.amb&&lean(here,every);
  if(ok)return pick(ok.ids);
  if(every.amb||here.amb)return{ok:false,msg:`"${text}" is close to more than one player. Check the spelling.`};
  if(every.ids)return pick(every.ids);
  return{ok:false,unknown:true,msg:`We don't know a player called "${text}". Try again.`};
}
const FIRST={};[['mike','michael'],['chris','christopher'],['tony','anthony'],['nick','nicholas'],['matt','matthew'],['dan','daniel'],['danny','daniel'],['will','william'],['bill','william'],['billy','william'],['bob','robert'],['bobby','robert'],['rob','robert'],['jim','james'],['jimmy','james'],['joe','joseph'],['tom','thomas'],['tommy','thomas'],['steve','steven','stephen'],['pat','patrick'],['ben','benjamin'],['alex','alexander'],['dave','david'],['ed','edward'],['eddie','edward'],['fred','frederick'],['greg','gregory'],['jeff','jeffrey'],['jon','jonathan'],['johnny','john'],['ken','kenneth'],['kenny','kenneth'],['larry','lawrence'],['ron','ronald'],['ronnie','ronald'],['sam','samuel'],['tim','timothy'],['zach','zachary'],['nate','nathan'],['andy','andrew'],['drew','andrew'],['charlie','charles'],['chuck','charles']].forEach(g=>g.forEach(n=>FIRST[n]=g.filter(x=>x!==n)));
const titleCase=s=>s.replace(/\b[a-z]/g,c=>c.toUpperCase());
// closest entries within a typo allowance (spaces ignored; a sound-alike spelling counts as one slip).
// Returns the best distance; ambiguous when two different names are equally close.
function fuzzy(s,entries,maxTol,nameOf){
  const s0=s.replace(/ /g,''),tl=Math.min(maxTol,tolFor(s0.length));if(!tl)return{};
  const ss=sk(s);let best=99,ids=new Set();
  for(const [k,v] of entries){if(!v.length)continue;const k0=k.replace(/ /g,'');if(Math.abs(k0.length-s0.length)>tl)continue;const t=Math.min(tl,tolFor(k0.length));if(!t)continue;
    let d=lev(s0,k0,t+1);if(d>t&&ss.length>=4&&d<=t+1&&sk(k)===ss)d=t;if(d>t||d>best)continue;if(d<best){best=d;ids=new Set()}v.forEach(i=>ids.add(i))}
  if(!ids.size)return{};
  const names=new Set([...ids].map(nameOf));if(names.size>1)return{amb:true,d:best,ids:[...ids]};
  return{ids:[...ids],d:best};
}
// a typo that is closer to a right answer than to any wrong one goes the player's way; ties go to the right answer
function lean(here,every){if(!here.ids)return null;if(every.ids&&every.d<here.d)return null;return here}

// bots: pick an unsaid answer, leaning common or rare by skill
function botPick(q,usedKeys,weights){
  const byTier=[[],[],[],[]];for(const [i,t] of q.tier)if(!usedKeys.has(q.kind+':'+i))byTier[t].push(i);
  const w=byTier.map((l,t)=>l.length?weights[t]:0),sum=w.reduce((a,b)=>a+b,0);if(!sum)return null;
  let r=Math.random()*sum,t=0;while(t<3&&(r-=w[t])>0)t++;while(!byTier[t].length)t++;
  const l=byTier[t];return LISTS[q.kind][l[Math.floor(Math.random()*l.length)]];
}
window.SNCats={same:t=>forms(nn(t)),QS,QI,resolve,botPick,nn,DIFF,src:DB.src};
})();
