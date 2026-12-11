"""
Blind Spot — Blender asset builder.

Builds every 3D asset the game uses and writes them to ../../assets/:
  fruit.glb   seven fruit meshes (5 apple skins + lemon + tomato) with baked colour textures, plus the hand and its ring
  thumb.jpg   hero render of a netted bag of apples (share / link preview)
  icon-512.png / icon-192.png   app icons (Android home screen / PWA)

Run headless (no Blender UI needed):
  python make_assets.py              # with `pip install bpy`
  blender -b -P make_assets.py       # or with a full Blender install
"""
import math, os, random, sys
import bpy, bmesh
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "..", "assets"))
os.makedirs(OUT, exist_ok=True)
TEX = 512
FAST = "--fast" in sys.argv


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    return sc


# --------------------------------------------------------------- geometry
def fruit_mesh(name, kind, seed):
    """UV sphere sculpted into an apple or a lemon. Keeps the sphere's UVs."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    bm.loops.layers.uv.new("UVMap")
    bmesh.ops.create_uvsphere(bm, u_segments=56, v_segments=36, radius=1.0, calc_uvs=True)
    ph1, ph2 = rnd.uniform(0, 6.28), rnd.uniform(0, 6.28)
    lob = rnd.uniform(0.02, 0.045)
    squat = rnd.uniform(0.84, 0.92)
    lean = Vector((rnd.uniform(-0.05, 0.05), rnd.uniform(-0.05, 0.05), 0))
    for v in bm.verts:
        d = v.co.normalized()
        th = math.acos(max(-1, min(1, d.z)))
        phi = math.atan2(d.y, d.x)
        z = d.z
        if kind == "apple":
            rxy = 1 + 0.09 * z + lob * math.cos(5 * phi + ph1) * max(0.0, -z) \
                + 0.015 * math.sin(3 * phi + ph2)
            p = Vector((d.x * rxy, d.y * rxy, d.z * squat))
            p.z -= 0.30 * math.exp(-(th / 0.36) ** 2)                 # stem cavity
            p.z += 0.13 * math.exp(-((math.pi - th) / 0.30) ** 2)     # calyx dimple
            p += lean * (z + 1) * 0.5
        elif kind == "tomato":  # squat, softly ribbed, shallow top dimple, no stem cavity
            rxy = 1 + 0.035 * math.cos(6 * phi + ph1) * (1 - abs(z)) + 0.02 * math.sin(3 * phi + ph2)
            p = Vector((d.x * rxy, d.y * rxy, d.z * 0.78))
            p.z -= 0.10 * math.exp(-(th / 0.30) ** 2)
        else:  # lemon: long, pointed at both ends
            tip = 0.22 * math.exp(-(th / 0.28) ** 2) + 0.18 * math.exp(-((math.pi - th) / 0.26) ** 2)
            p = Vector((d.x * 0.92, d.y * 0.92, d.z * 1.22)) * (1 + tip)
        v.co = p
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    # rotate so the stem points +Y (glTF up) after export conversion: Blender Z-up -> glTF Y-up is automatic
    return ob


def stem_mesh(name, seed, top_z):
    rnd = random.Random(seed + 99)
    bm = bmesh.new()
    rings, segs = 7, 10
    bend = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 0)).normalized() * 0.12
    prev = None
    for i in range(rings):
        t = i / (rings - 1)
        c = Vector((0, 0, top_z - 0.06 + t * 0.42)) + bend * (t * t)
        r = 0.045 * (1 - 0.35 * t) + (0.015 if i == rings - 1 else 0)
        ring = [bm.verts.new(c + Vector((math.cos(a) * r, math.sin(a) * r, 0)))
                for a in [2 * math.pi * k / segs for k in range(segs)]]
        if prev:
            for k in range(segs):
                bm.faces.new((prev[k], prev[(k + 1) % segs], ring[(k + 1) % segs], ring[k]))
        prev = ring
    bm.faces.new(list(reversed(prev)))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def calyx_mesh(name, top_z):
    """The tomato's tell: a green five-point star of sepals draped over the top, plus a stub."""
    bm = bmesh.new()
    pts, rings = 10, 6
    centre = bm.verts.new((0, 0, top_z + 0.035))
    prev = None
    rows = []
    for k in range(1, rings + 1):
        row = []
        for i in range(pts):
            a = 2 * math.pi * i / pts + 0.1 * math.sin(i * 1.7)
            reach = (0.42 if i % 2 == 0 else 0.11) * k / rings
            z = top_z + 0.035 - 0.55 * reach * reach + 0.012
            row.append(bm.verts.new((math.cos(a) * reach, math.sin(a) * reach, z)))
        rows.append(row)
    for i in range(pts):
        bm.faces.new((centre, rows[0][i], rows[0][(i + 1) % pts]))
    for k in range(rings - 1):
        a, b = rows[k], rows[k + 1]
        for i in range(pts):
            bm.faces.new((a[i], b[i], b[(i + 1) % pts], a[(i + 1) % pts]))
    stub = bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.05, radius2=0.035, depth=0.16)
    for v in stub["verts"]:
        v.co.z += top_z + 0.10
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    sol = ob.modifiers.new("thick", "SOLIDIFY")
    sol.thickness = 0.025
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier="thick")
    return ob


def calyx_material():
    m = bpy.data.materials.get("calyx") or bpy.data.materials.new("calyx")
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (0.10, 0.36, 0.06, 1)
    b.inputs["Roughness"].default_value = 0.7
    return m


# --------------------------------------------------------------- materials
SKINS = {
    #          ramp stops (position, rgb)                                   streak  blush
    "gala_a":   ([(0.0, (0.78, 0.70, 0.22)), (0.33, (0.92, 0.48, 0.12)), (0.58, (0.72, 0.07, 0.05)), (1.0, (0.42, 0.02, 0.03))], 0.65, 0.75),
    "gala_b":   ([(0.0, (0.80, 0.74, 0.28)), (0.30, (0.95, 0.52, 0.16)), (0.55, (0.76, 0.10, 0.06)), (1.0, (0.48, 0.03, 0.03))], 0.75, 0.55),
    "gala_c":   ([(0.0, (0.74, 0.68, 0.20)), (0.36, (0.90, 0.40, 0.10)), (0.62, (0.66, 0.05, 0.05)), (1.0, (0.40, 0.02, 0.03))], 0.55, 0.95),
    "crimson":  ([(0.0, (0.70, 0.30, 0.10)), (0.30, (0.62, 0.06, 0.05)), (0.70, (0.40, 0.02, 0.03)), (1.0, (0.24, 0.01, 0.03))], 0.35, 0.60),
    "green":    ([(0.0, (0.18, 0.46, 0.05)), (0.55, (0.26, 0.56, 0.08)), (0.85, (0.50, 0.62, 0.12)), (1.0, (0.70, 0.55, 0.12))], 0.20, 0.40),
    "tomato":   ([(0.0, (0.78, 0.12, 0.05)), (0.45, (0.70, 0.07, 0.04)), (1.0, (0.50, 0.03, 0.03))], 0.05, 0.20),
    "lemon":    ([(0.0, (0.98, 0.86, 0.12)), (0.60, (0.97, 0.80, 0.08)), (1.0, (0.80, 0.70, 0.10))], 0.15, 0.25),
}


def node(nt, typ, loc, **props):
    n = nt.nodes.new(typ)
    n.location = loc
    for k, v in props.items():
        setattr(n, k, v)
    return n


def skin_material(name, skin, seed, image):
    stops, streak_amt, blush_amt = SKINS[skin]
    rnd = random.Random(seed)
    mat = bpy.data.materials.new(name)
    try:
        mat.use_nodes = True
    except Exception:
        pass
    nt = mat.node_tree
    nt.nodes.clear()
    L = nt.links
    out = node(nt, "ShaderNodeOutputMaterial", (1400, 0))
    bsdf = node(nt, "ShaderNodeBsdfPrincipled", (1100, 0))
    L.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = node(nt, "ShaderNodeTexCoord", (-1200, 0))
    # streaks: fast around the girth, slow top-to-bottom -> vertical Gala striping
    sq = node(nt, "ShaderNodeMapping", (-1000, 200))
    sq.inputs["Scale"].default_value = (7.0, 7.0, 0.9)
    sq.inputs["Location"].default_value = (rnd.uniform(0, 50), rnd.uniform(0, 50), 0)
    L.new(tc.outputs["Object"], sq.inputs["Vector"])
    nz = node(nt, "ShaderNodeTexNoise", (-800, 200))
    nz.inputs["Scale"].default_value = 1.6
    nz.inputs["Detail"].default_value = 6.0
    nz.inputs["Roughness"].default_value = 0.62
    L.new(sq.outputs["Vector"], nz.inputs["Vector"])
    # blush: one side is sun-kissed
    bd = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.2, 0.6))).normalized()
    dot = node(nt, "ShaderNodeVectorMath", (-800, -50), operation="DOT_PRODUCT")
    L.new(tc.outputs["Object"], dot.inputs[0])
    dot.inputs[1].default_value = bd
    # lenticels: tiny pale dots
    vor = node(nt, "ShaderNodeTexVoronoi", (-800, -300))
    vor.inputs["Scale"].default_value = 38.0
    L.new(tc.outputs["Object"], vor.inputs["Vector"])
    dots = node(nt, "ShaderNodeMath", (-600, -300), operation="LESS_THAN")
    L.new(vor.outputs["Distance"], dots.inputs[0])
    dots.inputs[1].default_value = 0.11
    # cavities stay paler: |z|^6
    sep = node(nt, "ShaderNodeSeparateXYZ", (-1000, -500))
    L.new(tc.outputs["Object"], sep.inputs["Vector"])
    az = node(nt, "ShaderNodeMath", (-800, -500), operation="ABSOLUTE")
    L.new(sep.outputs["Z"], az.inputs[0])
    pw = node(nt, "ShaderNodeMath", (-600, -500), operation="POWER")
    L.new(az.outputs[0], pw.inputs[0])
    pw.inputs[1].default_value = 6.0

    def math(op, a, b, loc):
        m = node(nt, "ShaderNodeMath", loc, operation=op)
        for i, x in enumerate((a, b)):
            if isinstance(x, (int, float)):
                m.inputs[i].default_value = x
            else:
                L.new(x, m.inputs[i])
        return m.outputs[0]

    s = math("MULTIPLY", nz.outputs["Fac"], streak_amt * 1.6, (-400, 200))
    b = math("MULTIPLY", dot.outputs["Value"], blush_amt * 0.5, (-400, -50))
    f = math("ADD", s, b, (-200, 100))
    f = math("ADD", f, 0.5 - streak_amt * 0.8 + blush_amt * 0.15, (0, 100))
    f = math("SUBTRACT", f, math("MULTIPLY", dots.outputs[0], 0.18, (-400, -300)), (200, 0))
    f = math("SUBTRACT", f, math("MULTIPLY", pw.outputs[0], 0.55, (-400, -500)), (400, 0))
    ramp = node(nt, "ShaderNodeValToRGB", (600, 0))
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = stops[0][0], (*stops[0][1], 1)
    els[1].position, els[1].color = stops[-1][0], (*stops[-1][1], 1)
    for pos, col in stops[1:-1]:
        e = els.new(pos)
        e.color = (*col, 1)
    L.new(f, ramp.inputs["Fac"])
    L.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.62 if skin == "lemon" else 0.22 if skin == "tomato" else 0.38

    img_node = node(nt, "ShaderNodeTexImage", (800, -300))
    img_node.image = image
    nt.nodes.active = img_node
    return mat, nt, bsdf, img_node, ramp


def finalize_material(mat, nt, bsdf, img_node, ramp, skin):
    """After baking: drive Base Color from the baked image so glTF can carry it."""
    for l in list(bsdf.inputs["Base Color"].links):
        nt.links.remove(l)
    nt.links.new(img_node.outputs["Color"], bsdf.inputs["Base Color"])
    try:
        bsdf.inputs["Coat Weight"].default_value = 0.0 if skin == "lemon" else 0.35
        bsdf.inputs["Coat Roughness"].default_value = 0.25
    except KeyError:
        pass


def stem_material():
    m = bpy.data.materials.new("stem")
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (0.20, 0.12, 0.05, 1)
    b.inputs["Roughness"].default_value = 0.85
    return m


def bake(ob):
    sc = bpy.context.scene
    sc.cycles.samples = 1
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    sc.render.bake.use_pass_direct = False
    sc.render.bake.use_pass_indirect = False
    sc.render.bake.use_pass_color = True
    sc.render.bake.margin = 8
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"})


# --------------------------------------------------------------- build
VARIANTS = [("apple_gala_a", "gala_a", 11), ("apple_gala_b", "gala_b", 23), ("apple_gala_c", "gala_c", 37),
            ("apple_crimson", "crimson", 41), ("apple_green", "green", 53), ("lemon", "lemon", 67), ("tomato", "tomato", 79)]

# --------------------------------------------------------------- the hand (reaches in mid-look, sometimes steals an apple)
def flat_material(name, rgb, rough, metal=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def build_hand():
    """Cartoon hand from metaballs (soft, rounded), fingertips at x=0, arm running off to +x.
    Back of the hand faces Blender -Y (= glTF +Z, toward the game camera)."""
    mb = bpy.data.metaballs.new("hand_mb")
    mb.resolution = 0.04
    mb.threshold = 0.6
    ob = bpy.data.objects.new("hand_mb", mb)
    bpy.context.scene.collection.objects.link(ob)
    K = 1 / 0.575                                    # metaball influence radius -> visible radius

    def cap(a, b, r):
        a, b = Vector(a), Vector(b)
        e = mb.elements.new(type="CAPSULE")
        e.co = (a + b) / 2
        d = b - a
        e.size_x = d.length / 2
        e.radius = r * K
        e.rotation = Vector((1, 0, 0)).rotation_difference(d.normalized())

    def ell(c, sx, sy, sz):
        e = mb.elements.new(type="ELLIPSOID")
        e.co = c
        e.radius = 1.0
        e.size_x, e.size_y, e.size_z = sx * K, sy * K, sz * K

    ell((1.22, 0, 0), 0.50, 0.20, 0.46)                               # palm
    for tip, z, r in ((0.14, 0.31, 0.095), (0.04, 0.10, 0.10), (0.11, -0.11, 0.095), (0.30, -0.30, 0.082)):
        cap((tip + r, 0.02, z), (0.95, 0, z * 0.92), r)                # fingers
    cap((0.66, -0.06, -0.50), (1.12, -0.02, -0.30), 0.105)            # thumb
    cap((1.55, 0, 0), (2.05, 0, 0), 0.30)                            # wrist
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target="MESH")
    hand = bpy.context.view_layer.objects.active
    hand.name = "hand"
    dec = hand.modifiers.new("lighter", "DECIMATE")
    dec.ratio = 0.45
    bpy.ops.object.modifier_apply(modifier="lighter")
    print("hand tris", sum(len(p.vertices) - 2 for p in hand.data.polygons))
    for poly in hand.data.polygons:
        poly.use_smooth = True
    hand.data.materials.clear()
    hand.data.materials.append(flat_material("hand_skin", (0.93, 0.68, 0.52), 0.55))
    # knit sleeve running off-screen, with a rolled cuff
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.44, depth=6.0, location=(5.0, 0, 0), rotation=(0, math.pi / 2, 0))
    sleeve = bpy.context.active_object
    bpy.ops.mesh.primitive_torus_add(major_radius=0.44, minor_radius=0.09, location=(2.0, 0, 0), rotation=(0, math.pi / 2, 0))
    cuff = bpy.context.active_object
    knit = flat_material("sleeve", (0.10, 0.36, 0.42), 0.9)
    for o in (sleeve, cuff):
        for poly in o.data.polygons:
            poly.use_smooth = True
        o.data.materials.append(knit)
    bpy.ops.object.select_all(action="DESELECT")
    for o in (sleeve, cuff, hand):
        o.select_set(True)
    bpy.context.view_layer.objects.active = hand
    bpy.ops.object.join()
    # the ring: a separate object so the game can show or hide it
    bpy.ops.mesh.primitive_torus_add(major_radius=0.112, minor_radius=0.03, major_segments=40, minor_segments=12,
                                     location=(0.62, 0.0, -0.105), rotation=(0, math.pi / 2, 0))
    ring = bpy.context.active_object
    ring.name = "hand_ring"
    for poly in ring.data.polygons:
        poly.use_smooth = True
    ring.data.materials.append(flat_material("gold", (1.0, 0.76, 0.25), 0.25, 1.0))
    bb = [hand.matrix_world @ Vector(c) for c in hand.bound_box]
    print("hand bbox", [round(min(v[i] for v in bb), 3) for i in range(3)], [round(max(v[i] for v in bb), 3) for i in range(3)])
    return [hand, ring]


def build_fruit():
    sc = reset()
    stem_mat = stem_material()
    made = []
    for name, skin, seed in VARIANTS:
        kind = skin if skin in ("lemon", "tomato") else "apple"
        ob = fruit_mesh(name, kind, seed)
        img = bpy.data.images.new(f"{name}_skin", TEX, TEX)
        mat, nt, bsdf, imgn, ramp = skin_material(f"{name}_skin", skin, seed, img)
        ob.data.materials.append(mat)
        bake(ob)
        img.filepath_raw = os.path.join(OUT, "_tmp_" + name + ".png")
        img.file_format = "PNG"
        img.save()
        finalize_material(mat, nt, bsdf, imgn, ramp, skin)
        if kind == "apple":
            top = max(v.co.z for v in ob.data.vertices if v.co.xy.length < 0.05)
            st = stem_mesh(name + "_stem", seed, top)
            st.data.materials.append(stem_mat)
            bpy.ops.object.select_all(action="DESELECT")
            st.select_set(True)
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.join()
        if kind == "tomato":
            top = max(v.co.z for v in ob.data.vertices if v.co.xy.length < 0.05)
            cx = calyx_mesh(name + "_calyx", top)
            cx.data.materials.append(calyx_material())
            bpy.ops.object.select_all(action="DESELECT")
            cx.select_set(True)
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.join()
        made.append(ob)
        print("built", name)
    extra = build_hand()
    bpy.ops.object.select_all(action="DESELECT")
    for o in extra:
        o.select_set(True)
    for o in made:
        o.select_set(True)
    path = os.path.join(OUT, "fruit.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True,
                              export_image_format="JPEG", export_jpeg_quality=86,
                              export_apply=True, export_yup=True)
    print("wrote", path, os.path.getsize(path) // 1024, "KB")
    return made


# --------------------------------------------------------------- poster render
def pack_cluster(n, seed):
    """Tiny relaxation: drop spheres into a hanging net, pull toward the axis."""
    rnd = random.Random(seed)
    pts = [Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 2.5 * i / n + rnd.uniform(0, .5))) for i in range(n)]
    for _ in range(260):
        for p in pts:
            p.z -= 0.04
            p.x *= 0.97
            p.y *= 0.97
            if p.z < 1.0:  # bowl bottom: sphere of radius 2.4 centred at z=2.4
                c = Vector((0, 0, 2.4))
                d = p - c
                if d.length > 2.4 - 1.0:
                    p.xyz = c + d.normalized() * (2.4 - 1.0)
        for i in range(n):
            for j in range(i + 1, n):
                d = pts[j] - pts[i]
                L = d.length
                if L < 2.0 and L > 1e-6:
                    push = d.normalized() * (2.0 - L) * 0.5
                    pts[i] -= push
                    pts[j] += push
    return pts


def build_poster(fruit):
    sc = bpy.context.scene
    proto = {o.name: o for o in fruit}
    for o in fruit:
        o.hide_render = True
        o.location = (100, 100, 100)
    pts = pack_cluster(10, 5)
    rnd = random.Random(3)
    names = ["apple_gala_a", "apple_gala_b", "apple_gala_c", "apple_crimson"]
    grp_top = max(p.z for p in pts) + 1.0
    for i, p in enumerate(pts):
        src = proto[names[i % 4] if i != 6 else "apple_green"]
        ob = bpy.data.objects.new(f"inst{i}", src.data)
        sc.collection.objects.link(ob)
        ob.location = p
        ob.rotation_euler = (rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0, 6.3))
    # net: two families of spiral strands over a shrink-wrapped surface -> diamond mesh,
    # all gathered into the knot at the top (same construction the game uses at runtime)
    cen = sum(pts, Vector()) / len(pts)
    gather = Vector((0, 0, grp_top + 2.2))

    def surf(th, ph):
        d = Vector((math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)))
        h = max((p - cen).dot(d) + 1.03 for p in pts)
        q = cen + d * h
        if d.z > 0.35:
            q = q.lerp(gather, min(1, (d.z - 0.35) / 0.65) ** 0.8)
        return q

    cu = bpy.data.curves.new("net", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = 0.016
    cu.bevel_resolution = 1
    K, N, twist = 22, 70, 2.4
    for k in range(K):
        for sgn in (1, -1):
            sp = cu.splines.new("POLY")
            sp.points.add(N - 1)
            for i in range(N):
                th = 0.04 + (math.pi - 0.06) * i / (N - 1)
                q = surf(th, 2 * math.pi * k / K + sgn * twist * th)
                sp.points[i].co = (q.x, q.y, q.z, 1)
    net = bpy.data.objects.new("net", cu)
    sc.collection.objects.link(net)
    nm = bpy.data.materials.new("netmat")
    try:
        nm.use_nodes = True
    except Exception:
        pass
    b = nm.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (0.92, 0.9, 0.86, 1)
    b.inputs["Roughness"].default_value = 0.7
    net.data.materials.append(nm)
    # string
    bpy.ops.mesh.primitive_cylinder_add(radius=0.025, depth=8, location=(0, 0, gather.z + 4))
    bpy.context.active_object.data.materials.append(nm)

    # world + lights: dark stage with a warm key spot
    world = bpy.data.worlds.new("w")
    sc.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.012, 0.008, 0.007, 1)
    bpy.ops.object.light_add(type="AREA", location=(-4, -6, 7))
    key = bpy.context.active_object
    key.data.energy = 1400
    key.data.size = 3
    key.data.color = (1.0, 0.9, 0.8)
    key.rotation_euler = (math.radians(50), 0, math.radians(-30))
    bpy.ops.object.light_add(type="AREA", location=(5, 3, 3))
    rim = bpy.context.active_object
    rim.data.energy = 700
    rim.data.size = 2
    rim.data.color = (0.75, 0.82, 1.0)
    rim.rotation_euler = (math.radians(70), 0, math.radians(120))

    bpy.ops.object.camera_add(location=(0, -16, cen.z + 1.2))
    cam = bpy.context.active_object
    cam.data.lens = 70
    look = (cen + Vector((0, 0, 0.6))) - cam.location
    cam.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sc.cycles.samples = 16 if FAST else 96
    try:
        sc.cycles.use_denoising = True
    except Exception:
        pass
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "AgX"
    sc.render.image_settings.file_format = "PNG"
    for w, h, fn in [(1024, 1280, "poster.png"), (512, 512, "icon-512.png")]:
        sc.render.resolution_x, sc.render.resolution_y = w, h
        sc.render.resolution_percentage = 100
        cam.data.lens = 62 if fn == "poster.png" else 54
        sc.render.filepath = os.path.join(OUT, fn)
        bpy.ops.render.render(write_still=True)
        print("rendered", fn)


if __name__ == "__main__":
    fruit = build_fruit()
    if "--no-render" not in sys.argv:
        build_poster(fruit)
    for f in os.listdir(OUT):
        if f.startswith("_tmp_"):          # baked skins are already packed inside fruit.glb
            os.remove(os.path.join(OUT, f))
    # web sizes: icon-192 + share thumbnail (needs ffmpeg; skip quietly if missing)
    os.system(f'cd "{OUT}" && ffmpeg -v error -y -i icon-512.png -vf scale=192:192 icon-192.png'
              f' && ffmpeg -v error -y -i poster.png -vf "crop=1024:538:0:250,scale=1200:-1" -q:v 4 thumb.jpg && rm poster.png')
