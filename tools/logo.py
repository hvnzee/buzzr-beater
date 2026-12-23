# Draws the Hot Rock logo (letters from Lilita One, SIL Open Font License) into game/index.html and docs icons.
# Run: python3 tools/logo.py  (needs: pip install fonttools), then tools/build.py
import os,re,math,random
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
F=TTFont(R+'/tools/LilitaOne.ttf');GS=F.getGlyphSet();CM=F.getBestCmap()
def glyph(ch,h):
    g=GS[CM[ord(ch)]];b=BoundsPen(GS);g.draw(b);x0,y0,x1,y1=b.bounds;H=BoundsPen(GS);GS[CM[ord('H')]].draw(H);k=h/(H.bounds[3]-H.bounds[1])
    p=SVGPathPen(GS,ntos=lambda v:('%.1f'%v).rstrip('0').rstrip('.'));g.draw(TransformPen(p,(k,0,0,-k,-x0*k,h+0*k)));return p.getCommands(),(x1-x0)*k
INK='#070818'
def letter(i,d,x,y,rot,w,h,face,side,ex,crack=''):
    c=f'c{i}'
    return (f'<g transform="translate({x:.1f} {y:.1f}) rotate({rot} {w/2:.1f} {h/2:.1f})"><g class="lt" style="--i:{i}">'
      f'<path d="{d}" transform="translate(0 {ex})" fill="{INK}" stroke="{INK}" stroke-width="24" stroke-linejoin="round"/>'
      f'<path d="{d}" fill="{INK}" stroke="{INK}" stroke-width="24" stroke-linejoin="round"/>'
      +''.join(f'<path d="{d}" transform="translate(0 {e})" fill="{side}" stroke="{side}" stroke-width="7" stroke-linejoin="round"/>' for e in (ex,ex*.5))+
      f'<path d="{d}" fill="url(#{face})" stroke="url(#{face})" stroke-width="7" stroke-linejoin="round"/>'
      f'<clipPath id="{c}"><path d="{d}"/></clipPath><g clip-path="url(#{c})">{crack}<path d="M-10 -10H{w+10:.0f}V{h*.4:.0f}Q{w/2:.0f} {h*.52:.0f} -10 {h*.36:.0f}Z" fill="#fff" opacity=".2"/>'
      f'<path class="shine" d="M-70 -20h34l-40 {h+50:.0f}h-34z" fill="#fff" opacity=".75"/></g></g></g>')
out=[]
# HOT: small and burning, on an arc
hh=104;gap=15;ls=[(c,)+glyph(c,hh) for c in 'HOT'];tw=sum(l[2] for l in ls)+gap*2;x=300-tw/2-34
for i,(c,d,w) in enumerate(ls):
    out.append(letter(i,d,x,[34,20,28][i],[-7,-1,5][i],w,hh,'fHot','#A3123F',11));x+=w+gap
# ROCK: big chipped stone; its O is the ball
rh=158;ball=86;gp=17;R_=glyph('R',rh);C_=glyph('C',rh);K_=glyph('K',rh);tw=R_[1]+C_[1]+K_[1]+ball*2+gp*3-10;x=300-tw/2;y=166
cr={'R':'<path d="M18 160L34 128 26 112 44 92M86 30L104 44 100 60" />','C':'<path d="M6 78L28 84 38 74 52 82M74 160L70 140 84 130"/>','K':'<path d="M16 20L30 40 22 54 36 68M104 160L92 140 98 126"/>'}
def crk(c): return f'<g fill="none" stroke="#5B3FD6" stroke-width="5" stroke-linejoin="bevel">{cr[c]}</g>'
out.append(letter(3,R_[0],x,y,-5,R_[1],rh,'fRock','#4B2BD0',16,crk('R')));bx=x+R_[1]+gp+ball-6;by=y+rh/2+2;x=bx+ball+gp-6
out.append(letter(5,C_[0],x,y,3,C_[1],rh,'fRock','#4B2BD0',16,crk('C')));x+=C_[1]+gp
out.append(letter(6,K_[0],x,y,6,K_[1],rh,'fRock','#4B2BD0',16,crk('K')))
# the ball: burning up as it falls in from the top right
def tongue(ln,wd,a,col,c): # a flame pointing along angle a from the ball's middle
    return f'<g transform="rotate({a})"><path class="fl {c}" d="M{-wd} 0C{-wd} {-ln*.45:.0f} {-wd*.35:.0f} {-ln*.55:.0f} {wd*.1:.0f} {-ln}C{wd*.2:.0f} {-ln*.62:.0f} {wd} {-ln*.5:.0f} {wd} 0Z" fill="{col}"/></g>'
fl=''.join(tongue(l,w,a,INK,'k') for l,w,a in[(196,64,38),(166,50,12),(158,48,66)])+''.join(tongue(l,w,a,'#FF2E4D','a') for l,w,a in[(180,56,38),(150,42,12),(142,40,66)])+''.join(tongue(l,w,a,'#FF7A1A','b') for l,w,a in[(154,46,36),(126,30,14),(122,30,62)])+tongue(130,34,38,'#FFD23A','d')
q=ball
ballsvg=(f'<g transform="translate({bx:.1f} {by:.1f})"><circle class="wave" r="{q}" fill="none" stroke="#FFD23A" stroke-width="10"/><g class="ball"><circle class="halo" r="{q+62}" fill="url(#halo)"/><g class="flames">{fl}</g>'
  f'<circle r="{q+10}" fill="{INK}"/><circle r="{q}" fill="url(#fBall)"/><g class="spin"><g fill="none" stroke="{INK}" stroke-width="10" stroke-linecap="round"><path d="M0 {-q+3}V{q-3}M{-q+3} 0H{q-3}M-54 -64Q-12 0 -54 64M54 -64Q12 0 54 64"/></g>'
  f'<g class="lava" fill="none" stroke="#FFF1A8" stroke-width="4" stroke-linejoin="bevel"><path d="M-70 -34L-52 -28 -44 -40M26 -58L30 -44 44 -38M-30 42L-20 54 -26 68M46 26L58 34 66 28"/></g></g>'
  f'<path d="M-62 -40A74 74 0 0 1 -18 -72" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round" opacity=".85"/></g>'
  +''.join(f'<circle class="spk" r="{[7,5,9,6][i%4]}" fill="{["#FFD23A","#FF7A1A","#FF2E4D","#fff"][i%4]}" style="--x:{math.cos(i*.571+.2)*190:.0f}px;--y:{math.sin(i*.571+.2)*150:.0f}px"/>' for i in range(11))+
  ''.join(f'<circle class="emb" r="{r}" cx="{x_}" cy="{y_}" fill="#FFB52E" style="--d:{d}s"/>' for x_,y_,r,d in[(66,-84,5,0),(104,-60,4,.9),(38,-104,4,1.6),(90,-108,6,2.3)])+'</g>')
rib=(f'<g class="rib"><path d="M92 372L64 396 92 420H150V372ZM508 372L536 396 508 420H450V372Z" fill="#C4005E" stroke="{INK}" stroke-width="10" stroke-linejoin="round"/><path d="M116 360H484V410H116Z" fill="#FF007A" stroke="{INK}" stroke-width="10" stroke-linejoin="round"/>')
word='TRIVIA PARTY';th=26;x=0;ps=[]
for c in word:
    if c==' ': x+=15;continue
    d,w=glyph(c,th);ps.append((d,x));x+=w+7.5
rib+=f'<g transform="translate({300-(x-7.5)/2:.1f} 372)" fill="#fff">'+''.join(f'<path d="{d}" transform="translate({a:.1f} 0)"/>' for d,a in ps)+'</g></g>'
defs=('<defs><linearGradient id="fHot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF07A"/><stop offset=".45" stop-color="#FFB01F"/><stop offset="1" stop-color="#FF3D2E"/></linearGradient>'
 '<linearGradient id="fRock" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#E4E0FF"/><stop offset="1" stop-color="#A99BFF"/></linearGradient>'
 '<radialGradient id="fBall" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#FFC04A"/><stop offset=".5" stop-color="#FF6A13"/><stop offset="1" stop-color="#C2210F"/></radialGradient>'
 '<radialGradient id="halo"><stop offset=".45" stop-color="#FF7A1A" stop-opacity=".7"/><stop offset="1" stop-color="#FF2E4D" stop-opacity="0"/></radialGradient></defs>')
svg=f'<svg class="logo" viewBox="0 -6 600 440" aria-hidden="true">{defs}<g class="shake">{"".join(out[:3])}{out[3]}{out[4]}{out[5]}{ballsvg}{rib}</g></svg>'
p=R+'/game/index.html';s=open(p).read()
block='<h1 class="lg"><button type="button" id="logo" aria-label="Hot Rock. Play the logo animation again">'+svg+'</button></h1>'
s,n=re.subn(r'<h1[ >].*?</h1>',lambda m:block,s,count=1,flags=re.S);assert n==1
s,n2=re.subn(r'<p class="tag">.*?</p>','<p class="tag">Name it, pass it, don\'t get caught holding the ball.</p>',s,count=1)
if "$('logo').onclick" not in s:
    a="$('msolo').onclick=";assert s.count(a)==1
    s=s.replace(a,"$('logo').onclick=()=>{const l=$('logo'),n=l.firstElementChild.cloneNode(true);l.replaceChildren(n)};\n"+a)
    a="$('solostats').hidden=p;";assert s.count(a)==1
    s=s.replace(a,a+"document.body.classList.toggle('daily',!p);")
open(p,'w').write(s)
# square icon: just the ball
ic=re.sub(r'<circle class="(wave|spk|emb)".*?/>','',ballsvg);ic=re.sub(r'translate\([^)]*\)','translate(-8 14)',ic,count=1)
open(R+'/game/icon.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-128 -128 256 256">{defs}<rect x="-128" y="-128" width="256" height="256" rx="56" fill="#14103C"/><g transform="scale(.86)">{ic}</g></svg>')
print('logo',len(svg))
