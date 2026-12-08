import math, random, sys
random.seed(11)
W,H=960,540
L='#f4efe6'; V='#d9d2e9'; D='#a99fc4'; B='#5b5478'; K='#2a2540'; S='#e3c29e'; F='#c98f78'; A='#f2b65a'; G='#ffe7a3'
def r(x,y,w,h,c,cls=''):
    if w<=0 or h<=0: return ''
    return f'<rect x="{int(x)}" y="{int(y)}" width="{int(w)}" height="{int(h)}" fill="{c}"' + (f' class="{cls}"' if cls else '') + '/>'
def pat(i,c): return f'<pattern id="{i}" width="2" height="2" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="{c}"/><rect x="1" y="1" width="1" height="1" fill="{c}"/></pattern>'
defs=''.join(pat(i,c) for i,c in [('pl',L),('pv',V),('pd',D),('pf',F),('pb',B)])
def cloud(cx,y,w,h,c,under):
    # a lumpy bank: union of three flattened ellipses, one rect per 2-unit row, a dithered underside
    lumps=[(cx-w*0.22,w*0.30,h*0.85),(cx+w*0.05,w*0.34,h),(cx+w*0.28,w*0.24,h*0.7)]
    out=[]; rows=int(h//2)
    for i in range(rows):
        yy=i*2; lo=1e9; hi=-1e9
        for lx,lw,lh in lumps:
            top=h-lh
            if yy<top: continue
            t=(yy-top)/lh                      # 0 at the lump's top, 1 at the base
            half=lw*math.sqrt(max(0,1-(1-t)**2))*1.6
            lo=min(lo,lx-half); hi=max(hi,lx+half)
        if hi<lo: continue
        lo=round(lo/2)*2; hi=round(hi/2)*2
        out.append(r(lo,y+yy,hi-lo,2,c))
        last=(lo,hi)
    lo,hi=last
    out.append(r(lo+6,y+rows*2,hi-lo-14,2,c))
    if under: out.append(r(lo+2,y+rows*2-2,hi-lo-4,2,f'url(#{under})')); out.append(r(lo+8,y+rows*2,hi-lo-18,2,f'url(#{under})'))
    return ''.join(out)
def layer(i, items, cls):
    body=''.join(cloud(*it) for it in items)
    return f'<g class="{cls}"><g id="{i}">{body}</g><use href="#{i}" x="{W}"/></g>'
def shard(x,y,w,body=D,top=V,tip=B):
    out=[r(x,y,w,2,top)]; n=0; ww=w
    while ww>4:
        n+=1; cut=random.choice([2,2,4]); x+=cut; ww-=cut*2+random.choice([0,0,2])
        out.append(r(x,y+n*2,ww,2,body))
        if n%3==0: out.append(r(x+2,y+n*2,max(2,ww//3),2,top))
    out.append(r(x+ww//2,y+n*2+2,2,4,tip)); out.append(r(x+ww//2-4,y+n*2+2,2,2,body))
    return ''.join(out)
o=[r(0,0,W,H,L)]
# the Hollow: lavender bands with dithered edges, two thin dusk lines
for y,h in [(60,26),(150,12),(244,46),(352,64)]:
    o.append(r(0,y-4,W,4,'url(#pv)')); o.append(r(0,y,W,h,V)); o.append(r(0,y+h,W,4,'url(#pv)'))
for y in [206,330]:
    o.append(r(0,y,W,2,D)); o.append(r(0,y+2,W,2,'url(#pd)'))
o.append(layer('fa',[(90,34,150,20,V,None),(330,104,120,16,V,None),(560,22,190,24,V,None),(820,112,130,16,V,None),(200,176,170,20,L,'pv'),(690,196,140,18,L,'pv'),(460,70,110,14,L,'pv'),(40,120,90,12,V,None)],'fogA'))
# distant shards
o.append('<g class="sb">'+shard(668,112,58)+shard(712,150,18)+'</g>')
o.append('<g class="sb2">'+shard(846,186,34)+shard(470,84,26)+shard(150,140,22)+'</g>')
o.append(layer('fb',[(120,262,210,26,L,'pv'),(430,292,150,20,L,'pv'),(660,266,240,28,L,'pv'),(880,300,120,18,L,'pv'),(280,330,130,16,V,'pd'),(560,340,100,14,V,'pd')],'fogB'))
# a nearer shard, in dusk so dark text still reads on it
o.append('<g class="sb">'+shard(742,286,96,body=D,top=S,tip=B)+r(760,284,18,2,S)+r(800,284,10,2,S)+'</g>')
o.append(layer('fc',[(60,396,260,26,L,'pv'),(360,408,190,22,L,'pv'),(640,392,280,28,L,'pv'),(900,414,130,18,L,'pv')],'fogC'))
# the island: a sand plain whose shore runs from the upper left down to the lower right in one curve;
# a rim of rock, a shadow, and a face lost in fog follow the same curve
Y0=196
def coast(y):
    t=max(0.0,(y-Y0)/(H-Y0))
    return -40+1100*math.sqrt(t)+10*math.sin(y/9.0)+6*math.sin(y/3.7)
def e(y): return round(coast(y)/2)*2
for y in range(Y0,H,2):
    x0=e(y)
    if x0<=0 and e(y+6)+8<=0: continue
    rim=max(x0+8,e(y+6)+8); sh=max(rim+4,e(y+10)+12); f1=max(sh+10,e(y+16)+22); f2=max(f1+10,e(y+22)+32)
    o.append(r(0,y,x0,2,S)); o.append(r(max(0,e(y-4)-8),y,x0-max(0,e(y-4)-8),2,'url(#pf)'))
    o.append(r(max(0,x0),y,rim-max(0,x0),2,B)); o.append(r(rim,y,sh-rim,2,K)); o.append(r(sh,y,f1-sh,2,'url(#pb)')); o.append(r(f1,y,f2-f1,2,'url(#pd)'))
    if (y//2)%4==0: o.append(r(max(0,x0)+2,y,min(6,rim-max(0,x0)-2),2,D))
def onsand(x,y): return y>Y0+8 and x<coast(y)-14
# dunes: dithered shade under long low crests
for cx,cy,w,h in [(120,318,200,12),(300,392,280,16),(110,456,220,14),(520,470,260,14),(340,516,300,12),(700,522,180,10)]:
    for i in range(0,h,2):
        half=w/2*math.sqrt(max(0,1-(i/h)**2)); lo=max(0,round((cx-half)/2)*2); hi=round((cx+half)/2)*2
        hi=min(hi, e(cy+i)-16)
        o.append(r(lo,cy+i,hi-lo,2,'url(#pf)'))
    o.append(r(max(0,cx-w/2+30),cy-2,min(w-70,e(cy)-30-max(0,cx-w/2+30)),2,'url(#pl)'))
n=0
while n<110:                                          # ripples
    y=random.randrange(Y0+10,H-2,2); x=random.randrange(0,940,2); w=random.choice([6,8,10,14,18])
    if onsand(x+w,y): o.append(r(x,y,w,1,F)); n+=1
n=0
while n<140:                                          # specks
    y=random.randrange(Y0+10,H-1); x=random.randrange(0,950)
    if onsand(x+2,y): o.append(r(x,y,random.choice([1,2]),1,random.choice([F,F,L,B]))); n+=1
for x,y,w in [(96,360,8),(248,424,6),(404,452,10),(520,504,6),(60,474,6),(680,524,8),(300,508,6),(170,296,6),(596,444,8)]:   # stones
    if onsand(x+w,y): o.append(r(x,y,w,4,B)); o.append(r(x+2,y-2,w-4,2,B)); o.append(r(x+2,y,w//2,2,D)); o.append(r(x+2,y+4,w,2,'url(#pf)'))
for x,y,cls in [(132,404,'glint'),(420,494,''),(600,512,'glint'),(236,476,''),(66,312,''),(470,414,'glint')]:        # sparkglass
    if onsand(x+8,y): o.append(r(x,y+2,6,8,A)); o.append(r(x+2,y,2,2,A)); o.append(r(x+2,y+10,2,2,K)); o.append(r(x,y+2,2,4,G,cls)); o.append(r(x+6,y+10,6,2,'url(#pf)'))
for y,cls in [(250,'fall'),(310,'fall f2'),(372,'fall f3'),(436,'fall f2'),(498,'fall f3')]:
    o.append(r(e(y)+14,y,2,2,S,cls))
o.append(layer('fd',[(e(236)+60,226,170,18,L,'pv'),(e(300)+90,290,210,24,L,'pv'),(e(380)+110,372,240,28,V,'pd'),(e(450)+60,446,220,26,L,'pv'),(e(510)+40,504,200,22,V,'pd')],'fogD'))
attrs='aria-hidden="true" viewBox="0 0 960 540" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges"'
body='<defs>'+defs+'</defs>'+''.join(o)
open(sys.argv[1],'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" {attrs}>'+body+'</svg>')
open(sys.argv[2],'w').write(f'<svg {attrs} style="position: fixed; left: 0; top: 0; width: 100%; height: 100%; z-index: 0">'+body+'</svg>')
print(len(body), body.count('<rect'))
