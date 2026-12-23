# Builds the website from the game's own files (so both versions share one game). Run: python3 tools/build.py
import os,shutil,re
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));G=os.path.join(R,'game');P=os.path.join(R,'docs')
for f in os.listdir(G):
    if f.endswith(('.js','.css','.svg','.png')) and f!='party.js': shutil.copy(os.path.join(G,f),P)
def sub(s,a,b):
    assert s.count(a)==1,(s.count(a),a); return s.replace(a,b)
s=open(G+'/party.js').read()
s=sub(s,'Multiplayer needs you signed in to claude.ai on this page.','Could not connect. Check your internet, then reload the page.')
s=sub(s,"msg(db?'Sign in to claude.ai to play with friends.':'Multiplayer is connecting...',!db)","msg('Could not connect. Check your internet, then reload the page.',1)")
s=sub(s,' For basics prompts, and for brand-new players on "this season" prompts, an answer we haven\'t listed goes to Claude as the referee, and the fuse pauses while it decides.','')
open(P+'/party.js','w').write(s)
h=open(G+'/index.html').read()
h=re.sub(r'<meta name="claude:search"[^>]*>','<meta name="description" content="Hot Rock: a fast NBA trivia party game. Share a room code and name an answer before the ball blows. Free, no account needed.">\n<link rel="icon" type="image/svg+xml" href="icon.svg">\n<link rel="apple-touch-icon" href="icon.png">\n<meta name="theme-color" content="#0B0E26">\n<meta property="og:image" content="https://hvnzee.github.io/buzzr-beater/share.png">\n<meta name="twitter:card" content="summary_large_image">\n<meta property="og:title" content="HOT ROCK">\n<meta property="og:description" content="NBA trivia hot potato. Share a room code and name an answer before the ball blows.">',h)
h=sub(h,'<script src="sfx.js"></script>','<script src="vendor/supabase.js"></script>\n<script src="config.js"></script>\n<script src="backend.js"></script>\n<script src="sfx.js"></script>')
open(P+'/index.html','w').write(h)
print('built',sorted(os.listdir(P)))
