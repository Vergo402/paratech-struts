# FieldShore welcome page: LS 304 strut and rig compartment, 1 unit = 1 inch. Blender 5.3, Cycles on Metal.
# blender -b --factory-startup -P scene.py -- <filmrig|filmset|filmsaw|filmwipe|tool> <out folder/> <scalePct> <samples> [only=1,44] [step=2]
# filmrig: struts leave the compartment (played backward for the return). filmset: measure, place, lock, wood shore, leave.
# filmsaw: a miter saw cuts the post. filmwipe: the post crosses the lens, before and after the saw. tool: parts for the sizing tool.
# Build and encode with render.sh.
# Persistent data stays off: with it, Cycles drew the collar black on the frame where it stops.
import bpy, math, sys, random
from mathutils import Vector
shot,out,pct,spp=sys.argv[sys.argv.index('--')+1:][:4]
import os; D=os.path.dirname(os.path.abspath(__file__))+'/'
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene; col=S.collection; T=30.6 if 'rig' in shot else 29.6; LAMP=180; pi=math.pi
# ---------- materials ----------
def mat(name,color=(.5,.5,.5),metal=0,rough=.5,coat=0,emit=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; b=next(x for x in n if x.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*color,1); b.inputs['Metallic'].default_value=metal; b.inputs['Roughness'].default_value=rough
    b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.04
    if emit: b.inputs['Emission Color'].default_value=(*emit[0],1); b.inputs['Emission Strength'].default_value=emit[1]
    return m,m.node_tree,b
def add(t,k,**kw):
    n=t.nodes.new(k)
    for a,v in kw.items(): setattr(n,a,v)
    return n
def coords(t,scale):
    c=add(t,'ShaderNodeTexCoord'); m=add(t,'ShaderNodeMapping'); m.inputs['Scale'].default_value=scale; t.links.new(c.outputs['Object'],m.inputs[0]); return m.outputs[0]
def noise(t,vec,scale,detail=6,rough=.6,dist=0):
    n=add(t,'ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=detail; n.inputs['Roughness'].default_value=rough; n.inputs['Distortion'].default_value=dist; t.links.new(vec,n.inputs['Vector']); return n.outputs[0]
def ramp(t,fac,stops):
    r=add(t,'ShaderNodeValToRGB'); e=r.color_ramp.elements
    while len(e)<len(stops): e.new(.5)
    for x,(p,c) in zip(e,stops): x.position=p; x.color=(*c,1) if len(c)==3 else c
    t.links.new(fac,r.inputs[0]); return r.outputs[0]
def g(v): return (v,v,v)
def bump(t,b,h,strength,dist=.05):
    n=add(t,'ShaderNodeBump'); n.inputs['Strength'].default_value=strength; n.inputs['Distance'].default_value=dist; t.links.new(h,n.inputs['Height']); t.links.new(n.outputs[0],b.inputs['Normal'])
def gold(name,axial):
    m,t,b=mat(name,(.86,.39,.055),1,.3)
    v=coords(t,(1,1,.18) if axial else (.25,.25,5)); f=noise(t,v,6,8,.65)
    t.links.new(ramp(t,f,[(.3,g(.24)),(.62,g(.34)),(.78,g(.48))]),b.inputs['Roughness'])
    w=noise(t,coords(t,(1,1,1)),1.1,7,.7); t.links.new(ramp(t,w,[(.3,(.80,.33,.040)),(.55,(.87,.395,.056)),(.8,(.90,.46,.095))]),b.inputs['Base Color'])
    bump(t,b,noise(t,v,22,3),.06,.02); return m
GT=gold('tube',True); GM=gold('machined',False)
AL,t,b=mat('cast',(.56,.57,.58),1,.4); f=noise(t,coords(t,(1,1,1)),9,6); t.links.new(ramp(t,f,[(.3,g(.32)),(.7,g(.5))]),b.inputs['Roughness']); bump(t,b,noise(t,coords(t,(1,1,1)),28,3),.12,.02)
BG,t,b=mat('basegray',(.27,.265,.26),1,.36); v=coords(t,(.22,5,5)); f=noise(t,v,4,7,.65); t.links.new(ramp(t,f,[(.3,g(.28)),(.7,g(.46))]),b.inputs['Roughness']); t.links.new(ramp(t,f,[(.3,(.22,.215,.21)),(.7,(.34,.33,.32))]),b.inputs['Base Color']); bump(t,b,noise(t,v,14,3),.05,.02)
YK=mat('knob',(.80,.62,.03),1,.3)[0]
BR=mat('brass',(.72,.5,.2),1,.28)[0]; DK=mat('dark',(.02,.02,.022),0,.5)[0]
def decal(name,img,rot):
    m,t,b=mat(name,(1,1,1),0,.34,.25); i=add(t,'ShaderNodeTexImage'); i.image=bpy.data.images.load(D+img); t.links.new(i.outputs[0],b.inputs['Base Color']); return m
DC=decal('decal','decal.png',1); LB=decal('label','label.png',0); PL=decal('plabel','plate-label.png',0)
# ---------- mesh helpers ----------
def mesh(name,v,f,m,smooth=30,uv=None,parent=None):
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); me.validate()
    if uv:
        l=me.uv_layers.new()
        for p in me.polygons:
            for li in p.loop_indices: l.data[li].uv=uv[me.loops[li].vertex_index]
    return finish(name,me,m,smooth,parent)
def finish(name,me,m,smooth,parent=None):
    if smooth:
        for p in me.polygons: p.use_smooth=True
        me.set_sharp_from_angle(angle=math.radians(smooth))
    o=bpy.data.objects.new(name,me); col.objects.link(o); 
    if m: me.materials.append(m)
    o.parent=parent; return o
def lathe(name,prof,m,parent=None,n=128,b=.05,closed=False):
    P=[Vector(p) for p in prof]; q=[]; N=len(P)
    for i,p in enumerate(P):
        if not closed and i in(0,N-1): q.append(p); continue
        a,c=P[i-1],P[(i+1)%N]; w=min(b,(a-p).length*.45,(c-p).length*.45)
        q+=[p+(a-p).normalized()*w,p+((a-p).normalized()+(c-p).normalized())*w*.3,p+(c-p).normalized()*w]
    v=[(max(p.x,1e-4)*math.cos(2*pi*j/n),max(p.x,1e-4)*math.sin(2*pi*j/n),p.y) for p in q for j in range(n)]
    R=len(q); f=[(i*n+j,i*n+(j+1)%n,((i+1)%R)*n+(j+1)%n,((i+1)%R)*n+j) for i in range(R if closed else R-1) for j in range(n)]
    return mesh(name,v,f,m,28,None,parent)
def box(name,c,s,m,bev=.1,parent=None,seg=3):
    x,y,z=[k/2 for k in s]; v=[(a*x+c[0],d*y+c[1],e*z+c[2]) for a in(-1,1) for d in(-1,1) for e in(-1,1)]
    o=mesh(name,v,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],m,0,None,parent)
    if bev: d=o.modifiers.new('b','BEVEL'); d.width=bev; d.segments=seg; d.harden_normals=False
    for p in o.data.polygons: p.use_smooth=True
    o.data.set_sharp_from_angle(angle=math.radians(40)) if not bev else None
    return o
def cut(o,cutters,bev=0):
    for c in cutters:
        d=o.modifiers.new('c','BOOLEAN'); d.operation='DIFFERENCE'; d.solver='EXACT'; d.object=c; c.hide_render=True; c.display_type='WIRE'
    if bev: d=o.modifiers.new('b','BEVEL'); d.width=bev; d.segments=2; d.limit_method='ANGLE'; d.angle_limit=math.radians(50)
def cyl(name,r,a,b,m=None,parent=None,n=48): return lathe(name,[(0,a),(r,a),(r,b),(0,b)],m,parent,n,.0001 if m is None else .04)
def patch(name,r,z0,z1,arc,m,parent,turn,vert):
    n=40; v=[];uv=[]
    for i in range(n+1):
        a=-pi/2+turn+(i/n-.5)*arc
        for k,z in enumerate((z0,z1)): v.append((r*math.cos(a),r*math.sin(a),z)); uv.append((k,1-i/n) if vert else (i/n,k))
    return mesh(name,v,[(2*i,2*i+2,2*i+3,2*i+1) for i in range(n)],m,80,uv,parent)
def screw(name,r,depth,pitch,z0,z1,m,parent):
    n=144; dz=pitch/28; R=int((z1-z0)/dz)+1; v=[]
    for i in range(R):
        z=z0+i*dz
        for j in range(n):
            p=(z/pitch-j/n)%1; d=abs(p-.5); k=min(1,max(0,(d-.2)/.05)); v.append(((r-depth*k)*math.cos(2*pi*j/n),(r-depth*k)*math.sin(2*pi*j/n),z))
    return mesh(name,v,[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(R-1) for j in range(n)],m,35,None,parent)
def empty(name,parent,loc=(0,0,0)):
    o=bpy.data.objects.new(name,None); col.objects.link(o); o.parent=parent; o.location=loc; return o
def bake():
    # apply every cut and bevel once, so that frames do not recompute them
    bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); L=[(o,bpy.data.meshes.new_from_object(o.evaluated_get(dg),depsgraph=dg)) for o in S.objects if o.type=='MESH' and o.modifiers and not o.hide_render]
    for o,m in L: o.modifiers.clear(); o.data=m
    for o in [o for o in S.objects if o.type=='MESH' and o.hide_render]: bpy.data.objects.remove(o)
def strut(ext=0,gap=0,spin=0,turn=0,loc=(0,0,0),C=36,X=4.125,dec=None,lz=7.6,dz=14.2):
    # C: collapsed length, X: modelled shaft travel. All LongShore sizes share a 3.5 in tube and a 3 in shaft.
    T=globals()['T']+C-36; e=empty('strut',None,loc); top=C+X; sh=empty('shaft',e,(0,0,ext-X)); cg=empty('collar',e,(0,0,gap)); cg.rotation_euler=(0,0,spin); e['parts']=[sh.name,cg.name]
    lathe('foot',[(0,0),(1.62,0),(1.62,.7),(1.46,.78),(1.46,1.1),(1.62,1.18),(1.62,1.8),(1.5,1.88),(1.5,2.6),(1.68,2.62),(1.75,2.75)],GM,e)
    tube=lathe('tube',[(1.6,2.7),(1.75,2.75),(1.75,3.4),(1.75,4.8),(1.75,5.6),(1.75,T),(1.5,T)],GT,e)
    a=-pi/2+turn+.35; N=cyl('n',.42,-.2,.5); N.parent=e; N.location=(1.6*math.cos(a),1.6*math.sin(a),4.1); N.rotation_euler=(0,pi/2,a); cut(tube,[N])
    k=cyl('nipple',.17,0,.2,BR,e); k.location=(1.38*math.cos(a),1.38*math.sin(a),4.1); k.rotation_euler=(0,pi/2,a)
    screw('thread',1.495,.11,.42,T-1.2,top-2.3,GM,sh)
    lathe('head',[(1.3,top-2.5),(1.6,top-2.45),(1.6,top-1.95),(1.5,top-1.9),(1.5,top-.1),(1.4,top),(0,top)],GM,sh)
    c=T+.04
    C=lathe('collar',[(1.53,c),(2.02,c),(2.02,c+.62),(1.97,c+.66),(1.97,c+.74),(2.02,c+.78),(2.02,c+3.45),(1.88,c+3.6),(1.88,c+4.1),(1.53,c+4.1)],GM,cg,closed=True)
    K=[]
    for i in range(6):
        a=i*pi/3; b=box('s',(0,0,0),(.34,.36,1.9),None,.0); b.parent=cg; b.location=(2.06*math.cos(a),2.06*math.sin(a),c+2.1); b.rotation_euler=(0,0,a); K.append(b)
    cut(C,K,.03)
    patch('dec',1.756,dz,dz+6.6,1.32,dec or DC,e,turn,True); patch('lab',1.756,lz,lz+4.6,1.7,LB,e,turn,False)
    return e
def base(z,swivel,parent=None):
    # 6 inch bases. Seat height is the plate deduction in the app: rigid 1 in, swivel 1.8 in.
    e=empty('base',parent,(0,0,z)); c=.22; s=3; seat=1.8 if swivel else 1.0
    pts=[(q[0]*(s-c)+c*math.cos(a),q[1]*(s-c)+c*math.sin(a)) for k,q in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))) for a in [k*pi/2+m*pi/12 for m in range(7)]]
    N=len(pts); P=mesh('plate',[(x,y,.12) for x,y in pts]+[(x,y,.62) for x,y in pts],[tuple(range(N-1,-1,-1)),tuple(range(N,2*N))]+[(i,(i+1)%N,(i+1)%N+N,i+N) for i in range(N)],BG,30,None,e)
    H=[]
    for x,y,rr in [(a*2.42,b*2.42,.21) for a in(-1,1) for b in(-1,1)]+[(2.72,.0,.12),(-2.72,0,.12),(0,2.72,.12),(0,-2.72,.12)]:
        h=cyl('h',rr,-1,1,None,None,28); h.parent=e; h.location=(x,y,0); H.append(h)
    cut(P,H,.03)
    v=[];f=[]
    for k in range(8):
        x=-2.9+k*.725; b=len(v); v+=[(x,-2.9,.125),(x+.1,-2.9,.0),(x+.7,-2.9,.125),(x,2.9,.125),(x+.1,2.9,.0),(x+.7,2.9,.125)]; f+=[(b,b+1,b+2),(b+3,b+5,b+4),(b,b+3,b+4,b+1),(b+1,b+4,b+5,b+2)]
    mesh('teeth',v,f,BG,0,None,e)
    if swivel:
        lathe('ring',[(2.62,.55),(2.62,.63),(2.05,1.0),(1.7,.86),(1.25,.74),(0,.72)],BG,e)
        lathe('ball',[(1.12,.7),(1.02,.95),(1.12,1.2),(1.5,1.42)],BG,e); lo=1.38
    else:
        lathe('ring',[(2.62,.55),(2.62,.63),(2.12,.98),(1.9,.84),(1.9,.6)],BG,e); lo=.7
    hi=seat+1.9; lathe('sock',[(1.0,lo),(1.93,lo),(1.93,hi),(1.66,hi),(1.66,seat),(1.0,seat)],BG,e,closed=True)
    m=-1 if swivel else 1; patch('pl',1.937,hi-1.6,hi-.35,1.75,PL,e,m*-.12,False)
    a=-pi/2+m*1.38; k=lathe('knob',[(0,.0),(.2,.0),(.2,.16),(.3,.2),(.66,.72),(.66,.8),(.5,.8),(.4,.62),(0,.6)],YK,e); k.location=(1.9*math.cos(a),1.9*math.sin(a),hi-.85); k.rotation_euler=(0,pi/2,a); return e
def area(loc,to,w,h,power,color=(1,1,1),spread=180):
    l=bpy.data.lights.new('a','AREA'); l.shape='RECTANGLE'; l.size=w; l.size_y=h; l.energy=power; l.color=color; l.spread=math.radians(spread)
    o=bpy.data.objects.new('a',l); col.objects.link(o); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
def camera(loc,to,lens,f=None,focus=None):
    c=bpy.data.cameras.new('c'); c.lens=lens; c.sensor_width=36; c.sensor_fit='VERTICAL'; c.sensor_height=36; c.clip_end=1000; o=bpy.data.objects.new('c',c); col.objects.link(o); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); S.camera=o
    if f: c.dof.use_dof=True; c.dof.aperture_fstop=f; c.dof.focus_distance=(Vector(focus or to)-Vector(loc)).length
def concrete(name,tone,k=1):
    m,t,b=mat(name,g(tone),0,.88); v=coords(t,(1,1,1)); f=noise(t,v,.16,14,.74); t.links.new(ramp(t,f,[(.28,tuple(tone*x for x in(.5,.49,.47))),(.5,tuple(tone*x for x in(1,.98,.94))),(.74,tuple(tone*x for x in(1.5,1.46,1.4)))]),b.inputs['Base Color'])
    h=noise(t,v,.5,14,.76); bump(t,b,h,.9*k,.7); return m
def wood(seed):
    m,t,b=mat('fir',(.5,.3,.15),0,.6); c=add(t,'ShaderNodeTexCoord'); mp=add(t,'ShaderNodeMapping'); mp.inputs['Location'].default_value=(seed,3.4,6.5); t.links.new(c.outputs['Object'],mp.inputs[0])
    lo=add(t,'ShaderNodeMapping'); lo.inputs['Scale'].default_value=(.028,.13,.13); t.links.new(mp.outputs[0],lo.inputs[0]); nz=add(t,'ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=1; nz.inputs['Detail'].default_value=3; t.links.new(lo.outputs[0],nz.inputs['Vector'])
    sp=add(t,'ShaderNodeSeparateXYZ'); t.links.new(mp.outputs[0],sp.inputs[0])
    def M(op,a,b_=None):
        n=add(t,'ShaderNodeMath',operation=op)
        for i,x in enumerate((a,b_)):
            if x is None: continue
            if isinstance(x,(int,float)): n.inputs[i].default_value=x
            else: t.links.new(x,n.inputs[i])
        return n.outputs[0]
    r=M('SQRT',M('ADD',M('POWER',sp.outputs[1],2),M('POWER',sp.outputs[2],2))); r=M('ADD',r,M('MULTIPLY',nz.outputs[0],7.5)); saw=M('FRACT',M('MULTIPLY',r,2.3))
    ring=ramp(t,saw,[(0,(.60,.37,.185)),(.45,(.56,.325,.15)),(.80,(.43,.215,.088)),(.94,(.37,.17,.065)),(1,(.58,.35,.17))])
    fib=add(t,'ShaderNodeMapping'); fib.inputs['Scale'].default_value=(.12,9,9); t.links.new(mp.outputs[0],fib.inputs[0]); fn=noise(t,fib.outputs[0],1,8,.7)
    mx=add(t,'ShaderNodeMixRGB',blend_type='MULTIPLY'); mx.inputs[0].default_value=.75; t.links.new(ring,mx.inputs[1]); t.links.new(ramp(t,fn,[(.28,(.45,.40,.36)),(.55,(1,1,1))]),mx.inputs[2])
    d=add(t,'ShaderNodeMixRGB',blend_type='MULTIPLY'); d.inputs[0].default_value=.6; t.links.new(mx.outputs[0],d.inputs[1]); t.links.new(ramp(t,noise(t,mp.outputs[0],.22,8,.65),[(.32,(.5,.46,.42)),(.6,(1,1,1))]),d.inputs[2]); t.links.new(d.outputs[0],b.inputs['Base Color'])
    bump(t,b,fn,.2,.03); return m
W=bpy.data.worlds.new('w'); S.world=W; W.use_nodes=True; bg=next(n for n in W.node_tree.nodes if n.type=='BACKGROUND')
# ---------- shots ----------
TURN=2*pi/.42
if shot in('filmset','filmwipe'):
    # Shaft down, as Paratech's manual shows for a vertical shore: the collar stays in reach.
    # Opening between the wood = 1 (rigid) + 40.125 (strut) + 1.8 (swivel).
    X0=4.125; H=1+36+X0+1.8
    bg.inputs[0].default_value=(.5,.6,.75,1); bg.inputs[1].default_value=.04
    st=strut(0,0,.35,-.32,(0,0,37)); st.rotation_euler=(0,pi,0); base(-1.8,True,st); shaft,collar=[bpy.data.objects[k] for k in st['parts']]; rb=base(41.125,False,shaft)
    rb.rotation_euler=(0,pi,0) # both bases stay on the strut, as in the manual
    box('sole',(6,0,-2.75),(64,5.5,5.5),wood(3),.16); box('header',(6,0,H+2.75),(64,5.5,5.5),wood(41),.16)
    con=concrete('con',.15)
    def slab(name,z,s,sub,amp):
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=sub,y_subdivisions=sub,size=1); o=bpy.context.object; o.name=name; o.scale=(260,170,1); o.location=(0,30,z); o.data.materials.append(con)
        bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); tx=bpy.data.textures.new(name,'CLOUDS'); tx.noise_scale=9; tx.noise_depth=5; d=o.modifiers.new('d','DISPLACE'); d.texture=tx; d.strength=amp; d.mid_level=.5 if s>0 else .5; d.texture_coords='GLOBAL'
        for p in o.data.polygons: p.use_smooth=True
    slab('floor',-5.75,1,260,.7); slab('ceil',H+5.8,-1,160,.7)
    box('wall',(0,64,20),(300,4,90),con,0)
    random.seed(7)
    for i in range(150):
        r=random.uniform(.25,1.0) if i>14 else random.uniform(1.4,3.6); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4,radius=r,location=(random.uniform(-55,60),random.choice([random.uniform(6,56),random.uniform(-22,-5)]) if r<1.1 else random.uniform(16,56),-5.6+r*.35)); o=bpy.context.object
        off=Vector((random.random()*90,random.random()*90,0)); cu=[(Vector([random.gauss(0,1) for _ in range(3)]).normalized(),random.uniform(.5,.85)) for _ in range(11)]
        for v in o.data.vertices:
            for q,dd in cu:
                h=v.co.dot(q)-dd*r
                if h>0: v.co-=q*h
            from mathutils import noise as mn
            v.co*=1+.13*mn.fractal(v.co/r*2.2+off,1,2,4); v.co.z*=.8
        o.rotation_euler=[random.uniform(0,6) for _ in range(3)]; o.data.materials.append(con)
    area((-62,-46,40),(0,0,22),24,40,50000,(1,.92,.82)); area((58,6,34),(0,0,22),14,46,42000,(.74,.86,1)); area((34,-74,26),(0,0,22),30,56,8500,(1,.97,.93)); area((26,-52,12),(0,0,7),14,12,3200,(1,.95,.88)); area((-70,-10,38),(-20,62,14),30,24,9000,(1,.84,.68))
    WIDE=((33,-88,27),(1.2,0,20.8),53); NEAR=((17,-40,17),(.4,0,6.1),58); camera(*WIDE)
    LN=mat('line',(1,1,1),0,.5,0,((.96,.93,.86),2.2))[0]; z0,z1=-5.5,H+5.5; dim=empty('dim',None,(-15.5,-4,(z0+z1)/2)); hh=(z1-z0)/2
    box('dl',(0,0,0),(.22,.1,2*hh),LN,0,dim)
    for q in(-1,1): box('dt',(0,0,q*(hh-.11)),(3.2,.1,.22),LN,0,dim)
    m,t,b=mat('dimlabel',(0,0,0),0,1); i=add(t,'ShaderNodeTexImage'); i.image=bpy.data.images.load(D+'dim.png'); t.links.new(i.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=1.6
    # the wood shore that takes the load before the strut leaves: post = opening - header - footer - 1.5 in wedge
    WOOD77=wood(77); post=empty('post',None,(-13,0,0)); pw=box('postw',(0,0,0),(H-1.5,5.5,5.5),WOOD77,.16,post); pw.rotation_euler=(0,pi/2,0); pw.location=(0,0,1.5+(H-1.5)/2); ww=wood(19)
    for sgn,zz in((1,0),(-1,1.5)):
        vv=[(-5.2,-1.75,0),(5.2,-1.75,0),(5.2,-1.75,1.44),(-5.2,1.75,0),(5.2,1.75,0),(5.2,1.75,1.44)]; w_=mesh('wedge',vv,[(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(0,2,5,3)],ww,0,None,post)
        w_.location=(.55*sgn,0,zz); w_.rotation_euler=(0,0 if sgn>0 else pi,0)
    tag=empty('tag',None,(-15.5,-4.3,(z0+z1)/2)); mesh('tagp',[(-4,0,-2),(4,0,-2),(4,0,2),(-4,0,2)],[(0,1,2,3)],m,0,[(0,0),(1,0),(1,1),(0,1)],tag)
elif shot=='filmsaw':
    # A 15 inch miter saw: the size that cuts a 6x6 in one pass. Table top z=0, post along x, blade plane x=0.
    # Post 41.5 in to the right of the blade, offcut to the left. The blade is square to the post (Alex): keep it so.
    CUT=41.5; K2=.065; BR_=7.5; AZ=6.7; PV=Vector((0,10.5,7.5)); BENCH=-4.6
    bg.inputs[0].default_value=(.5,.6,.75,1); bg.inputs[1].default_value=.05
    CST,t,b=mat('paint',(.21,.225,.235),.25,.42,.12); v=coords(t,(1,1,1)); t.links.new(ramp(t,noise(t,v,.55,9,.72),[(.36,(.165,.178,.186)),(.56,(.225,.238,.245)),(.70,(.34,.315,.275))]),b.inputs['Base Color']); t.links.new(ramp(t,noise(t,v,1.7,8,.7),[(.35,g(.34)),(.7,g(.66))]),b.inputs['Roughness']); bump(t,b,noise(t,coords(t,(1,1,1)),16,4),.10,.02)
    TBL,t,b=mat('table',(.50,.51,.52),1,.36); v=coords(t,(5,.25,1)); t.links.new(ramp(t,noise(t,v,5,8,.7),[(.3,g(.26)),(.7,g(.50))]),b.inputs['Roughness']); bump(t,b,noise(t,v,18,3),.05,.01)
    BLK,t,b=mat('blk',(.022,.022,.024),0,.55); bump(t,b,noise(t,coords(t,(1,1,1)),30,3),.12,.01)
    STL=mat('steel',(.62,.62,.61),1,.24)[0]
    BLD,t,b=mat('blade',(.66,.66,.65),1,.22); c_=add(t,'ShaderNodeTexCoord'); sp=add(t,'ShaderNodeSeparateXYZ'); t.links.new(c_.outputs['Object'],sp.inputs[0]); cm=add(t,'ShaderNodeCombineXYZ'); hy=add(t,'ShaderNodeMath',operation='POWER'); hz=add(t,'ShaderNodeMath',operation='POWER'); ad=add(t,'ShaderNodeMath',operation='ADD'); sq=add(t,'ShaderNodeMath',operation='SQRT')
    for h_,o_ in((hy,1),(hz,2)): t.links.new(sp.outputs[o_],h_.inputs[0]); h_.inputs[1].default_value=2
    t.links.new(hy.outputs[0],ad.inputs[0]); t.links.new(hz.outputs[0],ad.inputs[1]); t.links.new(ad.outputs[0],sq.inputs[0]); t.links.new(sq.outputs[0],cm.inputs[0]); f=noise(t,cm.outputs[0],3.2,8,.7)
    t.links.new(ramp(t,f,[(.3,g(.16)),(.7,g(.40))]),b.inputs['Roughness']); t.links.new(ramp(t,f,[(.3,(.50,.50,.49)),(.7,(.74,.74,.73))]),b.inputs['Base Color'])
    def glass(name,color,alpha,rough):
        m,t,b=mat(name,color,0,rough); b.inputs['Alpha'].default_value=alpha; b.inputs['Specular IOR Level'].default_value=.8; return m
    CLR=glass('clear',(.62,.66,.66),.13,.12); RIM=glass('rim',(.60,.60,.58),.55,.3)
    RIM.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value=1
    PLY,t,b=mat('ply',(.55,.40,.25),0,.7); v=coords(t,(.06,.9,.9)); f=noise(t,v,1.3,9,.7,1.2); t.links.new(ramp(t,f,[(.3,(.33,.21,.115)),(.5,(.47,.325,.19)),(.75,(.56,.41,.26))]),b.inputs['Base Color']); bump(t,b,f,.15,.03)
    DST,t,b=mat('dust',(.72,.52,.30),0,.9)
    def plate(name,pts,x0,x1,m,parent=None,bev=.12,holes=(),seg=3):
        # a flat shape in the y-z plane, given a thickness in x
        N=len(pts); o=mesh(name,[(x0,y,z) for y,z in pts]+[(x1,y,z) for y,z in pts],[tuple(range(N)),tuple(range(2*N-1,N-1,-1))]+[(i,i+N,(i+1)%N+N,(i+1)%N) for i in range(N)],m,30,None,parent)
        import bmesh; bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(o.data); bm.free()
        cut(o,[plate('hole',h_,x0-1,x1+1,None,parent,0) for h_ in holes])
        if bev: d=o.modifiers.new('b','BEVEL'); d.width=bev; d.segments=seg; d.limit_method='ANGLE'; d.angle_limit=math.radians(40)
        return o
    def arc(r,a,b_,n,y=0,z=0): return [(y-r*math.cos(math.radians(a+(b_-a)*i/n)),z+r*math.sin(math.radians(a+(b_-a)*i/n))) for i in range(n+1)] # 0 = front, 90 = up
    def xcyl(name,r,x0,x1,m,parent=None,y=0,z=0,prof=None,n=72):
        o=lathe(name,prof or [(0,x0),(r,x0),(r,x1),(0,x1)],m,parent,n,.06); o.rotation_euler=(0,pi/2,0); o.location=(0,y,z); return o
    def tubeline(name,pts,r,m,parent=None):
        cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=6; sl=cu.splines.new('NURBS'); sl.points.add(len(pts)-1); sl.use_endpoint_u=True; sl.order_u=4; cu.use_fill_caps=True
        for q,w in zip(sl.points,pts): q.co=(*w,1)
        o=bpy.data.objects.new(name,cu); col.objects.link(o); o.parent=parent; cu.materials.append(m); return o
    def hexbolt(loc,axis,m=BR,s=.32,parent=None):
        o=lathe('bolt',[(0,0),(s,0),(s,s*.75),(0,s*.75)],m,parent,6,.03); o.location=loc; o.rotation_euler=Vector(axis).to_track_quat('Z','Y').to_euler(); return o
    # ----- the post: three pieces with one origin, so the grain runs through the cut -----
    fir=WOOD77=wood(77); e_=.16; h=2.75; prof=[(sy*(h-e_)+e_*math.cos(a),sz*(h-e_)+e_*math.sin(a)) for k,(sy,sz) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))) for a in [k*pi/2+j*pi/8 for j in range(5)]]
    def lumber(name,x0,x1,m,O):
        o=plate(name,[(y,z) for y,z in prof],x0-O[0],x1-O[0],m,None,0); o.location=O; return o
    O=(K2+CUT/2,0,h); keep=lumber('keep',K2,K2+CUT,fir,O); off=lumber('off',-11.5,-K2,fir,O); fill=lumber('fill',-K2,K2,fir,O)
    # ----- table, turntable, fence -----
    base=box('sbase',(0,1.2,-2.6),(27,11.5,2.6),CST,.45); tt=lathe('turn',[(0,-4.2),(7.4,-4.2),(7.7,-2.9),(7.7,-.5),(7.45,-.06),(0,-.06)],CST,None,144,.12); tt.location=(0,-1.2,0); ring=lathe('scale',[(7.72,-1.9),(7.8,-1.85),(7.8,-1.0),(7.72,-.95)],TBL,None,144,.02); ring.location=(0,-1.2,0)
    for i in range(-30,31):
        a=-pi/2+math.radians(i*2); q=box('tick',(0,0,0),(.03,.02,.7 if i%5==0 else .4),BLK,0); q.location=(7.81*math.cos(a),-1.2+7.81*math.sin(a),-1.4); q.rotation_euler=(0,0,a+pi/2)
    top=lathe('ttop',[(0,-.1),(7.3,-.1),(7.3,0),(0,0)],TBL,None,144,.04); top.location=(0,-1.2,0); slot=box('slot',(0,-1.4,0),(.5,11.0,1.2),None,0); cut(top,[slot]); box('slotd',(0,-1.4,-.07),(.9,11.4,.04),BLK,0)
    for sx in(-1,1):
        w_=box('wing',(sx*10.3,.2,-.55),(6.2,7.6,1.1),TBL,.12)
        fe=box('fence',(sx*7.6,2.95,2.0),(12.4,.36,4.0),TBL,.10); box('fbase',(sx*7.6,3.9,.25),(12.4,1.9,.5),CST,.12)
        for x in(2.4,5.8,9.2,12.6):
            o=plate('rib',[(3.05,.4),(4.7,.4),(3.05,3.7)],sx*x-.14,sx*x+.14,CST,None,.05)
        for x in(4.1,10.9): hexbolt((sx*x,4.0,.5),(0,0,1))
    ha=box('mh',(0,-9.6,-2.3),(1.7,3.4,1.3),CST,.35); kn=lathe('mk',[(0,0),(.55,0),(.6,.5),(1.0,.9),(1.05,2.3),(.8,2.7),(0,2.8)],BLK,None,48,.15); kn.location=(0,-11.0,-2.3); kn.rotation_euler=(pi/2,0,0)
    # ----- rear arm with cast webs -----
    arm=[(8.3,-4.3),(12.6,-4.3),(13.3,-2.6),(12.2,6.6),(11.9,8.3),(10.9,9.1),(9.9,8.8),(9.3,7.6),(9.0,0),(8.3,-1.2)]
    def tri(a,b_,c_,k=.8):
        m_=Vector(((a[0]+b_[0]+c_[0])/3,(a[1]+b_[1]+c_[1])/3)); return [tuple(m_+(Vector(q)-m_)*k) for q in(a,b_,c_)]
    L_=[(9.4,5.9),(9.5,2.6),(9.3,-.8)]; R_=[(11.9,5.6),(12.1,2.4),(12.5,-1.4)]; TR=[]
    for i in(0,1):
        a,b_,c_,d_=L_[i],R_[i],R_[i+1],L_[i+1]; mm=tuple((Vector(a)+Vector(b_)+Vector(c_)+Vector(d_))/4); TR+= [tri(a,b_,mm,.62),tri(b_,c_,mm,.62),tri(c_,d_,mm,.62),tri(d_,a,mm,.62)]
    plate('arm',arm,-1.5,-.9,CST,None,.07,TR); plate('armc',arm,-.95,.95,CST,None,.05); plate('armr',arm,.9,1.5,CST,None,.07); xcyl('pin',.75,-1.75,1.75,BR,None,PV.y,PV.z); hexbolt((-1.7,PV.y,PV.z),(-1,0,0),STL,.5); box('foot',(0,8.6,-3.7),(6.5,9.5,1.6),CST,.35)
    # ----- head: origin at the pivot. Arbor at (0,-10.5,-.8) with the head down -----
    head=empty('head',None,PV); A_=empty('arbor',head,(0,-PV.y,AZ-PV.z))
    body=[*arc(8.2,3,150,40),(9.0,4.6),(11.9,2.3),(12.3,.8),(11.6,-.5),(9.6,-.9),(5.4,-1.0),(2.2,-1.0),*reversed(arc(2.4,-10,155,14,0,0)),(-3.6,.1)]
    plate('housing',body,-1.05,1.15,CST,A_,.32,(),5)
    plate('panel',[*arc(6.9,28,138,26),*reversed(arc(3.4,24,142,16))],-1.2,-1.0,CST,A_,.09)
    # flat below: at full drop the arbor is only 1.2 in above the post
    plate('hub',arc(2.1,-28,208,40),-1.42,-.9,CST,A_,.06); xcyl('hub2',.95,-1.6,-1.3,TBL,A_)
    for a in(20,90,160): hexbolt((-1.42,-1.75*math.cos(math.radians(a)),1.75*math.sin(math.radians(a))),(-1,0,0),BR,.2,A_)
    for y,z in((-6.9,2.6),(1.2,7.3),(6.6,4.1),(9.6,.4)): hexbolt((-1.05,y,z),(-1,0,0),STL,.2,A_)
    xcyl('flange',1.05,-.55,.55,STL,A_); xcyl('nut',.6,-.8,-.4,STL,A_,n=6)
    motor=xcyl('motor',2.7,1.0,7.6,CST,A_,1.3,2.7,[(0,1.0),(2.7,1.0),(2.7,6.2),(2.45,6.9),(1.6,7.5),(0,7.6)]); xcyl('mcap',1.3,7.4,7.8,BLK,A_,1.3,2.7)
    for i in range(10):
        a=i*pi/5; q=box('fin',(0,0,0),(3.6,.14,.3),BLK,.03,A_); q.location=(4.2,1.3+2.68*math.cos(a),2.7+2.68*math.sin(a)); q.rotation_euler=(a-pi/2,0,0)
    tubeline('dport',[(0,8.8,4.6),(0,10.2,5.6),(0,11.6,6.2),(0,12.8,6.4)],.95,BLK,A_)
    tubeline('grip',[(.3,-6.6,4.2),(.3,-8.6,5.6),(.3,-9.4,7.6),(.3,-8.0,9.4),(.3,-5.6,9.9),(.3,-3.9,9.2),(.3,-3.4,7.0)],.6,BLK,A_); box('trig',(.3,-7.6,8.3),(.45,1.3,.5),mat('trig',(.35,.02,.015),0,.4)[0],.12,A_)
    tubeline('cord',[(4.2,3.6,3.6),(4.0,7,6),(3.6,12,4),(3.4,15,-2),(4,18,-4.4),(12,22,-4.4),(26,20,-4.4),(60,26,-4.4)],.2,BLK)
    # The blade turns more than two times in one frame, so the teeth show as a soft rim, as on film.
    blade=xcyl('blade',7.05,-.05,.05,BLD,A_,n=160); rim=xcyl('rim',7.5,-.06,.06,RIM,A_,n=160,prof=[(7.0,-.06),(7.5,-.06),(7.5,.06),(7.0,.06)])
    mesh('label',[(-1.09,4.6,1.6),(-1.09,7.2,1.6),(-1.09,7.2,2.8),(-1.09,4.6,2.8)],[(3,2,1,0)],PL,0,[(1,0),(0,0),(0,1),(1,1)],A_)
    # clear lower guard: it turns back into the housing as the head comes down
    guard=empty('guard',A_)
    for x in(-.62,.56): plate('gs',[*arc(7.95,-2,-178,48),*reversed(arc(1.7,-2,-178,16))],x,x+.06,CLR,guard,0)
    n=48; ga=arc(7.95,-2,-178,n); mesh('gr',[(x,y,z) for y,z in ga for x in(-.62,.62)],[(2*i,2*i+1,2*i+3,2*i+2) for i in range(n)],CLR,60,None,guard)
    tubeline('glip',[(-.6,*ga[0]),(-.6,*arc(5,-2,-3,1)[0]),(-.6,*arc(1.8,-2,-3,1)[0])],.06,TBL,guard)
    # ----- hold-down clamp on the finished side -----
    clamp=empty('clamp',None); rod=lathe('crod',[(0,0),(.32,0),(.32,9.6),(0,9.6)],STL,None,32,.05); rod.location=(8.6,4.3,.3); box('carm',(8.6,2.0,9.0),(1.0,5.6,.9),CST,.2); cs=lathe('cs',[(0,5.95),(.24,5.95),(.24,11),(0,11)],STL,clamp,32,.03); cs.location=(8.6,-.1,0)
    pad=lathe('cpad',[(0,5.5),(.95,5.5),(.95,5.75),(.5,6.05),(0,6.05)],BLK,clamp,48,.05); pad.location=(8.6,-.1,0); ck=lathe('ck',[(0,10.7),(.95,10.7),(1.05,11),(1.05,11.6),(.8,11.9),(0,11.9)],BLK,clamp,40,.12); ck.location=(8.6,-.1,0)
    # ----- bench, support block, lumber behind -----
    box('bench',(14,8,BENCH-.375),(104,42,.75),PLY,.05); [box('leg',(x,y,BENCH-10),(3.5,1.5,18),wood(60+x),.1) for x in(-30,58) for y in(-8,24)]
    box('sup',(35,0,BENCH/2),(3.5,9,-BENCH),wood(23),.12)
    for x,y,z,r_,sd in((26,20,BENCH+2.75,.02,11),(20,25.8,BENCH+2.75,-.01,29),(28,22.6,BENCH+8.3,-.03,53)): q=box('stock',(0,0,0),(68,5.5,5.5),wood(sd),.16); q.location=(x,y,z); q.rotation_euler=(0,0,r_)
    con=concrete('con',.15); box('wall',(0,74,20),(400,4,160),con,0); box('floor',(0,40,-31),(400,260,2),con,0)
    area((-58,-46,46),(4,0,4),24,40,46000,(1,.92,.82)); area((66,10,40),(4,0,4),14,46,42000,(.74,.86,1)); area((14,-74,34),(4,0,4),40,46,9500,(1,.97,.93)); area((-70,-10,38),(-10,72,14),30,24,16000,(1,.84,.68))
    # ----- the 41 1/2 mark, in the same style as the 54 mark -----
    LN=mat('line',(1,1,1),0,.5,0,((.96,.93,.86),2.2))[0]; dim=empty('dim',None,(K2,-3.6,h+1.0)); box('dl',(CUT/2,0,0),(CUT,.1,.2),LN,0,dim)
    for x in(.1,CUT-.1): box('dt',(x,0,0),(.2,.1,2.6),LN,0,dim)
    m,t,b=mat('dimlabel',(0,0,0),0,1); i=add(t,'ShaderNodeTexImage'); i.image=bpy.data.images.load(D+'dim-cut.png'); t.links.new(i.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=1.6
    tag=empty('tag',None,(K2+CUT/2,-3.9,h+1.0)); mesh('tagp',[(-5.2,0,-2.1),(5.2,0,-2.1),(5.2,0,2.1),(-5.2,0,2.1)],[(0,1,2,3)],m,0,[(0,0),(1,0),(1,1),(0,1)],tag)
    WIDE=((-30,-70,33),(13.5,0,5.2),50); NEAR=((-21,-34,20),(1.4,0,6.2),50); camera(*WIDE)
elif shot=='tool':
    # Parts for the sizing tool. The camera has no perspective, so the page can move a part and the picture stays true.
    # u = inches right of the strut, v = inches above the footer, both as the camera sees them.
    EL,AZ_=math.radians(6),math.radians(15); VD=Vector((-math.sin(AZ_)*math.cos(EL),math.cos(AZ_)*math.cos(EL),-math.sin(EL))); VR=Vector((math.cos(AZ_),math.sin(AZ_),0)); VU=VR.cross(VD); WL=40
    bg.inputs[0].default_value=(.5,.6,.75,1); bg.inputs[1].default_value=.05; con=concrete('con',.15); far=concrete('far',.075)
    def grp(*names): return [o for o in S.objects if o.type=='MESH' and not o.hide_render and any(o.name.startswith(n) for n in names)]
    def new(f):
        a=set(S.objects); f(); return [o for o in S.objects if o not in a and o.type=='MESH' and not o.hide_render]
    def slabs(name,z,hh,amp):
        bpy.ops.mesh.primitive_cube_add(size=1); o=bpy.context.object; o.name=name; o.scale=(260,34,hh); o.location=(0,6,z); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); d=o.modifiers.new('s','SUBSURF'); d.subdivision_type='SIMPLE'; d.levels=d.render_levels=8
        tx=bpy.data.textures.new(name,'CLOUDS'); tx.noise_scale=5; tx.noise_depth=6; d=o.modifiers.new('d','DISPLACE'); d.texture=tx; d.strength=amp; d.mid_level=.5; d.texture_coords='GLOBAL'; o.data.materials.append(con); return o
    WD={}
    for hh,nm in((3.5,'4x4'),(5.5,'6x6')):
        WD[nm]=(hh,new(lambda: box('sole'+nm,(0,0,-hh/2),(WL,hh,hh),wood(3),.16)),new(lambda: box('header'+nm,(0,0,hh/2),(WL,hh,hh),wood(41),.16)),new(lambda: slabs('slab'+nm,hh+4.6,8.4,1.6)))
    floor=[]
    def ground():
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=300,y_subdivisions=220,size=1); o=bpy.context.object; o.name='floor'; o.scale=(360,340,1); o.location=(0,-60,0); o.data.materials.append(con); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        tx=bpy.data.textures.new('fl','CLOUDS'); tx.noise_scale=9; tx.noise_depth=5; d=o.modifiers.new('d','DISPLACE'); d.texture=tx; d.strength=.7; d.mid_level=.5; d.texture_coords='GLOBAL'
        box('wall',(0,64,90),(400,4,260),far,0); random.seed(7)
        for i in range(120):
            r=random.uniform(.25,1.0) if i>12 else random.uniform(1.4,3.6); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4,radius=r,location=(random.uniform(-70,80),random.uniform(6,58) if r<1.1 else random.uniform(16,56),r*.35)); o=bpy.context.object; o.name='rock'
            off=Vector((random.random()*90,random.random()*90,0)); cu=[(Vector([random.gauss(0,1) for _ in range(3)]).normalized(),random.uniform(.5,.85)) for _ in range(11)]
            from mathutils import noise as mn
            for v in o.data.vertices:
                for q,dd in cu:
                    h=v.co.dot(q)-dd*r
                    if h>0: v.co-=q*h
                v.co*=1+.13*mn.fractal(v.co/r*2.2+off,1,2,4); v.co.z*=.8
            o.rotation_euler=[random.uniform(0,6) for _ in range(3)]; o.data.materials.append(con)
    floor=new(ground); F0=[(o,o.location.z) for o in floor]
    rb=new(lambda: base(0,False))
    TB={}; SH=[]
    for k,(C,lz,dz) in {'203':(26,3.6,11),'304':(36,7.6,14.2),'406':(48,7.6,22),'610':(72,20,9.5)}.items():
        X=44.6 if k=='610' else 1; L=C+4; dm=DC if k=='304' else decal('decal'+k,f'decal-{k}.png',1); box_=[]
        def mk():
            e=strut(4,0,.35,-.32,(0,0,0),C,X,dm,lz,dz); e.rotation_euler=(0,pi,0); base(-1.8,True,e); box_.append(e)
        parts=new(mk); sh=bpy.data.objects[box_[0]['parts'][0]]; a=[o for o in parts if o.parent==sh]; TB[k]=(L,[o for o in parts if o not in a],box_[0])
        if k=='610': SH=(L,a,box_[0])
        else: [bpy.data.objects.remove(o) for o in a]
    mid=(0,0,48)
    area((-250,-186,96),mid,96,190,800000,(1,.92,.82)); area((240,30,90),mid,56,200,700000,(.74,.86,1)); area((136,-296,60),mid,120,210,125000,(1,.97,.93)); area((-90,-10,70),(-20,62,40),40,60,14000,(1,.84,.68))
    camera((0,0,0),(0,1,0),50)
else:
    bg.inputs[0].default_value=(.55,.62,.72,1); bg.inputs[1].default_value=.16
    RED,t,b=mat('red',(.42,.008,.008),0,.28,1); bump(t,b,noise(t,coords(t,(1,1,1)),1.2,2),.012,.05)
    WAL,t,b=mat('wall',(.62,.63,.64),1,.42); v=coords(t,(.12,3,3)); t.links.new(ramp(t,noise(t,v,3,8,.7),[(.3,g(.34)),(.7,g(.54))]),b.inputs['Roughness']); bump(t,b,noise(t,v,9,3),.05,.02)
    RUB,t,b=mat('rub',(.02,.02,.021),0,.6); bump(t,b,noise(t,coords(t,(1,1,1)),14,4),.1,.03)
    LED=mat('led',(1,1,1),0,.5,0,((1,.965,.91),14))[0]
    body=box('body',(0,1.6,24),(150,3,110),RED,0); hole=box('hole',(0,0,23),(49.4,20,47.4),None,1.0,None,6); cut(body,[hole],.12)
    fr=box('frame',(0,-.1,23),(51.6,.9,49.6),WAL,.25); h2=box('h2',(0,0,23),(48,20,46),None,.8,None,6); cut(fr,[h2],.1)
    for c,s in(((0,24.2,23),(49,.4,47)),((-24.2,12.4,23),(.4,24,47)),((24.2,12.4,23),(.4,24,47)),((0,12.4,-.2),(49,24,.4)),((0,12.4,46.2),(49,24,.4))): box('w',c,s,WAL,0)
    pr=[]; 
    for i in range(161):
        a=2*pi*i/160; r=2.9-.2*(1-abs(math.sin(a*8)))**2; pr.append((r*math.cos(a),r*math.sin(a)))
    N=len(pr); mesh('drum',[(x,4.6+y,42.9+z) for x in(-23.9,23.9) for y,z in pr],[(i,(i+1)%N,(i+1)%N+N,i+N) for i in range(N)],WAL,40)
    box('bar',(0,2.0,39.6),(47.6,1.0,1.8),WAL,.2); box('seal',(0,2.0,38.55),(47.6,.7,.5),RUB,.15)
    ST=[]; tr=box('tray',(0,12,1.0),(46,8,2.0),RUB,.25); ra=box('rail',(0,14.2,24),(46,2.6,2.6),RUB,.25); K=[];Q=[]
    for i in range(6):
        x=(i-2.5)*7.2; c=cyl('c',2.0,.7,6); c.location=(x,12,0); K.append(c); c=cyl('c',1.82,20,28); c.location=(x,12,0); Q.append(c)
        RS=strut(0,0,i*.37,[-.22,.1,-.05,.24,-.12,.06][i],(x,12,.72)); ST.append(RS)
    cut(tr,K,.06); cut(ra,Q,.05)
    for x in(-1,1): box('led',(x*23.75,4.2,21),(.25,.9,32),LED,.1); box('ledh',(x*23.85,4.2,21),(.3,1.5,33),WAL,.1)
    area((-34,-58,92),(0,0,24),90,26,60000,(.93,.96,1)); F=[area((40,-80,40),(0,4,22),26,60,16000,(1,.97,.92))]
    F.append(area((6,-70,2),(0,8,14),70,30,9000,(1,.96,.9)))
    lk=bpy.data.collections.new('notbody')
    for o in S.objects:
        if o.type=='MESH' and o.name!='body': lk.objects.link(o)
    for l in F: l.light_linking.receiver_collection=lk
    camera((15,-86,27),(0,4,23),51)
# ---------- render ----------
r=S.render; r.engine='CYCLES'; p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices()
for d in p.devices: d.use=d.type=='METAL'
c=S.cycles; c.device='GPU'; c.samples=int(spp); c.use_adaptive_sampling=True; c.adaptive_threshold=.015; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=9; c.sample_clamp_indirect=60
r.resolution_x,r.resolution_y,r.resolution_percentage=1000,1000,int(pct); r.image_settings.file_format='PNG'; r.filepath=out
S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.view_settings.exposure=0
bake()
def key(o,attr,v,f):
    setattr(o,attr,v); o.keyframe_insert(attr,frame=f)
def ease(x): x=min(1,max(0,x)); return x*x*x*(x*(6*x-15)+10)
def go(N,fn):
    for f in range(1-1,N+2): fn(f,min(1,max(0,(f-1)/(N-1))))
    S.frame_start,S.frame_end=1,N; S.frame_step=next((int(a[5:]) for a in sys.argv if a.startswith('step=')),1); r.fps=24; r.use_motion_blur=True; r.motion_blur_shutter=.45; r.use_persistent_data=False; c.adaptive_threshold=.03
    r.filepath=out; only=[a for a in sys.argv if a.startswith('only=')]
    if only:
        for f in only[0][5:].split(','): S.frame_set(int(f)); r.filepath=out+f'{int(f):04d}'; bpy.ops.render.render(write_still=True)
    else: bpy.ops.render.render(animation=True)
# The strut crosses 4.4 inches from the lens and fills the frame. The cut between the two sets is there.
cam=S.camera; cp=Vector(cam.location); cd=cam.rotation_euler.to_matrix()@Vector((0,0,-1)); cr=cam.rotation_euler.to_matrix()@Vector((1,0,0))
def near(side): p=cp+cd*4.4+cr*side; return Vector((p.x,p.y,0))
def wiper(loc,to,lit):
    # The post crosses inches from the lens and fills the frame: the cuts to and from the saw are there.
    l=Vector(loc); d=(Vector(to)-l).normalized(); r=d.cross(Vector((0,0,1))).normalized(); o=box('wipe',(0,0,0),(41.5,5.5,5.5),WOOD77,.16); lamp=area(l-d*3-r*2,l+d*10,2.5,5,LAMP*lit,(1,.93,.82)); yaw=math.atan2(r.y,r.x)
    def at(side,f,on=True):
        key(o,'location',l+d*7.4+r*side if on else (0,0,-900),f); key(o,'rotation_euler',(0,pi/2,yaw),f); key(lamp.data,'energy',LAMP*lit if on else 0,f)
    return at
if shot=='filmrig':
    H0=[Vector(o.location) for o in ST]; E=near(0)
    def fn(f,u):
        s=(f-1)/24-.6
        for i in(5,4):
            q=s-(5-i)*.42; a=ease(q/.4); b=ease((q-.28)/.75); d=ease((q-.62)/.95)
            key(ST[i],'location',H0[i]+Vector((74*d,-34*b,1.42*a-2.5*d)),f); key(ST[i],'rotation_euler',(0,math.radians(9)*d,-.5*d),f)
        q=s-1.0; a=ease(q/.4); w=min(1,max(0,(q-.3)/1.42)); w=w*w*(1.6-.6*w); P0=H0[3]+Vector((0,0,1.42)); P1=Vector((P0.x+1,-26,P0.z)); P2=Vector((E.x,E.y,P0.z))
        p=H0[3]+Vector((0,0,1.42*a)) if w==0 else P0*(1-w)**2+P1*2*w*(1-w)+P2*w*w
        key(ST[3],'location',p,f)
    go(82,fn)
elif shot=='filmsaw':
    A,B=[(Vector(q[0]),Vector(q[1]),q[2]) for q in (WIDE,NEAR)]; cam.rotation_mode='QUATERNION'; dof=cam.data.dof; dof.use_dof=True; F=Vector((-1,-2.75,4))
    # the slot: a thin piece that the blade eats
    c0=xcyl('eat',BR_,-1,1,None,None,n=128); c0.hide_render=True; c0.display_type='WIRE'; d=fill.modifiers.new('c','BOOLEAN'); d.operation='DIFFERENCE'; d.solver='EXACT'; d.object=c0
    UP=math.radians(-44); down=lambda n: ease((n-50)/40)-ease((n-92)/16)
    wp=wiper(*WIDE[:2],3); l_=Vector(NEAR[0]); d_=(Vector(NEAR[1])-l_).normalized(); r_=d_.cross(Vector((0,0,1))).normalized(); E_=l_+d_*7.4; Q0=__import__('mathutils').Quaternion(); Q1=__import__('mathutils').Euler((0,pi/2,math.atan2(r_.y,r_.x))).to_quaternion(); keep.rotation_mode='QUATERNION'
    # sawdust: thrown back along the blade and spilled at the front. Every chip follows a thrown path and stays where it lands.
    random.seed(5); CH=[]
    for i in range(3): bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=1,location=(0,0,-900)); q=bpy.context.object; q.data.materials.append(DST); q.scale=(0,0,0); CH.append(q.data)
    def chips(N,f0,f1):
        for i in range(N):
            o=bpy.data.objects.new('chip',CH[i%3]); col.objects.link(o); b0=random.uniform(f0,f1); q=down(b0); front=random.random()<.5; fine=random.random()<.45; r=random.uniform(.02,.04) if fine else random.uniform(.04,.10)
            zc=max(.4,5.6-6.4*q); p=Vector((random.uniform(-.1,.1),-2.8 if front else random.uniform(-1.5,2.4),zc if front else 5.7)); v=Vector((random.gauss(0,16),random.uniform(-26,-4),random.uniform(-14,16))) if front else Vector((random.gauss(0,20),random.uniform(-14,60),random.uniform(20,75)))
            sc=(r,r*random.uniform(.5,1),r*random.uniform(.2,.5)); o.rotation_euler=[random.uniform(0,6) for _ in range(3)]; drag=.90 if fine else .955; f=int(b0); key(o,'scale',(0,0,0),f-1); key(o,'location',p,f-1); key(o,'scale',sc,f)
            while f<130:
                key(o,'location',p,f); w=Vector(p); v=v*drag; v.z-=386/24*(.35 if fine else .8); p=p+v/24; f+=1
                zf=5.5 if abs(p.y)<2.75 and -11.5<p.x<41 and w.z>=5.5 else 0. if (abs(p.x)<13 and -4<p.y<2.7) or (p.x**2+(p.y+1.2)**2<53) else BENCH
                if p.z<zf+.02: p.z=zf+.02; key(o,'location',p,f); break
                if abs(p.y)<2.75 and p.z<5.5 and w.z<5.5: p=w; v=Vector((v.x,-8 if w.y<0 else 8,v.z))
    chips(int(next((a[6:] for a in sys.argv if a.startswith('chips=')),2600)),56,93)
    def fn(f,u):
        q=down(f); key(head,'rotation_euler',(UP*(1-q),0,0),f); key(guard,'rotation_euler',(math.radians(150)*min(1,q*1.25),0,0),f)
        a=Vector((0,-PV.y,AZ-PV.z)); a.rotate(__import__('mathutils').Euler((UP*(1-q),0,0))); key(c0,'location',PV+a,f); key(fill,'scale',(1,1,1) if f<90 else (0,0,0),f)
        wp(-7.5*max(0,(f-1)/9)**1.4,f,f<=11)
        k=ease((f-109)/17); key(clamp,'location',(0,0,1.3*ease((f-104)/8)),f); key(keep,'location',Vector(O)*(1-k)**2+(Vector(O)+Vector((9,-17,.6)))*2*k*(1-k)+E_*k*k,f); key(keep,'rotation_quaternion',Q0.slerp(Q1,ease((k-.3)/.7)),f) # forward first, clear of the blade and the clamp
        k=ease((f-96)/14); key(off,'location',(O[0]-2.6*k,O[1]-.5*k,O[2]),f); key(off,'rotation_euler',(0,0,.05*k),f)
        z=ease((f-22)/40); p=A[0].lerp(B[0],z); g_=A[1].lerp(B[1],z); key(cam,'location',p,f); key(cam,'rotation_quaternion',(g_-p).to_track_quat('-Z','Y'),f); key(cam.data,'lens',A[2]+(B[2]-A[2])*z,f); key(dof,'focus_distance',(F-p).length,f); key(dof,'aperture_fstop',1.4,f)
        w=max(1e-3,ease((f-8)/12)-ease((f-40)/9)); key(dim,'scale',(w,1,min(1,w*3)),f); w=max(1e-3,ease((f-14)/8)-ease((f-39)/6)); key(tag,'scale',(w,1,w),f)
    go(126,fn)
elif shot=='tool':
    import json
    cam.data.type='ORTHO'; cam.data.clip_end=2000; ALL=[o for o in S.objects if o.type=='MESH']; r.film_transparent=True; REC={}; CE=math.cos(EL); want=[a[5:].split(',') for a in sys.argv if a.startswith('only=')]
    def layer(name,show,u0,u1,v0,v1,ppi,there,at=0):
        # `at`: parts that move up with the opening are placed from the underside of the header.
        # `show` is in the picture. `there` only throws shadows and reflections. All else is away.
        REC[name]=[u0,round(at-v1,3),u1-u0,round(v1-v0,3)]
        if want and name not in want[0]: return
        for o in ALL: on=o in show or o in there; o.hide_render=not on; o.visible_camera=o in show
        ppi=ppi*int(pct)/100; r.resolution_percentage=100; r.resolution_x=round((u1-u0)*ppi); r.resolution_y=round((v1-v0)*ppi); cam.data.sensor_fit='AUTO'; cam.data.ortho_scale=max(u1-u0,v1-v0)
        # The strut axis meets the footer at u=0, v=0.
        cam.location=VR*((u0+u1)/2)+VU*((v0+v1)/2)-VD*600; cam.rotation_euler=VD.to_track_quat('-Z','Y').to_euler(); r.filepath=out+name+'.png'; bpy.ops.render.render(write_still=True)
    def put(objs,dz,home={}):
        for o in objs: home.setdefault(o.name,o.location.z); o.location.z=home[o.name]+dz
    hd={n:WD[n][2]+WD[n][3] for n in WD}
    for n,(hh,sole,header,slab_) in WD.items():
        put(floor,-hh-.2); put(hd[n],90); layer('back-'+n,floor+sole,-70,70,-22,124,10,rb); layer('sole-'+n,sole,-24,24,-hh-3.5,3.5,20,floor+rb)
        put(hd[n],60); layer('head-'+n,hd[n],-70,70,60*CE-1.5,60*CE+hh+11,16,floor+sole,60*CE)
    put(floor,-5.7); put(hd['6x6'],96)
    for k,(L,parts,e) in TB.items():
        e.location.z=1+L; top=(L+2.8)*CE; put(hd['6x6'],L+2.8); layer('tube-'+k,parts,-5,5,top-(T+int({'203':26,'304':36,'406':48,'610':72}[k])-36+4.4+1.8)*CE-.6,top+1,20,floor+WD['6x6'][1]+hd['6x6'],top)
    L,parts,e=SH; bpy.data.objects[e['parts'][0]].location.z=0; e.location.z=1+L+40.6; put(hd['6x6'],1+L+42.4); layer('shaft',parts+rb,-5,5,-1.2,50,20,floor+WD['6x6'][1]+hd['6x6'])
    # `check` is one full render at 54 in with 6x6 wood: the parts on the page must match it.
    L,parts,e=TB['304']; ex=54-11-2.8-36; e.location.z=41.2; put(hd['6x6'],43); bpy.data.objects[SH[2]['parts'][0]].location.z=0; SH[2].location.z=1+76+40.6; TU=[o for o in SH[1]]
    layer('check',floor+WD['6x6'][1]+hd['6x6']+parts+rb+[o for o in TU if o.name.startswith('head')],-32,32,-12.5,70,10,[])
    REC.pop('check'); json.dump(REC,open(out+'parts.json','w'),indent=1)
elif shot=='filmwipe':
    # 1-8 the timber covers the lens after filmset 222. 9-16 the cut post leaves it, before filmset 223.
    # Everything else holds the pose of frame 222.
    A,B=[(Vector(q[0]),Vector(q[1]),q[2]) for q in (WIDE,NEAR)]; F=Vector((0,-2,8)); dof=cam.data.dof; dof.use_dof=True; dof.focus_distance=(F-B[0]).length; dof.aperture_fstop=.16
    cam.location=B[0]; cam.rotation_euler=(B[1]-B[0]).to_track_quat('-Z','Y').to_euler(); cam.data.lens=B[2]; st.location=(0,0,37+X0); shaft.location=(0,0,0); collar.location=(0,0,0); collar.rotation_euler=(0,0,.35-X0*TURN); post.location=(-47,0,0); dim.scale=tag.scale=(.001,1,.001)
    wp=wiper(*NEAR[:2],.1); go(16,lambda f,u: wp(8*max(0,(8-f)/7)**1.4 if f<=8 else -8*((f-9)/7)**1.4,f))
else:
    # a small lamp at the lens lights the strut only when it is inches away
    lp=cp-cd*3-cr*2; area(lp,lp+cd*10,2.5,5,LAMP,(1,.93,.82))
    A,B=[(Vector(q[0]),Vector(q[1]),q[2]) for q in (WIDE,NEAR)]; F=Vector((0,-2,8)); cam.rotation_mode='QUATERNION'; dof=cam.data.dof; dof.use_dof=True; TOP=37
    K=lambda f: .5*ease((f-96)/15)+.5*ease((f-122)/16)
    def back(f):
        # return: the same moves backward and faster, with the wood shore in place. 224-242 post in, 247-290 unlock, 291-317 close, 318-354 leave, 355-366 wipe
        for a,b,x,y in((223,246,222,222),(247,290,222,138),(291,317,138,96),(318,354,94,56),(355,366,10,1)):
            if f<=b: return x+(y-x)*max(0,f-a)/(b-a)
        return 1
    def fn(f,u):
        # 1-10 wipe, 11-52 measure, 56-92 place, 96-138 run out in two steps, 138-222 lock
        n=f; f=f if f<223 else back(f); key(post,'location',(-13-34*(1-ease((n-220)/22)),0,0 if n>=215 else -400),n)
        if f<=53:
            w=max(0,(f-1)/9); p=near(9*w**1.5); key(st,'location',(p.x,p.y,51) if f<=11 else (90,-30,51),n)
        else:
            w=ease((f-56)/28); d=ease((f-80)/12); key(st,'location',(58*(1-w),-26*(1-w)**1.4,TOP+2.3*(1-d)+X0*K(f)),n)
        k=K(f); key(shaft,'location',(0,0,-X0*(1-k)),n)
        h=max(1e-3,ease((f-12)/12)-ease((f-44)/9)); key(dim,'scale',(min(1,h*3),1,h),n); g_=max(1e-3,ease((f-18)/8)-ease((f-43)/6)); key(tag,'scale',(g_,1,g_),n)
        u=min(1,max(0,(f-138)/84)); k2=ease(u/.62); p=A[0].lerp(B[0],k2); q=A[1].lerp(B[1],k2); key(cam,'location',p,n); key(cam,'rotation_quaternion',(q-p).to_track_quat('-Z','Y'),n); key(cam.data,'lens',A[2]+(B[2]-A[2])*k2,n)
        key(dof,'focus_distance',(F-p).length,n); key(dof,'aperture_fstop',.16*(12**(1-k2)) if k2 else 8,n)
        m=min(1,max(0,(u-.10)/.84)); m=.5*ease(m)+.5*(m*m*(3-2*m)); c_=.5*ease((f-111)/12)+.5*m; key(collar,'location',(0,0,X0*(k-c_)),n); key(collar,'rotation_euler',(0,0,.35-X0*c_*TURN),n)
    go(366,fn)
