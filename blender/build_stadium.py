"""
Stade d'Honneur d'Oujda — detailed 3D assets, built in Blender.

Run inside Blender (GUI or background):
    exec(open(r"<project>/blender/build_stadium.py").read())
or  blender.exe --background --python blender/build_stadium.py

What it builds (same coordinates as the web app, see src/geometry/bowl.js):
  - Seat_hi / Seat_lo  : moulded bucket seat (reference photos), 2 levels of detail
  - Terraces_*         : real stepped concrete terraces, one per stand
  - Stairs_*           : aisle stairs (two half-steps per row)
  - Handrails          : galvanised handrails down every interior aisle
  - PitchFence         : dark-green pitch-side fence
  - Pavilion           : long cream building with the green fascia (photo 1)

Outputs:
  blender/stade-oujda.blend
  public/models/seat_hi.glb, seat_lo.glb, stadium.glb

Axis convention: the web app is Y-up (three.js). Geometry here is written in
three.js coordinates and converted with B(x, y, z) -> (x, -z, y); the glTF
exporter's +Y-up conversion turns it back exactly.
"""
import bpy
import bmesh
import math
import os

try:
    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
except NameError:  # exec() from the MCP bridge
    ROOT = PROJECT_ROOT  # noqa: F821  (set by the caller)

OUT_MODELS = os.path.join(ROOT, "public", "models")
OUT_BLEND = os.path.join(ROOT, "blender", "stade-oujda.blend")

# ---------------------------------------------------------------- venue ----
# mirror of src/venues/oujda.js
HX = 84.39 / 2
IR = 50.0
RD = 0.8
RR = 0.42
AISLE = 1.5
PROMENADE = 11.0

STANDS = [
    dict(id="honneur", t0=0, t1=1, rows=26, frh=2.4, sections=5),
    dict(id="laterale", t0=2, t1=3, rows=22, frh=1.6, sections=5),
    dict(id="virage_nord", t0=1, t1=2, rows=20, frh=1.6, sections=6),
    dict(id="virage_sud", t0=3, t1=4, rows=20, frh=1.6, sections=6),
]
PIT_R = max(IR + s["rows"] * RD for s in STANDS) + PROMENADE
GROUND_Y = min(s["frh"] + s["rows"] * RR for s in STANDS if s["id"] != "honneur") + 0.35

HALF_PI = math.pi / 2


def B(x, y, z):
    """three.js (Y-up) -> Blender (Z-up)."""
    return (x, -z, y)


def pp(t, R):
    """pathPoint() from bowl.js: x, z, nx, nz on the capsule of radius R."""
    t = ((t % 4) + 4) % 4
    if t < 1:
        return HX - 2 * HX * t, R, 0.0, 1.0
    if t < 2:
        a = HALF_PI + math.pi * (t - 1)
        nx, nz = math.cos(a), math.sin(a)
        return -HX + R * nx, R * nz, nx, nz
    if t < 3:
        return -HX + 2 * HX * (t - 2), -R, 0.0, -1.0
    a = 3 * HALF_PI + math.pi * (t - 3)
    nx, nz = math.cos(a), math.sin(a)
    return HX + R * nx, R * nz, nx, nz


def is_straight(t):
    u = ((t % 4) + 4) % 4
    return u < 1 or 2 <= u < 3


def metres_per_t(t, R):
    return 2 * HX if is_straight(t) else math.pi * R


def t_samples(a, b, r_ref):
    if b - a < 1e-9:
        return [a]
    step = 6.0 if is_straight(a) else 1.0
    n = max(1, math.ceil((b - a) * metres_per_t(a, r_ref) / step))
    return [a + (b - a) * i / n for i in range(n + 1)]


# ------------------------------------------------------------ materials ----
def hexcol(h, a=1.0):
    r, g, b = ((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255
    lin = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), a)


def mat(name, color, rough=0.9, metal=0.0, alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hexcol(color)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Alpha"].default_value = alpha
    m.use_backface_culling = False
    if alpha < 1:
        m.blend_method = "BLEND"
    return m


# -------------------------------------------------------- mesh builder ----
class MB:
    def __init__(self):
        self.v = []
        self.f = []  # (indices, mat_index, uvs)

    def vert(self, x, y, z):
        self.v.append(B(x, y, z))
        return len(self.v) - 1

    def face(self, idx, m=0, uv=None):
        self.f.append((tuple(idx), m, uv))

    def to_object(self, name, mats, coll, smooth_angle=None):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], [f[0] for f in self.f])
        me.update()
        for m in mats:
            me.materials.append(m)
        uvl = me.uv_layers.new(name="UVMap")
        for poly, (idx, mi, uv) in zip(me.polygons, self.f):
            poly.material_index = mi
            for k, li in enumerate(poly.loop_indices):
                uvl.data[li].uv = uv[k] if uv else (0.0, 0.0)
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        if smooth_angle is not None:
            for p in me.polygons:
                p.use_smooth = True
            mod = ob.modifiers.new("Smooth", "NODES") if False else None
            # Blender 4.1+: per-face smooth + sharp edges by angle
            bm = bmesh.new()
            bm.from_mesh(me)
            for e in bm.edges:
                if len(e.link_faces) == 2:
                    if e.link_faces[0].normal.angle(e.link_faces[1].normal, 0) > smooth_angle:
                        e.smooth = False
            bm.to_mesh(me)
            bm.free()
        return ob


def get_coll(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


# ------------------------------------------------------------------ seat ----
def build_seat(name, nu, prof, thick, coll, mats, extras=True, pedestal=None):
    """Moulded bucket seat. Local frame (three.js): +Z faces the pitch, Y up,
    origin on the step under the seat centre (matches bowl.js seat records)."""
    mb = MB()
    W = 0.44
    rows = []
    nv = len(prof)
    for j, (z, y) in enumerate(prof):
        back = j >= nv * 0.55
        hw = W / 2 - (0.02 * (j / (nv - 1)) if back else 0.0)
        row = []
        for i in range(nu + 1):
            u = -1 + 2 * i / nu
            x = u * hw
            yy, zz = y, z
            if not back:
                yy += 0.04 * u * u  # bucket: sides rise
            else:
                zz += 0.045 * u * u  # backrest wraps forward
            row.append((x, yy, zz))
        rows.append(row)

    def normal(j, i):
        a = rows[min(j + 1, nv - 1)][i]
        b = rows[max(j - 1, 0)][i]
        c = rows[j][min(i + 1, nu)]
        d = rows[j][max(i - 1, 0)]
        tv = (a[0] - b[0], a[1] - b[1], a[2] - b[2])
        tu = (c[0] - d[0], c[1] - d[1], c[2] - d[2])
        n = (tu[1] * tv[2] - tu[2] * tv[1], tu[2] * tv[0] - tu[0] * tv[2], tu[0] * tv[1] - tu[1] * tv[0])
        L = math.sqrt(sum(k * k for k in n)) or 1
        return (n[0] / L, n[1] / L, n[2] / L)

    top = [[mb.vert(*p) for p in row] for row in rows]
    for j in range(nv - 1):
        for i in range(nu):
            mb.face((top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i]), 0)

    if thick > 0:
        bot = []
        for j in range(nv):
            r = []
            for i in range(nu + 1):
                n = normal(j, i)
                p = rows[j][i]
                # normal of the upper surface points up/forward; go the other way
                s = -1 if (n[1] + n[2]) > 0 else 1
                r.append(mb.vert(p[0] + s * n[0] * thick, p[1] + s * n[1] * thick, p[2] + s * n[2] * thick))
            bot.append(r)
        for j in range(nv - 1):
            for i in range(nu):
                mb.face((bot[j][i], bot[j + 1][i], bot[j + 1][i + 1], bot[j][i + 1]), 0)
        # rim
        for i in range(nu):
            mb.face((top[0][i + 1], top[0][i], bot[0][i], bot[0][i + 1]), 0)
            mb.face((top[-1][i], top[-1][i + 1], bot[-1][i + 1], bot[-1][i]), 0)
        for j in range(nv - 1):
            mb.face((top[j + 1][0], top[j][0], bot[j][0], bot[j + 1][0]), 0)
            mb.face((top[j][nu], top[j + 1][nu], bot[j + 1][nu], bot[j][nu]), 0)

    def box(x0, x1, y0_, y1_, z0_, z1_, m):
        v = [mb.vert(x, y, z) for x in (x0, x1) for y in (y0_, y1_) for z in (z0_, z1_)]
        # v index: x*4 + y*2 + z
        F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        for f in F:
            mb.face(tuple(v[k] for k in f), m)

    if pedestal is None:
        pedestal = extras
    if pedestal:
        box(-0.035, 0.035, 0.0, 0.36, -0.11, 0.06, 2)

    if extras:
        # drainage hole in the pan (dark disc, flush with the surface)
        cz, cy = 0.02, 0.0
        for z, y in prof:
            pass
        # find pan height at z ~ 0.02
        best = min(prof, key=lambda p: abs(p[0] - 0.02))
        cy = best[1] + 0.004
        ring = []
        for k in range(8):
            a = 2 * math.pi * k / 8
            ring.append(mb.vert(0.022 * math.cos(a), cy, cz + 0.022 * math.sin(a)))
        mb.face(tuple(ring), 1)

        # number plate on the front of the backrest
        back_pts = [p for p in prof if p[1] > 0.5]
        (z0, y0), (z1, y1) = back_pts[0], back_pts[-1]
        def on_back(yq):
            k = (yq - y0) / (y1 - y0)
            return z0 + (z1 - z0) * k + 0.006
        pw, ph, py = 0.045, 0.022, 0.585
        q = [mb.vert(-pw, py - ph, on_back(py - ph)), mb.vert(pw, py - ph, on_back(py - ph)),
             mb.vert(pw, py + ph, on_back(py + ph)), mb.vert(-pw, py + ph, on_back(py + ph))]
        mb.face(q, 1)

        # foot plate bolted to the step
        box(-0.09, 0.09, 0.0, 0.012, -0.14, 0.09, 2)

    ob = mb.to_object(name, mats, coll, smooth_angle=math.radians(50))
    return ob


# -------------------------------------------------------------- stands ----
def stand_geo(st, mats_coll, coll):
    t0, t1, rows, frh, secs = st["t0"], st["t1"], st["rows"], st["frh"], st["sections"]
    topY = frh + rows * RR
    topR = IR + rows * RD
    midR = IR + (rows - 1) * RD / 2
    span = t1 - t0
    per = span / secs
    g = AISLE / 2 / metres_per_t(t0, midR)
    aisles = []
    for a in range(secs + 1):
        tc = t0 + per * a
        aisles.append((max(t0, tc - g), min(t1, tc + g), tc, 0 < a < secs))
    zones = []
    for a in range(secs):
        zones.append((aisles[a][1], aisles[a + 1][0]))

    rf = IR - RD / 2

    # terrace profile: (r, y, material)   0 = tread, 1 = riser
    terr = [(rf, 0.0)]
    tm = []
    for row in range(rows):
        r = IR + row * RD
        y = frh + row * RR
        terr.append((r - RD / 2, y)); tm.append(1)  # riser below this tread
        nxt = y + RR if row < rows - 1 else topY + 0.35
        terr.append((r + RD / 2, y)); tm.append(0)
        if row == rows - 1:
            terr.append((r + RD / 2, nxt)); tm.append(1)
            terr.append((topR, nxt)); tm.append(0)
    # the first point is the foot of the front wall; terr[1] is the top of it

    stair = [(rf, 0.0)]
    sm = []
    for row in range(rows):
        r = IR + row * RD
        y = frh + row * RR
        stair.append((r - RD / 2, y)); sm.append(1)
        stair.append((r, y)); sm.append(0)
        stair.append((r, y + RR / 2)); sm.append(1)
        stair.append((r + RD / 2, y + RR / 2)); sm.append(0)
        if row == rows - 1:
            stair.append((r + RD / 2, topY + 0.35)); sm.append(1)
            stair.append((topR, topY + 0.35)); sm.append(0)
        else:
            stair.append((r + RD / 2, y + RR)); sm.append(1)
    # (the riser closing each stair row is merged with the next row's first riser)

    def sweep(mb, ta, tb, prof, pmat, mat_map):
        ts = t_samples(ta, tb, midR)
        d = [0.0]
        for k in range(1, len(prof)):
            d.append(d[-1] + math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]))
        grid = []
        us = []
        for t in ts:
            us.append((t - t0) * metres_per_t(t, midR))
            col = []
            for (r, y) in prof:
                x, z, _, _ = pp(t, r)
                col.append(mb.vert(x, y, z))
            grid.append(col)
        for i in range(len(ts) - 1):
            for j in range(len(prof) - 1):
                m = mat_map[pmat[j]]
                uv = [(us[i] / 2, d[j] / 2), (us[i + 1] / 2, d[j] / 2),
                      (us[i + 1] / 2, d[j + 1] / 2), (us[i] / 2, d[j + 1] / 2)]
                mb.face((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]), m, uv)

    tmb = MB()
    for (za, zb) in zones:
        sweep(tmb, za, zb, terr, tm, {0: 0, 1: 1})
    # end caps at the two ends of the stand (fill the section down to the pitch level)
    for tcap in (t0, t1):
        ring = []
        for (r, y) in terr:
            x, z, _, _ = pp(tcap, r)
            ring.append(tmb.vert(x, y, z))
        x, z, _, _ = pp(tcap, topR)
        ring.append(tmb.vert(x, 0.0, z))
        tmb.face(tuple(ring), 1)
    terr_ob = tmb.to_object(f"Terraces_{st['id']}", [mats_coll["tread"], mats_coll["riser"]], coll,
                            smooth_angle=math.radians(35))

    smb = MB()
    for (aa, ab, tc, interior) in aisles:
        if ab - aa < 1e-6:
            continue
        sweep(smb, aa, ab, stair, sm, {0: 0, 1: 1})
        # side cheeks where the half-step stands proud of the terrace
        for tb in (aa, ab):
            if tb in (t0, t1):
                continue
            for row in range(rows):
                r = IR + row * RD
                y = frh + row * RR
                p = []
                for (rr, yy) in ((r, y), (r + RD / 2, y), (r + RD / 2, y + RR / 2), (r, y + RR / 2)):
                    x, z, _, _ = pp(tb, rr)
                    p.append(smb.vert(x, yy, z))
                smb.face(tuple(p), 1)
    stairs_ob = smb.to_object(f"Stairs_{st['id']}", [mats_coll["stair"], mats_coll["stair_riser"]], coll,
                              smooth_angle=math.radians(35))
    return terr_ob, stairs_ob, aisles


# ------------------------------------------------------ tubes and posts ----
def tube_curve(name, pts, radius, coll, material):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 1
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for k, p in enumerate(pts):
        sp.points[k].co = (*B(*p), 1.0)
    cu.materials.append(material)
    ob = bpy.data.objects.new(name, cu)
    coll.objects.link(ob)
    return ob


def post(mb, x, y0, y1, z, r, m, sides=6):
    bot = [mb.vert(x + r * math.cos(2 * math.pi * k / sides), y0, z + r * math.sin(2 * math.pi * k / sides)) for k in range(sides)]
    top = [mb.vert(x + r * math.cos(2 * math.pi * k / sides), y1, z + r * math.sin(2 * math.pi * k / sides)) for k in range(sides)]
    for k in range(sides):
        k2 = (k + 1) % sides
        mb.face((bot[k], bot[k2], top[k2], top[k]), m)
    mb.face(tuple(reversed(top)), m)


def to_mesh_and_join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    return ob


def handrails(all_aisles, coll, m_rail):
    objs = []
    pmb = MB()
    for st, aisles in all_aisles:
        rows, frh = st["rows"], st["frh"]
        for (aa, ab, tc, interior) in aisles:
            if not interior:
                continue
            pts = []
            for row in (0, rows - 1):
                r = IR + row * RD - RD / 4
                y = frh + row * RR + 0.95
                x, z, _, _ = pp(tc, r)
                pts.append((x, y, z))
            objs.append(tube_curve(f"rail_{st['id']}_{tc:.3f}", pts, 0.025, coll, m_rail))
            for row in list(range(0, rows, 4)) + [rows - 1]:
                r = IR + row * RD - RD / 4
                y = frh + row * RR
                x, z, _, _ = pp(tc, r)
                post(pmb, x, y, y + 0.95, z, 0.022, 0)
    po = pmb.to_object("RailPosts", [m_rail], coll)
    objs.append(po)
    return to_mesh_and_join(objs, "Handrails")


def pitch_fence(coll, m_post, m_mesh):
    objs = []
    pmb = MB()
    nmb = MB()
    for st in STANDS:
        frh = st["frh"]
        r = IR - RD / 2 - 0.06
        ts = t_samples(st["t0"], st["t1"], r)
        # posts every ~2.5 m
        L = (st["t1"] - st["t0"]) * metres_per_t(st["t0"], r)
        n = max(2, round(L / 2.5))
        top, bot = [], []
        for k in range(n + 1):
            t = st["t0"] + (st["t1"] - st["t0"]) * k / n
            x, z, _, _ = pp(t, r)
            post(pmb, x, frh, frh + 1.1, z, 0.03, 0)
            top.append((x, frh + 1.08, z))
            bot.append((x, frh + 0.06, z))
            # mesh panel
        for k in range(n):
            a, b = top[k], top[k + 1]
            c, d = bot[k + 1], bot[k]
            q = [nmb.vert(*d), nmb.vert(*c), nmb.vert(*b), nmb.vert(*a)]
            nmb.face(q, 0, [(0, 0), (1, 0), (1, 0.45), (0, 0.45)])
        objs.append(tube_curve(f"fence_top_{st['id']}", top, 0.03, coll, m_post))
        objs.append(tube_curve(f"fence_bot_{st['id']}", bot, 0.02, coll, m_post))
    objs.append(pmb.to_object("FencePosts", [m_post], coll))
    rails = to_mesh_and_join(objs, "PitchFence")
    panels = nmb.to_object("PitchFenceMesh", [m_mesh], coll)
    return rails, panels


# ------------------------------------------------------------ pavilion ----
def pavilion(coll, M):
    """Long low building behind the Tribune Laterale, cream walls with the dark
    green fascia seen in the reference photo."""
    mb = MB()
    cz = -(PIT_R + 6.0)  # three.js z (the Laterale is on the -Z side)
    L, D, H = 46.0, 9.0, 4.6
    y0 = GROUND_Y

    def box(x0, x1, ya, yb, z0, z1, m):
        v = [mb.vert(x, y, z) for x in (x0, x1) for y in (ya, yb) for z in (z0, z1)]
        F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        for f in F:
            mb.face(tuple(v[k] for k in f), m)

    # body
    box(-L / 2, L / 2, y0, y0 + H, cz - D / 2, cz + D / 2, 0)
    # green fascia band, slightly proud
    box(-L / 2 - 0.15, L / 2 + 0.15, y0 + H - 0.9, y0 + H + 0.25, cz - D / 2 - 0.15, cz + D / 2 + 0.15, 1)
    # roof slab
    box(-L / 2 - 0.05, L / 2 + 0.05, y0 + H + 0.25, y0 + H + 0.35, cz - D / 2 - 0.05, cz + D / 2 + 0.05, 3)
    # window band on the pitch side (+z face)
    zf = cz + D / 2
    nwin = 14
    for k in range(nwin):
        w = (L - 4) / nwin
        x0 = -L / 2 + 2 + k * w + 0.35
        box(x0, x0 + w - 0.7, y0 + 1.1, y0 + 3.2, zf - 0.02, zf + 0.06, 2)
    # entrance doors at both ends
    for sx in (-1, 1):
        x0 = sx * (L / 2 - 4.5)
        box(x0 - 1.2, x0 + 1.2, y0, y0 + 2.6, zf - 0.02, zf + 0.08, 2)
    # rooftop: water tanks and a parapet, like the buildings in the photo
    for k in range(4):
        x = -L / 2 + 6 + k * 11
        box(x - 0.6, x + 0.6, y0 + H + 0.35, y0 + H + 1.4, cz - 1.5, cz + 0.5, 4)
    ob = mb.to_object("Pavilion", [M["pav_wall"], M["pav_green"], M["glass"], M["roof"], M["tank"]], coll)
    return ob


# --------------------------------------------------------------- kiosks ----
def kiosks(all_aisles, coll, M):
    """Small white entrance huts on the promenade at the head of each stairway
    of the open stands, as seen in the aerial photo."""
    mb = MB()

    def box(cx, cz, ux, uz, nx, nz, w, d0, d1, y0, y1, m):
        pts = [(cx + ux * s + nx * k, cz + uz * s + nz * k) for s in (-w / 2, w / 2) for k in (d0, d1)]
        v = [mb.vert(x, y, z) for (x, z) in pts for y in (y0, y1)]
        F = [(1, 3, 7, 5), (0, 4, 6, 2), (2, 6, 7, 3), (0, 1, 5, 4), (4, 5, 7, 6), (0, 2, 3, 1)]
        for f in F:
            mb.face(tuple(v[k] for k in f), m)

    count = 0
    for st, aisles in all_aisles:
        if st["id"] == "honneur":
            continue
        rows, frh = st["rows"], st["frh"]
        topR = IR + rows * RD
        y0 = frh + rows * RR + 0.35
        for (aa, ab, tc, interior) in aisles:
            if not interior:
                continue
            r = topR + 4.2
            x, z, nx, nz = pp(tc, r)
            ux, uz = -nz, nx  # along the promenade
            # body: 3.4 m wide, 2.8 m deep, 2.7 m high
            box(x, z, ux, uz, nx, nz, 3.4, -1.4, 1.4, y0, y0 + 2.7, 0)
            # flat roof slab with a small overhang
            box(x, z, ux, uz, nx, nz, 3.8, -1.6, 1.6, y0 + 2.7, y0 + 2.95, 1)
            # dark doorway facing the stand
            box(x, z, ux, uz, nx, nz, 1.3, -1.42, -1.38, y0, y0 + 2.2, 2)
            # ventilation louvres on the sides
            for sgn in (-1, 1):
                cx2, cz2 = x + ux * sgn * 1.71, z + uz * sgn * 1.71
                box(cx2, cz2, nx, nz, ux * sgn, uz * sgn, 1.2, -0.01, 0.03, y0 + 1.6, y0 + 2.3, 2)
            count += 1
    ob = mb.to_object("Kiosks", [M["kiosk"], M["kiosk_roof"], M["kiosk_dark"]], coll)
    return ob, count


# ---------------------------------------------------------------- main ----
def export_glb(objs, path, draco=True):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        # the web app decodes with three's DRACOLoader (public/draco/)
        export_draco_mesh_compression_enable=draco,
        export_draco_mesh_compression_level=7,
        export_draco_position_quantization=16,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
    )


def build():
    # rebuild only this script's collections; keep the rest of the .blend
    # (e.g. the Apartments collection from build_apartments.py)
    if os.path.exists(OUT_BLEND) and bpy.data.filepath != OUT_BLEND:
        bpy.ops.wm.open_mainfile(filepath=OUT_BLEND)
    for name in ("Seats", "Stadium", "Preview"):
        c = bpy.data.collections.get(name)
        if c:
            for o in list(c.objects):
                bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.collections.remove(c)
    for o in list(bpy.data.objects):
        if not o.users_collection:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)
    bpy.context.scene.unit_settings.system = "METRIC"

    M = {
        "seat_shell": mat("seat_shell", 0xFFFFFF, rough=0.38),
        "seat_dark": mat("seat_dark", 0x141619, rough=0.6),
        "seat_metal": mat("seat_metal", 0x45484c, rough=0.45, metal=0.7),
        "tread": mat("concrete_tread", 0xB7B1A5, rough=0.95),
        "riser": mat("concrete_riser", 0xD9D6CF, rough=0.92),
        "stair": mat("stair_tread", 0xA9A49A, rough=0.95),
        "stair_riser": mat("stair_riser", 0xCFCBC2, rough=0.92),
        "rail": mat("galvanised", 0xC9CDD1, rough=0.32, metal=0.85),
        "fence": mat("fence_green", 0x1E4A33, rough=0.55, metal=0.4),
        "fence_mesh": mat("fence_mesh", 0x1E4A33, rough=0.7, metal=0.2, alpha=0.38),
        "pav_wall": mat("pavilion_wall", 0xE9E3D3, rough=0.9),
        "pav_green": mat("pavilion_green", 0x1F6B43, rough=0.6),
        "glass": mat("glass_dark", 0x27333D, rough=0.15, metal=0.4),
        "roof": mat("roof_slab", 0x9C968A, rough=0.95),
        "tank": mat("water_tank", 0xDCDCD6, rough=0.5),
        "kiosk": mat("kiosk_white", 0xF1EFEA, rough=0.85),
        "kiosk_roof": mat("kiosk_roof", 0xD9D6CF, rough=0.9),
        "kiosk_dark": mat("kiosk_dark", 0x2A2E33, rough=0.7),
    }

    c_seat = get_coll("Seats")
    c_stad = get_coll("Stadium")

    seat_mats = [M["seat_shell"], M["seat_dark"], M["seat_metal"]]
    hi_prof = [(0.215, 0.395), (0.15, 0.38), (0.04, 0.371), (-0.07, 0.378),
               (-0.14, 0.40), (-0.18, 0.47), (-0.195, 0.57), (-0.203, 0.67), (-0.21, 0.735)]
    lo_prof = [(0.215, 0.392), (0.03, 0.372), (-0.13, 0.392), (-0.18, 0.47), (-0.2, 0.62), (-0.21, 0.735)]
    # hi: the section being browsed (~300 tris); lo: every seat in the stadium (~40 tris)
    seat_hi = build_seat("Seat_hi", 6, hi_prof, 0.016, c_seat, seat_mats, extras=True)
    seat_lo = build_seat("Seat_lo", 4, lo_prof, 0.0, c_seat, seat_mats, extras=False, pedestal=True)
    # keep the seats next to the stadium origin but out of the way when viewing the .blend
    for o in (seat_hi, seat_lo):
        o.location = (0, 0, 0)

    terr, stairs, all_aisles = [], [], []
    for st in STANDS:
        a, b, aisles = stand_geo(st, M, c_stad)
        terr.append(a)
        stairs.append(b)
        all_aisles.append((st, aisles))
    rails = handrails(all_aisles, c_stad, M["rail"])
    fence, fence_mesh = pitch_fence(c_stad, M["fence"], M["fence_mesh"])
    pav = pavilion(c_stad, M)
    kio, n_kiosks = kiosks(all_aisles, c_stad, M)

    os.makedirs(OUT_MODELS, exist_ok=True)
    export_glb([seat_hi], os.path.join(OUT_MODELS, "seat_hi.glb"))
    export_glb([seat_lo], os.path.join(OUT_MODELS, "seat_lo.glb"))
    stadium_objs = terr + stairs + [rails, fence, fence_mesh, pav, kio]
    export_glb(stadium_objs, os.path.join(OUT_MODELS, "stadium.glb"))

    # a display copy of a seat block in the .blend, so the file shows a real stand
    seat_hi.location = B(0, 0, -IR + 3)  # nothing else sits there in the .blend view

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    def tris(o):
        me = o.data
        return sum(len(p.vertices) - 2 for p in me.polygons)

    return {
        "seat_hi_tris": tris(seat_hi),
        "seat_lo_tris": tris(seat_lo),
        "stadium_tris": sum(tris(o) for o in stadium_objs),
        "kiosks": n_kiosks,
        "files": sorted(os.listdir(OUT_MODELS)),
        "blend": OUT_BLEND,
    }


if __name__ in ("__main__", "__mcp__"):
    result = build()
    print(result)
