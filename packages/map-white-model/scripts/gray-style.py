"""Geometry recipes for neutral architectural masters. Never modify a source file.

V2 compiles closed, single-slot, axis-aligned massing boxes to one watertight
skin in the source bounds. Authored assets keep topology and part identities.
"""
import json
import math
from collections import Counter
from pathlib import Path

CATALOG = json.loads(Path(__file__).with_name('geometry-presets.json').read_text(encoding='utf8'))
SHAPES = CATALOG['profiles']
KEYS = ('assetId', 'instanceId', 'partId')
ZONES = ('base', 'body', 'window', 'door', 'floor', 'cornice', 'roof')
COMPONENTS = {'auto', 'frame', 'door', 'eave', 'post', 'roof', 'detail', 'wall'}
LOCKED = {'glass', 'glazing', 'ground', 'terrain', 'ground-or-stone', 'decal', 'water', 'collision'}


def number(x, lo, hi, name):
    if type(x) not in (int, float) or not math.isfinite(x) or not lo <= x <= hi:
        raise ValueError(f'{name} must be within [{lo}, {hi}]')
    return x


def validate(recipe):
    if not isinstance(recipe, dict):
        raise ValueError('Expected geometry recipe object')
    version = recipe.get('version', 2)
    if type(version) != int or version not in CATALOG['versions']:
        raise ValueError('Unsupported geometry recipe version')
    if recipe.get('profile') not in (*SHAPES, 'auto') or (version == 1 and recipe['profile'] == 'auto'):
        raise ValueError('Unsupported geometry profile')
    allowed = {'profile', 'sourceSha256', 'targets', 'version'}
    if version == 2:
        allowed |= {'viewDistance', 'strength', 'parameters', 'verticalFov', 'viewportHeight', 'moduleWidth'}
    if set(recipe) - allowed:
        raise ValueError('Unknown geometry fields ' + str(set(recipe)-allowed))
    number(recipe.get('strength', 2), 2, 4, 'strength')
    number(recipe.get('verticalFov', 45), 10, 130, 'verticalFov')
    number(recipe.get('viewportHeight', 900), 100, 16384, 'viewportHeight')
    for key in ('viewDistance', 'moduleWidth'):
        if key in recipe:
            number(recipe[key], 1e-6, 1e9, key)
    params = recipe.get('parameters', {})
    if not isinstance(params, dict):
        raise ValueError('Expected parameter dictionary')
    for name, value in params.items():
        if name not in CATALOG['parameterRanges']:
            raise ValueError('Unknown geometry parameter ' + name)
        number(value, *CATALOG['parameterRanges'][name], name)
        if name.endswith('Steps') and type(value) != int:
            raise ValueError('Steps must be an integer')
    targets = {}
    if not isinstance(recipe.get('targets'), list) or not recipe['targets']:
        raise ValueError('Select geometry targets')
    for t in recipe['targets']:
        if not isinstance(t, dict) or not all(isinstance(t.get(k), str) and t[k] for k in KEYS):
            raise ValueError('Each geometry target requires three stable IDs')
        if set(t) - (set(KEYS) | ({'component', 'depthAxis'} if version == 2 else set())):
            raise ValueError('Unknown geometry target field')
        if t.get('component', 'auto') not in COMPONENTS:
            raise ValueError('Unknown component')
        if 'depthAxis' in t and (t['depthAxis'] not in ('x', 'y') or
                                 t.get('component') not in ('frame', 'door')):
            raise ValueError('Use depthAxis x or y only for frame or door')
        key = tuple(t[k] for k in KEYS)
        if key in targets:
            raise ValueError('Duplicate geometry target')
        targets[key] = t
    return targets


def profile_for(role, component, size):
    width, depth, height = size
    if component in ('frame', 'door', 'eave', 'wall') or role in ('window', 'door', 'wall', 'facade'):
        return 'architectural-edge'
    if component in ('roof', 'post') or role in ('roof', 'column', 'prop', 'furniture'):
        return 'soft-miniature'
    if role == 'massing':
        if height >= 1.75 * min(width, depth):
            return 'architectural-edge'
        if max(size) <= 1.15 * min(size):
            return 'soft-miniature'
    return 'lowpoly-cut'


def box_mass(obj, slot, bounds):
    """Reject arbitrary 8-corner polyhedra, concavities and edited seams."""
    mesh = obj.data
    if (slot['role'] != 'massing' or obj.modifiers or mesh.shape_keys or
        len(mesh.polygons) not in (6, 12) or mesh.uv_layers or mesh.color_attributes):
        return False
    if not all(abs(obj.matrix_world.col[i].xyz.normalized().dot(
            obj.matrix_world.col[j].xyz.normalized())) < 1e-5 for i, j in ((0,1),(1,2),(0,2))):
        return False
    if obj.matrix_world.col[2].xyz.normalized().z < .9999:
        return False
    corners = []
    for v in mesh.vertices:
        bits = []
        for i in range(3):
            u = (v.co[i] - bounds[0][i]) / (bounds[1][i] - bounds[0][i])
            if min(abs(u), abs(u-1)) > 1e-6:
                return False
            bits.append(round(u))
        corners.append(tuple(bits))
    if len(set(corners)) != 8:
        return False
    # A triangulated side must consist of two opposite halves sharing a diagonal.
    sides = {}
    for face in mesh.polygons:
        vs = {corners[i] for i in face.vertices}
        fixed = [(i, n) for i in range(3) for n in (0,1) if all(v[i] == n for v in vs)]
        if len(fixed) != 1 or len(vs) != len(face.vertices):
            return False
        sides.setdefault(fixed[0], []).append(vs)
    for faces in sides.values():
        if len(faces) == 1 and len(faces[0]) == 4:
            continue
        if len(faces) != 2 or any(len(f) != 3 for f in faces):
            return False
        diagonal = list(faces[0] & faces[1])
        if len(diagonal) != 2 or sum(a != b for a,b in zip(*diagonal)) != 2:
            return False
    return len(sides) == 6


def view_budget(size, recipe):
    dist = recipe.get('viewDistance', 2.25 * max(size))
    focal = .5 * recipe.get('viewportHeight', 900) / math.tan(math.radians(recipe.get('verticalFov', 45)/2))
    pixels = size[2] * focal / dist
    for level, spec in CATALOG['detail'].items():
        if pixels >= spec['minScreenHeight']:
            return dict(level=level, distance=dist, screenHeight=round(pixels, 3),
                        maxTriangles=spec['maxTriangles'])


def mass_plan(size, params, recipe, budget):
    w, d, h = size
    base = min(w, d, h)
    ref = recipe.get('moduleWidth', base)
    gain = recipe.get('strength', 2) / 2
    radius = min(.18 * base, params['bevelFraction'] * 2 * gain * base)
    inset = min(.090 * base, params['setback'] * base * gain)
    eave = min(.125 * base, params['eave'] * base * gain)
    rise = min(.235 * base, params['roofRise'] * base * gain)
    level = budget['level']
    caps = {'near':(12, 10, 8), 'mid':(7, 6, 3), 'far':(3, 3, 1)}
    bays_max, floors_max, steps_max = caps[level]
    corners = min(steps_max, params['cornerSteps'])
    steps = min(steps_max, params['roofSteps'])
    def modules(length, pitch, limit):
        return min(limit, max(1, math.floor(length / (ref * pitch) + .5)))
    bays = [modules(length, params['bayPitch'], bays_max) for length in (w,d)]
    floors = modules(h, params['floorPitch'], floors_max)
    # Control exported triangle cost by reducing repeated detail before silhouette.
    def estimate():
        total = 2*sum(bays) + 4*corners
        # Includes cap fans, plinth, floor bands, cornice, roof and aperture loops.
        return 2*total*(10+steps+4*floors) + 2*sum(bays)*floors*({'near':32,'mid':16,'far':8}[level])
    while estimate() > budget['maxTriangles']:
        if max(bays) > 1:
            bays[bays.index(max(bays))] -= 1
        elif floors > 1:
            floors -= 1
        elif corners > 1:
            corners -= 1
        elif steps > 1:
            steps -= 1
        else:
            raise ValueError('Unsatisfiable geometry detail budget')
    setback = min(inset, .105 * min(w,d) / max(1, floors-1))
    bay_width = min((a - 2*(radius + .04*base + setback*(floors-1))) / n for a,n in zip((w,d),bays))
    relief = min(params['relief'] * gain * base, .23 * bay_width, .12 * base)
    return dict(referenceWidth=ref, base=base, cornerRadius=radius, setbackPerFloor=setback,
                bays=bays, floors=floors, eaveThickness=eave, relief=relief, roofRise=rise,
                openingWidth=params['openingWidth'], openingHeight=params['openingHeight'],
                roofCurve=params['roofCurve'], cornerSteps=corners, roofSteps=steps,
                estimatedCeiling=estimate())


def mass_geometry(size, p, level):
    """Generate one connected outward-wound indexed shell in physical coordinates."""
    width, depth, height = size
    n = p['cornerSteps']
    nx, ny = p['bays']
    base = p['base']
    points, faces, zones = [], [], []
    def vertex(x, y, z):
        points.append((x, y, z))
        return len(points)-1
    def face(indices, zone):
        faces.append(indices)
        zones.append(ZONES.index(zone))
    def ring(z, offset, ratio=1):
        a, b = width*.5-offset, depth*.5-offset
        radius = p['cornerRadius'] * ratio
        edges, walls = [], {}
        for side, (cx, cy, count) in enumerate(((a-radius, -b+radius, nx),
                                                (a-radius,b-radius,ny),(-a+radius,b-radius,nx),
                                                (-a+radius,-b+radius,ny))):
            t = (side-1)*math.pi/2
            x0, y0 = ((-a+radius,-b),(a,-b+radius),(a-radius,b),(-a,b-radius))[side]
            x1, y1 = cx+math.cos(t)*radius, cy+math.sin(t)*radius
            for j in range(count):
                walls[len(edges)] = (side,j)
                edges.append(vertex(x0+(x1-x0)*j/count,y0+(y1-y0)*j/count,z))
            for j in range(n):
                angle = t+j*math.pi/(2*n)
                edges.append(vertex(cx+radius*math.cos(angle),cy+radius*math.sin(angle),z))
        return edges, walls
    def cap(line, z, flip=False):
        c = vertex(0,0,z)
        for i,a in enumerate(line):
            b = line[(i+1)%len(line)]
            face([c,b,a] if flip else [c,a,b], 'base' if flip else 'roof')
    def aperture(loop, door):
        # Real reveal, jamb and recessed back. The blind recess does not create a
        # through-passage or assign a new material to the neutral mass.
        a,b,_,d = [points[j] for j in loop]
        dx,dy = b[0]-a[0], b[1]-a[1]
        w, h = math.hypot(dx,dy), d[2]-a[2]
        x = (.77 if door else p['openingWidth'])/2
        bottom = .012 if door else (1-p['openingHeight'])*.57
        top = .86 if door else bottom+p['openingHeight']
        reveal = p['relief'] * (1.22 if door else 1)
        frame = min(w*x*.19, h*(top-bottom)*.105, base*.027)
        label = 'door' if door else 'window'
        def inset(prev, margin, dz):
            left, right = .5-x+margin/w, .5+x-margin/w
            low, high = bottom+margin/h, top-margin/h
            inner = [vertex(a[0]+dx*u-dy*dz/w,a[1]+dy*u+dx*dz/w,a[2]+h*v)
                     for u,v in ((left,low),(right,low),(right,high),(left,high))]
            for i in range(4):
                j=(i+1)%4
                face([prev[i],prev[j],inner[j],inner[i]], label)
            return inner
        loop = inset(loop,0,0)
        if level == 'near':
            lip = min(frame*.63, base*.017)
            loop = inset(loop,frame*.22,-lip)
            loop = inset(loop,frame,-lip)
        if level != 'far':
            loop = inset(loop,frame*1.18,reveal)
        else:
            # Keep actual recess even when its nested frame is below the budget.
            for j in loop:
                x0,y0,z0 = points[j]
                points[j] = (x0-dy*reveal/w,y0+dx*reveal/w,z0)
        face(loop,label)
    current,_ = ring(0,.015*base)
    cap(current,0,True)
    def connect(z,offset,zone,story=None,ratio=1):
        nonlocal current
        nxt, walls = ring(z,offset,ratio)
        for i, start in enumerate(current):
            j = (i+1)%len(current)
            quad=[start,current[j],nxt[j],nxt[i]]
            if story is not None and i in walls:
                side, col = walls[i]
                aperture(quad, story == 0 and side == 0 and col == (nx-1)//2)
            else:
                face(quad,zone)
        current = nxt
    z0 = .047*base
    connect(.018*base,0,'base')
    connect(z0,0,'base')
    connect(z0,.04*base,'base')
    ceiling = height-p['eaveThickness']-p['roofRise']
    pitch = (ceiling-z0)/p['floors']
    for i in range(p['floors']):
        edge = .04*base+i*p['setbackPerFloor']
        last = i == p['floors']-1
        z1 = z0+(i+1)*pitch
        band = min(.040*base,.085*pitch)
        connect(z1 if last else z1-band,edge,'body',i)
        if not last:
            connect(z1-band,edge-.022*base,'floor')
            connect(z1,edge-.022*base,'floor')
            connect(z1,edge+p['setbackPerFloor'],'floor')
    connect(ceiling,0,'cornice')
    connect(ceiling+p['eaveThickness']*.78,0,'cornice')
    connect(ceiling+p['eaveThickness'],.021*base,'cornice')
    for i in range(1,p['roofSteps']+1):
        # Contract all parallel rings. The roof is a real stepped tessellation.
        u=i/p['roofSteps']
        offset = (.021 + .29 * u) * base
        z = height-p['roofRise']*(1-u)**p['roofCurve']
        connect(z,offset,'roof',ratio=1-.55*u)
    cap(current,height)
    return points,faces,zones

def build_mass(obj, size, metric, bounds, params, recipe, info):
    import bpy
    import bmesh
    budget = info['budget']
    plan = mass_plan(size, params, recipe, budget)
    points, faces, zones = mass_geometry(size, plan, budget['level'])
    origin = [(bounds[0][0]+bounds[1][0])/2, (bounds[0][1]+bounds[1][1])/2, bounds[0][2]]
    verts = [tuple(origin[j]+pt[j]/metric[j] for j in range(3)) for pt in points]
    mesh = bpy.data.meshes.new(obj.data.name + '/generated')
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    if mesh.validate(verbose=False):
        raise ValueError('Invalid mass geometry ' + obj.name)
    check = bmesh.new()
    try:
        check.from_mesh(mesh)
        if (any(not e.is_manifold or not e.is_contiguous for e in check.edges) or
            any(f.calc_area() <= 0 for f in check.faces) or check.calc_volume(signed=True) <= 0):
            raise ValueError('Invalid mass closure ' + obj.name)
    finally:
        check.free()
    mesh.calc_loop_triangles()
    if len(mesh.loop_triangles) > budget['maxTriangles']:
        raise ValueError('Triangle budget exceeded')
    mesh.materials.append(obj.data.materials[0])
    mesh.attributes.new('semantic_face_group','INT','FACE')
    zone_attr = mesh.attributes.new('geometry_zone','INT','FACE')
    zone_attr.data.foreach_set('value', zones)
    obj['geometryZones'] = json.dumps(ZONES)
    obj.data = mesh
    info.update(action='generated-mass', plan=plan, zoneFaces=dict(Counter(ZONES[z] for z in zones)),
                triangles=len(mesh.loop_triangles), manifold=True, bevelWidth=plan['cornerRadius'],
                legacyWidth=min(size)*params['bevelFraction'],
                openingCount=2*sum(plan['bays'])*plan['floors'], doorCount=1)


def edge_pass(obj, params, width, segments, role, dissolve=None):
    if role in ('massing', 'bridge'):
        weld = obj.modifiers.new('SemanticStyle/white-corners','WELD')
        weld.merge_threshold = max(.000002, width / params['bevelFraction'] * 1e-6)
    angle = params['dissolveAngle'] if dissolve is None else dissolve
    if angle:
        m = obj.modifiers.new('SemanticStyle/planar','DECIMATE')
        m.decimate_type='DISSOLVE'
        m.angle_limit=math.radians(angle)
        m.delimit={'MATERIAL','SEAM','SHARP','UV','NORMAL'}
    m=obj.modifiers.new('SemanticStyle/bevel','BEVEL')
    m.limit_method='ANGLE'
    m.angle_limit=math.radians(32)
    m.width=width
    m.segments=segments
    m.use_clamp_overlap=True
    for face in obj.data.polygons:
        face.use_smooth=not params['flat']
    if params['weighted']:
        m=obj.modifiers.new('SemanticStyle/normals','WEIGHTED_NORMAL')
        m.keep_sharp=True


def authored(obj, size, span, bounds, metric, profile, component, target, params, recipe, info):
    # Preserve contact length of posts and mullions. An explicitly authored depth
    # axis is required when the façade normal cannot be inferred from the span.
    gain=recipe.get('strength',2) / 2
    change={'lowpoly-cut':.32, 'soft-miniature':.52, 'architectural-edge':.21}[profile]
    factor=1+min(.62,change*gain)
    scale=[1.,1.,1.]
    axis=max(range(3),key=lambda i:size[i])
    if component in ('frame','door','post'):
        for i in range(3):
            if i!=axis:
                scale[i]=factor
        if 'depthAxis' in target:
            depth='xy'.index(target['depthAxis'])
            if depth==axis:
                raise ValueError('Frame depth axis cannot be its length')
            scale[depth]=1+min(.48, 3.5*params['relief']*gain)
    elif component == 'eave':
        if axis == 2:
            raise ValueError('An eave should run horizontally')
        scale[2]=1+min(.65,6*params['eave']*gain)
    if any(s != 1 for s in scale):
        if obj.data.shape_keys:
            raise ValueError('Split shape keys before changing cross-section')
        center=[(a+b)*.5 for a,b in zip(*bounds)]
        for v in obj.data.vertices:
            for i in range(3):
                v.co[i]=center[i]+(v.co[i]-center[i])*scale[i]
        obj.data.update()
    ratio=recipe.get('strength',2)
    legacy=min(span)*params['bevelFraction']
    width=min(legacy*ratio, min(size)*.16/max(metric))
    lod=info['budget']['level']
    segments=min(params['segments'], {'near':8, 'mid':2, 'far':1}[lod])
    # Avoid a second bevel over imported authored edges. Preserve their authored
    # edge groups. Bound an existing larger width when it would exceed the cap.
    existing=[m for m in obj.modifiers if m.type=='BEVEL' and m.show_render]
    if existing:
        mod=existing[0]
        mod.use_clamp_overlap=True
        if mod.offset_type=='OFFSET':
            mod.width=min(max(mod.width,width),min(size)*.16/max(metric))
            mod.segments=min(max(mod.segments,segments),{'near':8,'mid':2,'far':1}[lod])
        info.update(existingBevel=True,effectiveModifierWidth=mod.width,segments=mod.segments)
    else:
        angle=params['dissolveAngle'] if info['role'] in ('massing','bridge') else 0
        edge_pass(obj,params,width,segments,info['role'],angle)
        info.update(existingBevel=False,effectiveModifierWidth=width,segments=segments)
    info.update(action='authored-section' if any(s!=1 for s in scale) else 'authored-edge',
                sectionScale=scale, legacyWidthLocal=legacy, bevelWidthLocal=width,
                safetyLimited=width < legacy*ratio-1e-9)


def style_objects(objects, recipe):
    targets=validate(recipe)
    version=recipe.get('version',2)
    found=set()
    jobs=[]
    for obj in objects:
        slots=json.loads(obj.get('semanticSlots','[]'))
        keys={tuple(s[k] for k in KEYS) for s in slots}
        if not keys.intersection(targets):
            continue
        if keys-set(targets) or any(s.get('protected') for s in slots):
            raise ValueError('Split protected or mixed part geometry first')
        if version==2 and (len(keys)>1 or len({s['role'] for s in slots})>1):
            raise ValueError('Split mixed geometry roles before styling')
        if obj.get('geometryRecipeVersion') or version==2 and any(m.name.startswith('SemanticStyle/') for m in obj.modifiers):
            raise ValueError('Replay on the original neutral master, not a styled derivative')
        found.update(keys)
        jobs.append((obj, slots, targets[next(iter(keys))]))
    if found!=set(targets):
        raise ValueError('Geometry target missing')
    details=[]
    for obj, slots, target in jobs:
        pts=[v.co for v in obj.data.vertices]
        bounds=[[fn(v[i] for v in pts) for i in range(3)] for fn in (min,max)]
        span=[b-a for a,b in zip(*bounds)]
        positive=[a for a in span if a>1e-7]
        if not positive:
            raise ValueError('Degenerate style target')
        role=slots[0]['role']
        metric=[obj.matrix_world.col[i].xyz.length for i in range(3)]
        size=[s*k for s,k in zip(span,metric)]
        component=target.get('component','auto')
        if component=='auto':
            component={'window-frame':'frame','door-frame':'frame','door':'door',
                       'eave':'eave','cornice':'eave','column':'post','post':'post'}.get(role,'auto')
        profile=recipe['profile'] if recipe['profile']!='auto' else profile_for(role,component,size)
        params={**SHAPES[profile],**recipe.get('parameters',{})}
        info=dict(target=target, object=obj.name, profile=profile, role=role, component=component, size=size)
        details.append(info)
        if version==1:
            for modifier in list(obj.modifiers):
                if modifier.name.startswith('SemanticStyle/'):
                    obj.modifiers.remove(modifier)
            width=min(positive)*params['bevelFraction']
            edge_pass(obj, params, width, params['segments'], role if len(slots)==1 else '')
            info.update(action='legacy',bevelWidthLocal=width)
            continue
        if min(size)<=1e-7 or min(size)<.025*sorted(size)[1]:
            info.update(action='unchanged-thin')
            continue
        if role in LOCKED:
            info.update(action='unchanged-role')
            continue
        info['budget']=view_budget(size,recipe)
        if len(slots)==1 and component=='auto' and box_mass(obj,slots[0],bounds):
            build_mass(obj,size,metric,bounds,params,recipe,info)
        else:
            info['budget'].pop('maxTriangles')
            info['budget']['scope']='added-edge-segments-only'
            authored(obj,size,span,bounds,metric,profile,component,target,params,recipe,info)
        obj['geometryRecipeVersion']=version
    return dict(version=version, profile=recipe['profile'], objects=len(jobs),
                changed=sum(not d['action'].startswith('unchanged') for d in details),
                strength=recipe.get('strength',2) if version==2 else 1, targets=recipe['targets'],
                parameters={**SHAPES.get(recipe['profile'],{}),**recipe.get('parameters',{})},
                details=details)

