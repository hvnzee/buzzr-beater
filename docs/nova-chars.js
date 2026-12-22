// Supernova League: vector characters, modular wardrobe, and Supernova Ball skins.
// Everything is drawn as inline SVG with thick ink outlines and flat cel shading.
(function(){
'use strict';
const INK='#070818',SW=4;
let uidN=0;const uid=p=>p+(++uidN);
// shape helpers: every shape gets the ink outline unless told otherwise
const st=(f,w=SW)=>`fill="${f}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const P=(d,f,w)=>`<path d="${d}" ${st(f,w)}/>`;
const C=(x,y,r,f,w)=>`<circle cx="${x}" cy="${y}" r="${r}" ${st(f,w)}/>`;
const E=(x,y,rx,ry,f,w)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" ${st(f,w)}/>`;
const R=(x,y,w,h,rx,f,sw)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" ${st(f,sw)}/>`;
const N=(d,f,o=1)=>`<path d="${d}" fill="${f}" opacity="${o}"/>`; // no outline: shading and highlights
const shade=(c,a=.28)=>`color-mix(in srgb,${c} ${Math.round((1-a)*100)}%,#1a0a3a)`;
const lite=(c,a=.35)=>`color-mix(in srgb,${c} ${Math.round((1-a)*100)}%,#fff)`;

// jersey colors (open wardrobe: all free)
const COLORS=[['Electric cyan','#00F0FF'],['Supernova orange','#FF5500'],['Plasma magenta','#FF007A'],['Championship gold','#FFD700'],['Cosmic indigo','#3B3FD8'],['Moon white','#F2F4FF'],['Void black','#1B1D33'],['Aurora green','#3DFF8F']];
const light=c=>['#F2F4FF','#FFD700','#00F0FF','#3DFF8F'].includes(c);

// ---------- pixel engine ----------
// A 32 x 44 grid. Shapes paint cells; outline and cel shading are worked out from the filled cells,
// then each layer is drawn as merged runs of crisp SVG rects.
const GW=32,GH=44;
function Grid(){this.c=new Map()}
Grid.prototype={
  set(x,y,col,l='b'){x=Math.round(x);y=Math.round(y);if(x<0||y<-6||x>=GW||y>=GH||!col)return;this.c.set(x+','+y,[col,l])},
  get(x,y){return this.c.get(x+','+y)},
  rect(x0,y0,x1,y1,col,l){for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)this.set(x,y,col,l)},
  ell(cx,cy,rx,ry,col,l){for(let y=Math.floor(cy-ry);y<=Math.ceil(cy+ry);y++)for(let x=Math.floor(cx-rx);x<=Math.ceil(cx+rx);x++){const d=((x-cx)/(rx+.35))**2+((y-cy)/(ry+.35))**2;if(d<=1)this.set(x,y,col,l)}},
  line(x0,y0,x1,y1,col,l,w=1){const n=Math.max(Math.abs(x1-x0),Math.abs(y1-y0))||1;for(let i=0;i<=n;i++){const x=x0+(x1-x0)*i/n,y=y0+(y1-y0)*i/n;for(let k=0;k<w;k++)this.set(x+k,y,col,l)}},
  tri(ax,ay,bx,by,cx,cy,col,l){const x0=Math.min(ax,bx,cx),x1=Math.max(ax,bx,cx),y0=Math.min(ay,by,cy),y1=Math.max(ay,by,cy);
    const s=(px,py,qx,qy,rx,ry)=>(px-rx)*(qy-ry)-(qx-rx)*(py-ry);
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const d1=s(x,y,ax,ay,bx,by),d2=s(x,y,bx,by,cx,cy),d3=s(x,y,cx,cy,ax,ay);if(!((d1<0||d2<0||d3<0)&&(d1>0||d2>0||d3>0)))this.set(x,y,col,l)}},
  // recolor only cells already painted with one of the given colors (e.g. the jersey over the torso)
  over(x0,y0,x1,y1,from,col,l){for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const v=this.get(x,y);if(v&&from.includes(v[0]))this.set(x,y,col,l||v[1])}},
};
const dk=(c,a=.3)=>mix(c,'#1a0a3a',a),lt=(c,a=.35)=>mix(c,'#ffffff',a);
function mix(a,b,t){const p=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));const A=p(a),B=p(b);return '#'+A.map((v,i)=>Math.round(v+(B[i]-v)*t).toString(16).padStart(2,'0')).join('')}
function render(g,cls){
  // cel shading: body-ish cells on the right/bottom edge get a darker tone, top-left edge a highlight
  const shadeable=new Set(g.skin||[]),out=new Map(g.c);
  for(const [k,[col,l]] of g.c){if(!shadeable.has(col)||l!=='b')continue;const [x,y]=k.split(',').map(Number);
    const R=g.get(x+1,y),B=g.get(x,y+1),L=g.get(x-1,y),T=g.get(x,y-1);
    if(!R||!B||(R&&R[0]!==col&&!shadeable.has(R[0])))out.set(k,[dk(col,.32),l]);else if(!L||!T)out.set(k,[lt(col,.3),l])}
  // ink outline around everything except floating glow bits
  for(const k of g.c.keys()){const [x,y]=k.split(',').map(Number);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const kk=(x+dx)+','+(y+dy);if(!g.c.has(kk)&&!out.has(kk)){const v=g.c.get(k);if(v[1]!=='fx')out.set(kk,[INK,v[1]==='eye'?'b':v[1]==='spin'?'spin':v[1]])}}}
  const layers={};for(const [k,[col,l]] of out){(layers[l]=layers[l]||[]).push([...k.split(',').map(Number),col])}
  const runs=list=>{const rows={};list.forEach(([x,y,c])=>{(rows[y]=rows[y]||[]).push([x,c])});let r='';
    for(const y in rows){const row=rows[y].sort((a,b)=>a[0]-b[0]);for(let i=0;i<row.length;){let j=i;while(j+1<row.length&&row[j+1][0]===row[j][0]+1&&row[j+1][1]===row[i][1])j++;r+=`<rect x="${row[i][0]}" y="${y}" width="${j-i+1}" height="1" fill="${row[i][1]}"/>`;i=j+1}}return r};
  const order=['fx','b','eye','spin','fl'];
  return `<svg viewBox="-1 -7 ${GW+2} ${GH+7}" shape-rendering="crispEdges" class="${cls}" aria-hidden="true"><g class="bod">${order.filter(l=>layers[l]).map(l=>`<g class="L-${l}">${runs(layers[l])}</g>`).join('')}</g></svg>`;
}
// 3x5 pixel digits for jersey numbers
const DIG=['111101101101111','010110010010111','111001111100111','111001111001111','101101111001001','111100111001111','111100111101111','111001010010010','111101111101111','111101111001111'];
function digits(g,str,cx,y,col){const w=str.length*4-1,x0=Math.round(cx-w/2);[...str].forEach((d,i)=>{const m=DIG[+d]||DIG[0];for(let k=0;k<15;k++)if(m[k]==='1')g.set(x0+i*4+k%3,y+Math.floor(k/3),col,'b')})}
const eyeDot=(g,x,y,big)=>{if(big){g.rect(x,y,x+1,y+1,'#ffffff','eye');g.set(x+1,y+1,INK,'eye');g.set(x+1,y,INK,'eye')}else{g.set(x,y,'#ffffff','eye');g.set(x+1,y,INK,'eye')}};

// ---------- the crew (original characters) ----------
// each draws its body; hd = head box for add-ons, torso/shorts boxes for the uniform, feet for kicks
const CHARS=[
{n:'Krunch',d:'Hulking moon-rock brute. Tiny head, huge mitts, never moves out of the paint.',col:'#3FC1A5',
 hd:{cx:16,cy:11,rx:4,ry:4},torso:[7,16,24,28],shorts:[9,28,22,31],feet:[[9,38],[18,38]],
 draw(g,c){g.ell(16,19,11,5,c.col);g.rect(7,18,24,28,c.col);g.rect(1,17,5,30,c.col);g.rect(26,17,30,30,c.col);g.ell(3,32,3,3,dk(c.col,.15));g.ell(28,32,3,3,dk(c.col,.15));
   g.rect(10,31,14,37,c.col);g.rect(17,31,21,37,c.col);g.ell(16,11,4,4,c.col);
   g.set(4,22,dk(c.col,.4));g.set(27,25,dk(c.col,.4));g.set(9,20,dk(c.col,.4))},
 face(g,c){eyeDot(g,13,10,0);eyeDot(g,17,10,0);g.rect(13,13,19,13,INK,'b');g.set(14,13,'#ffffff');g.set(18,13,'#ffffff');g.line(12,8,14,9,INK,'b');g.line(20,8,18,9,INK,'b')}},
{n:'Zib',d:'Pocket-size gremlin with satellite-dish ears. Hears every bad pass coming.',col:'#FF4FA3',
 hd:{cx:16,cy:21,rx:6,ry:5},torso:[11,27,21,33],shorts:[11,33,21,35],feet:[[11,40],[18,40]],
 draw(g,c){g.tri(11,19,2,12,9,23,c.col);g.tri(21,19,30,12,23,23,c.col);g.tri(10,19,5,15,9,21,lt(c.col,.45));g.tri(22,19,27,15,23,21,lt(c.col,.45));
   g.ell(16,21,6,5,c.col);g.rect(11,27,21,33,c.col);g.rect(8,28,10,34,c.col);g.rect(22,28,24,34,c.col);g.rect(12,34,14,39,c.col);g.rect(18,34,20,39,c.col)},
 face(g,c){eyeDot(g,12,19,1);eyeDot(g,18,19,1);g.rect(13,24,19,24,INK,'b');g.set(13,23,INK);g.set(19,23,INK);g.set(15,25,'#ffffff');g.set(17,25,'#ffffff')}},
{n:'Stretch-O',d:'Noodle-limbed lime alien with eyes on stalks. Blocks shots from orbit.',col:'#A6E83C',
 hd:{cx:16,cy:8,rx:4,ry:4},torso:[11,14,21,26],shorts:[11,26,21,29],feet:[[11,39],[18,39]],
 draw(g,c){g.line(13,4,11,0,c.col,'b');g.line(19,4,21,0,c.col,'b');g.ell(16,8,4,4,c.col);g.rect(15,12,17,14,c.col);g.rect(11,14,21,26,c.col);
   g.rect(8,15,9,31,c.col);g.rect(23,15,24,31,c.col);g.rect(12,29,14,38,c.col);g.rect(18,29,20,38,c.col)},
 face(g,c){g.ell(11,1,1,1,'#ffffff','eye');g.set(11,1,INK,'eye');g.ell(21,1,1,1,'#ffffff','eye');g.set(21,1,INK,'eye');g.rect(14,10,18,10,INK,'b');g.set(15,11,INK);g.set(17,11,INK)}},
{n:'Bloop',d:'Round space-toad. Swallows rebounds whole, burps them back out.',col:'#40B4FF',
 hd:{cx:16,cy:19,rx:9,ry:6},torso:[7,27,25,33],shorts:[8,33,24,35],feet:[[9,40],[18,40]],
 draw(g,c){g.ell(16,25,11,10,c.col);g.ell(10,15,3,3,c.col);g.ell(22,15,3,3,c.col);g.ell(16,30,6,3,lt(c.col,.4));g.rect(3,26,5,30,c.col);g.rect(27,26,29,30,c.col);
   g.rect(10,34,14,39,c.col);g.rect(18,34,22,39,c.col)},
 face(g,c){g.rect(9,14,11,16,'#ffffff','eye');g.rect(10,15,11,16,INK,'eye');g.rect(21,14,23,16,'#ffffff','eye');g.rect(22,15,23,16,INK,'eye');
   g.line(8,22,24,22,INK,'b');g.set(7,21,INK);g.set(25,21,INK);g.rect(10,23,22,23,'#FF6F9A')}},
{n:'Vortok',d:'Four-eyed horned bruiser. Sees the whole court at once and still trash-talks.',col:'#D9B84A',
 hd:{cx:16,cy:11,rx:6,ry:5},torso:[8,17,23,30],shorts:[9,30,22,32],feet:[[9,40],[18,40]],
 draw(g,c){g.tri(10,8,6,1,12,7,'#5B4BC4');g.tri(22,8,26,1,20,7,'#5B4BC4');g.ell(16,11,6,5,c.col);g.rect(8,17,23,30,c.col);g.ell(16,18,9,3,c.col);
   g.rect(4,18,7,31,c.col);g.rect(24,18,27,31,c.col);g.rect(10,32,14,39,c.col);g.rect(17,32,21,39,c.col)},
 face(g,c){eyeDot(g,12,9,0);eyeDot(g,18,9,0);eyeDot(g,13,12,0);eyeDot(g,17,12,0);g.rect(12,14,20,14,INK,'b');g.set(13,15,'#ffffff');g.set(19,15,'#ffffff')}},
{n:'Sizzle',d:'Hothead imp with a flame mohawk. Literally on fire from three.',col:'#FF7A2A',
 hd:{cx:16,cy:16,rx:5,ry:5},torso:[11,22,21,31],shorts:[11,31,21,33],feet:[[11,40],[18,40]],
 draw(g,c){g.tri(11,14,7,10,12,17,c.col);g.tri(21,14,25,10,20,17,c.col);g.ell(16,16,5,5,c.col);g.rect(11,22,21,31,c.col);g.rect(8,23,10,31,c.col);g.rect(22,23,24,31,c.col);
   g.rect(12,34,14,39,c.col);g.rect(18,34,20,39,c.col);g.line(21,31,27,35,c.col,'b');g.tri(26,33,29,33,28,37,'#FFD700')},
 face(g,c){eyeDot(g,13,15,0);eyeDot(g,17,15,0);g.line(12,13,14,14,INK,'b');g.line(20,13,18,14,INK,'b');g.rect(14,19,18,19,INK,'b');g.set(18,18,INK)},
 fx(g){g.tri(12,11,16,2,20,11,'#FFD700','fl');g.tri(14,11,16,6,18,11,'#FFF6C2','fl')}},
{n:'Moonpie',d:'Fluffy lavender yeti. Soft hands, softer jump shot, loudest roar.',col:'#C9BCFF',
 hd:{cx:16,cy:11,rx:7,ry:6},torso:[7,17,24,30],shorts:[9,30,22,32],feet:[[9,40],[18,40]],
 draw(g,c){g.ell(16,11,7,6,c.col);for(let x=9;x<=23;x+=2)g.set(x,4,c.col);g.rect(7,17,24,30,c.col);for(let y=17;y<=30;y+=2){g.set(6,y,c.col);g.set(25,y,c.col)}
   g.rect(3,18,6,30,c.col);g.rect(25,18,28,30,c.col);g.set(2,29,c.col);g.set(29,29,c.col);g.rect(10,32,14,39,c.col);g.rect(17,32,21,39,c.col);g.ell(16,12,4,3,lt(c.col,.55))},
 face(g,c){eyeDot(g,13,10,0);eyeDot(g,17,10,0);g.rect(14,13,18,14,INK,'b');g.set(14,15,'#ffffff');g.set(18,15,'#ffffff')}},
];

// ---------- wardrobe ----------
// add-ons: funny stuff for the head. 'ball' replaces the head with a basketball.
const HEADGEAR=[
 {n:'None'},{n:'Basketball head'},{n:'Googly eyes'},{n:'Clown nose'},{n:'Propeller beanie'},{n:'Mohawk'},{n:'Third eye'},
 {n:'Antenna bobbles'},{n:'Big mustache'},{n:'Neon sweatband'},{n:'Cracked space helmet'},{n:'Championship halo'}];
function addon(g,i,h,c){const {cx,cy,rx,ry}=h,top=Math.round(cy-ry);
  if(i===2){g.ell(cx-2.5,cy-1,2,2,'#ffffff','eye');g.ell(cx+2.5,cy-1,2,2,'#ffffff','eye');g.set(cx-2,cy,INK,'eye');g.set(cx+3,cy-1,INK,'eye')}
  if(i===3){g.ell(cx,cy+1,1.3,1.3,'#FF2A3A','b')}
  if(i===4){g.ell(cx,top,rx-.5,2,'#FF5500','b');g.rect(cx-rx+1,top+1,cx+rx-1,top+1,'#FFD700','b');g.set(cx,top-3,INK,'b');g.set(cx,top-2,INK,'b');g.rect(cx-4,top-4,cx-1,top-4,'#00F0FF','spin');g.rect(cx+1,top-4,cx+4,top-4,'#FF007A','spin')}
  if(i===5){for(let k=-2;k<=2;k++)g.rect(cx+k*1,top-3+Math.abs(k),cx+k*1,top,k%2?'#FF007A':'#FFD700','b')}
  if(i===6){g.ell(cx,top+2,1.4,1.4,'#ffffff','eye');g.set(cx,top+2,INK,'eye')}
  if(i===7){g.line(cx-2,top,cx-4,top-4,INK,'b');g.line(cx+2,top,cx+4,top-4,INK,'b');g.ell(cx-4,top-5,1,1,'#3DFF8F','b');g.ell(cx+4,top-5,1,1,'#FF007A','b')}
  if(i===8){g.rect(cx-4,cy+2,cx+4,cy+2,'#2A1A10','b');g.set(cx-5,cy+3,'#2A1A10','b');g.set(cx+5,cy+3,'#2A1A10','b')}
  if(i===9){g.rect(cx-rx,top+1,cx+rx,top+2,'#3DFF8F','b');g.rect(cx-rx,top+1,cx-rx+1,top+2,'#00F0FF','b')}
  if(i===10){for(let y=cy-ry-2;y<=cy+ry+2;y++)for(let x=cx-rx-2;x<=cx+rx+2;x++){const d=((x-cx)/(rx+2.6))**2+((y-cy)/(ry+2.6))**2;if(d<=1&&d>.78)g.set(x,y,'#BFF7FF','fx')}g.line(cx+rx,top,cx+rx-2,top+3,'#ffffff','fx');g.rect(cx-rx,cy+ry+2,cx+rx,cy+ry+2,'#C9D0F0','b')}
  if(i===11){g.rect(cx-3,top-4,cx+3,top-4,'#FFD700','fx');g.set(cx-4,top-3,'#FFD700','fx');g.set(cx+4,top-3,'#FFD700','fx');g.rect(cx-3,top-2,cx+3,top-2,'#FFD700','fx')}}
function ballHead(g,h){const {cx,cy}=h,r=Math.max(5,Math.min(7,Math.max(h.rx,h.ry)+1));
  // clear the old head area and swap in a basketball with a face
  for(const k of [...g.c.keys()]){const [x,y]=k.split(',').map(Number);if(((x-cx)/(r+1.5))**2+((y-cy)/(r+1.5))**2<=1&&y<=cy+r)g.c.delete(k)}
  g.ell(cx,cy,r,r,'#FF7A1A','b');g.line(cx-r,cy,cx+r,cy,'#7A2A00','b');g.line(cx,cy-r,cx,cy+r,'#7A2A00','b');
  g.line(cx-r+2,cy-r+1,cx-r+2,cy+r-1,'#7A2A00','b');g.line(cx+r-2,cy-r+1,cx+r-2,cy+r-1,'#7A2A00','b');
  g.rect(cx-3,cy-2,cx-2,cy-1,'#ffffff','eye');g.set(cx-2,cy-1,INK,'eye');g.rect(cx+2,cy-2,cx+3,cy-1,'#ffffff','eye');g.set(cx+3,cy-1,INK,'eye');
  g.rect(cx-2,cy+2,cx+2,cy+2,INK,'b');g.set(cx-3,cy+1,INK,'b');g.set(cx+3,cy+1,INK,'b');g.set(cx-2,cy-r+1,'#FFB070','b')}
const JERSEYS=[{n:'Throwback galactic city edition'},{n:'Holographic mesh tank'},{n:'Varsity space jacket'},{n:'Classic tank'}];
const KICKS=[{n:'Jet-propulsion high-tops'},{n:'Moon-boot sneakers'},{n:'Plasma-trail hover soles'}];
function kicks(g,f,x,y){
  if(f===0){g.rect(x,y-2,x+4,y,'#F2F4FF','b');g.rect(x,y,x+5,y,'#FF5500','b');g.set(x+1,y-1,'#FF007A','b');g.rect(x+1,y+1,x+3,y+1,'#FFD700','fx');g.set(x+2,y+2,'#FF5500','fx')}
  if(f===1){g.rect(x-1,y-3,x+5,y,'#C9D0F0','b');g.rect(x-1,y,x+5,y,'#7D86B8','b');g.set(x+1,y-2,INK,'b');g.set(x+3,y-2,INK,'b')}
  if(f===2){g.rect(x,y-2,x+5,y-1,'#1B1D33','b');g.rect(x,y,x+5,y,'#00F0FF','b');g.rect(x,y+2,x+5,y+2,'#00F0FF','fx')}}
function uniform(g,c,av){
  const col=COLORS[av.c][1],skin=[c.col,dk(c.col,.15),lt(c.col,.4),lt(c.col,.45),lt(c.col,.55)],[x0,y0,x1,y1]=c.torso,[s0,t0,s1,t1]=c.shorts,sty=av.j;
  const trim=sty===2?'#F2F4FF':light(col)?'#1B1D33':'#FFD700';
  g.over(x0,y0,x1,y1,skin,col);g.over(s0,t0,s1,t1,skin,dk(col,.18));
  // arm holes: keep skin at the sides of tanks; varsity jackets get sleeves
  if(sty!==2){g.over(x0,y0,x0+1,y0+3,[col],c.col);g.over(x1-1,y0,x1,y0+3,[col],c.col)}
  if(sty===2){g.over(x0-4,y0,x0-1,y0+6,skin,'#F2F4FF');g.over(x1+1,y0,x1+4,y0+6,skin,'#F2F4FF')}
  const mid=Math.round((x0+x1)/2);g.set(mid,y0,trim);g.set(mid-1,y0,trim);g.set(mid+1,y0,trim);g.set(mid,y0+1,trim);
  if(sty===0){g.over(x0,y1,x1,y1,[col],trim);g.over(s0,t1,s1,t1,[dk(col,.18)],trim)}
  if(sty===1){for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const v=g.get(x,y);if(v&&v[0]===col&&(x+y)%2===0)g.set(x,y,(x+y)%4===0?'#FF007A':'#00F0FF')}}
  if(sty===2)g.over(mid,y0+2,mid,y1,[col],INK);
  const h=y1-y0,num=fmtNum(av.n),ny=y0+Math.max(2,Math.round(h/2)-2);
  if(sty===1){const w=num.length*4;g.rect(Math.round(mid+.5-w/2),ny-1,Math.round(mid+.5-w/2)+w,ny+5,INK,'b')}
  if(x1-x0>=8&&h>=6)digits(g,num,sty===2?mid+3:mid+.5,ny,sty!==1&&light(col)?INK:'#ffffff');
  g.skin=skin}
const fmtNum=n=>{const s=String(n??'').replace(/\D/g,'').slice(0,2);return s===''?'0':s};

// whole avatar. av = {k character, c jersey color, j jersey style, n number, h add-on, f kicks}
const CACHE=new Map();
function avatar(av,cls='spr'){
  av=norm(av);const key=JSON.stringify(av)+cls;if(CACHE.has(key))return CACHE.get(key);
  const c=CHARS[av.k],g=new Grid();
  c.draw(g,c);uniform(g,c,av);c.feet.forEach(([x,y])=>kicks(g,av.f,x,y));
  if(av.h===1)ballHead(g,c.hd);else{c.face(g,c);if(c.fx&&av.h!==10)c.fx(g)}
  if(av.h>1)addon(g,av.h,c.hd,c);
  g.skin=[...(g.skin||[]),c.col];
  const out=render(g,`${cls} nchar pix k${av.k} h${av.h}`);if(CACHE.size>400)CACHE.clear();CACHE.set(key,out);return out}
// the look each character comes with when picked
const DEFAULT_KIT=[{h:0,j:3,f:1},{h:7,j:1,f:0},{h:4,j:0,f:2},{h:3,j:3,f:0},{h:0,j:2,f:1},{h:5,j:0,f:0},{h:9,j:1,f:1}];
function norm(av){av=av||{};const m=(v,n)=>Math.abs(v|0)%n;
  return{k:m(av.k,CHARS.length),c:m(av.c,COLORS.length),j:m(av.j,JERSEYS.length),h:m(av.h,HEADGEAR.length),f:m(av.f,KICKS.length),n:fmtNum(av.n)}}
function randomAv(taken=[]){const free=CHARS.map((_,i)=>i).filter(i=>!taken.includes(i)),from=free.length?free:CHARS.map((_,i)=>i);const k=from[Math.floor(Math.random()*from.length)],r=n=>Math.floor(Math.random()*n);return{k,c:r(COLORS.length),...DEFAULT_KIT[k],h:r(3)?DEFAULT_KIT[k].h:r(HEADGEAR.length),n:String(r(100)).padStart(r(2)?1:2,'0')}}

// ---------- Supernova Ball skins ----------
// Cracks (.crk) glow brighter and wider as the fuse burns; .crk2 are new fractures that open late;
// .flr are solar flares; the .bspin group spins faster and faster.
const BALLS=[
 {n:'Classic Plasma Core',core:['#FFF6C2','#FFD700','#FF5500'],plate:'#1A1024',plate2:'#2C1A3C',crack:'#FFB000',flare:'#FF5500'},
 {n:'Cracked Magma Planetoid',core:['#FFE0A0','#FF7A00','#C21800'],plate:'#3A1A12',plate2:'#5A2A1A',crack:'#FF4A00',flare:'#FF2A00',craters:1},
 {n:'Glowing Dyson Sphere',core:['#FFFFFF','#9BFBFF','#00B8D4'],plate:'#2A2F55',plate2:'#4A5288',crack:'#00F0FF',flare:'#00F0FF',grid:1},
 {n:'Retro ABA Red-White-Blue Asteroid',core:['#FFF6C2','#FFD700','#FF9A00'],plate:'#C8102E',plate2:'#1D3FAE',crack:'#FFD700',flare:'#FFD700',aba:1},
 {n:'Black Hole Vortex',core:['#FFFFFF','#FF4FB0','#5B0C8A'],plate:'#05030C',plate2:'#160A2A',crack:'#FF007A',flare:'#B44DFF',vortex:1},
];
function ball(skin=0){
  const s=BALLS[Math.abs(skin|0)%BALLS.length],id=uid('b');
  const flares=Array.from({length:10},(_,i)=>{const a=i*36,l=i%2?80:94,w=i%2?6:9;return `<path d="M0 -42 L${w} -${l*.9} L0 -${l} L-${w} -${l*.9} Z" transform="rotate(${a})"/>`}).join('');
  // plates: the ball surface is dark obsidian; the basketball seams are the main glowing cracks
  let plates=`<circle r="48" fill="${s.plate}"/>`;
  if(s.aba)plates=`<circle r="48" fill="#F4F4F4"/><path d="M-48 -14 A48 48 0 0 1 48 -14 L48 -48 L-48 -48 Z" fill="${s.plate}"/><path d="M-48 16 L48 16 L48 48 L-48 48 Z" fill="${s.plate2}"/>`;
  const facets=`<path d="M-30 -36 L-8 -30 L-14 -10 L-38 -14 Z M10 -40 L32 -30 L26 -8 L6 -14 Z M-40 8 L-18 4 L-14 26 L-32 34 Z M14 6 L36 2 L38 22 L20 32 Z M-8 34 L10 30 L14 46 L-10 46 Z" fill="${s.aba?'#00000018':s.plate2}" opacity="${s.aba?1:.9}"/>`;
  const crat=s.craters?`<g fill="${s.plate2}" stroke="#00000055" stroke-width="2"><circle cx="-22" cy="-22" r="6"/><circle cx="24" cy="20" r="8"/><circle cx="-26" cy="24" r="4"/></g>`:'';
  const grid=s.grid?`<g fill="none" stroke="${s.plate2}" stroke-width="2.5"><path d="M-48 0 H48 M-42 -24 H42 M-42 24 H42 M0 -48 V48 M-24 -42 V42 M24 -42 V42"/></g>`:'';
  const vort=s.vortex?`<g fill="none" stroke="${s.plate2}" stroke-width="5"><path d="M0 0 C10 -20 30 -18 36 0 M0 0 C-10 20 -30 18 -36 0 M0 0 C20 10 18 30 0 36 M0 0 C-20 -10 -18 -30 0 -36"/></g>`:'';
  const seams=`M-48 0 H48 M0 -48 V48 M-34 -34 C-14 -14 -14 14 -34 34 M34 -34 C14 -14 14 14 34 34`;
  const frac=`M-8 -30 L-18 -18 L-12 -6 M20 -20 L30 -8 L24 6 M-24 14 L-14 22 L-20 36 M12 22 L22 30 L18 42 M-40 -10 L-30 -4`;
  const ring=s.vortex?`<ellipse rx="66" ry="16" fill="none" stroke="#FF007A" stroke-width="5" opacity=".9" transform="rotate(-18)" class="aring"/><ellipse rx="66" ry="16" fill="none" stroke="#fff" stroke-width="1.5" opacity=".8" transform="rotate(-18)"/>`:'';
  return `<svg viewBox="-100 -100 200 200" class="sball skin${skin|0}" aria-hidden="true"><defs><radialGradient id="${id}c"><stop offset="0" stop-color="${s.core[0]}"/><stop offset=".45" stop-color="${s.core[1]}"/><stop offset="1" stop-color="${s.core[2]}"/></radialGradient><clipPath id="${id}k"><circle r="48"/></clipPath><filter id="${id}g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter></defs>`
   +`<g class="flr" fill="${s.flare}">${flares}</g>`
   +`<circle r="54" fill="url(#${id}c)" class="halo2" opacity=".55" filter="url(#${id}g)"/>`
   +(s.vortex?`<g class="behind">${ring}</g>`:'')
   +`<g class="bspin"><g clip-path="url(#${id}k)">${plates}${facets}${crat}${grid}${vort}`
   +`<path d="${seams}" fill="none" stroke="url(#${id}c)" stroke-width="7" class="crkglow" filter="url(#${id}g)"/>`
   +`<path d="${seams}" fill="none" stroke="${s.crack}" class="crk" stroke-linecap="round"/>`
   +`<path d="${frac}" fill="none" stroke="${s.core[1]}" class="crk2" stroke-linecap="round" stroke-linejoin="round"/></g></g>`
   +`<path d="M-30 -30 A40 40 0 0 1 4 -44" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" opacity=".55"/>`
   +`<circle r="48" fill="none" stroke="${INK}" stroke-width="5"/>`
   +(s.vortex?`<path d="M-62 -2 A66 16 0 0 0 62 2" fill="none" stroke="#FF007A" stroke-width="5" transform="rotate(-18)"/>`:'')
   +`</svg>`;
}
// the nebula heart icon
const heart=(on,bonus)=>`<svg viewBox="0 0 24 22" class="hrt${on?'':' off'}${bonus?' bon':''}" aria-hidden="true"><path d="M12 20 C4 14 1 10 2 6 C3 2 8 1 12 5 C16 1 21 2 22 6 C23 10 20 14 12 20 Z" fill="${on?(bonus?'#FFD700':'#FF007A'):'#2A2D55'}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>${on?'<path d="M6 6 Q7 4 9 5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/>':''}</svg>`;

window.NC={CHARS,COLORS,HEADGEAR,JERSEYS,KICKS,BALLS,DEFAULT_KIT,avatar,ball,heart,norm,randomAv,fmtNum,INK};
})();
