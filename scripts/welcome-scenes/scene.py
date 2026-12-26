# FieldShore welcome page: LS 304 strut and rig compartment, 1 unit = 1 inch. Blender 5.3, Cycles on Metal.
# blender -b --factory-startup -P scene.py -- <filmrig|filmset> <out folder/> <scalePct> <samples> [only=1,44] [step=2]
# filmrig: struts leave the compartment (played backward for the return). filmset: measure, place, lock, wood shore, leave.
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
def strut(ext=0,gap=0,spin=0,turn=0,loc=(0,0,0)):
    e=empty('strut',None,loc); top=36+4.125; sh=empty('shaft',e,(0,0,ext-4.125)); cg=empty('collar',e,(0,0,gap)); cg.rotation_euler=(0,0,spin); e['parts']=[sh.name,cg.name]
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
    patch('dec',1.756,14.2,20.8,1.32,DC,e,turn,True); patch('lab',1.756,7.6,12.2,1.7,LB,e,turn,False)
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
if shot=='filmset':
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
    post=empty('post',None,(-13,0,0)); pw=box('postw',(0,0,0),(H-1.5,5.5,5.5),wood(77),.16,post); pw.rotation_euler=(0,pi/2,0); pw.location=(0,0,1.5+(H-1.5)/2); ww=wood(19)
    for sgn,zz in((1,0),(-1,1.5)):
        vv=[(-5.2,-1.75,0),(5.2,-1.75,0),(5.2,-1.75,1.44),(-5.2,1.75,0),(5.2,1.75,0),(5.2,1.75,1.44)]; w_=mesh('wedge',vv,[(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(0,2,5,3)],ww,0,None,post)
        w_.location=(.55*sgn,0,zz); w_.rotation_euler=(0,0 if sgn>0 else pi,0)
    tag=empty('tag',None,(-15.5,-4.3,(z0+z1)/2)); mesh('tagp',[(-4,0,-2),(4,0,-2),(4,0,2),(-4,0,2)],[(0,1,2,3)],m,0,[(0,0),(1,0),(1,1),(0,1)],tag)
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
def ease(x): x=min(1,max(0,x)); return x*x*x*(x*(6*x-15)+10)
def key(o,attr,v,f):
    setattr(o,attr,v); o.keyframe_insert(attr,frame=f)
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
