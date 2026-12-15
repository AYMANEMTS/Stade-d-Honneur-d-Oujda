"""
Apartment blocks around the Stade d'Honneur — built in Blender on the real
OpenStreetMap footprints (src/data/oujda-osm.json, (c) OSM contributors, ODbL).

Style taken from the reference photo behind the OUJDA stand: 3-4 storey
concrete blocks in ochre / beige / cream, a regular window grid with sills,
floor bands and a cornice, balconies with railings, shop shutters on the
ground floor, and on the roof the usual stair hut, water tanks, satellite
dishes and antennas.

Only the blocks near the stadium get the detail (NEAR_LIMIT); the web app keeps
drawing the far ones as plain extrusions.

Run inside Blender with PROJECT_ROOT set (see build_stadium.py).
Outputs: public/models/apartments.glb, public/models/apartments.json (indices of
the OSM buildings that were replaced), and the Apartments collection in
blender/stade-oujda.blend.
"""
import bpy
import json
import math
import os
import random

try:
    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
except NameError:
    ROOT = PROJECT_ROOT  # noqa: F821

lib = {"bpy": bpy, "__name__": "lib", "PROJECT_ROOT": ROOT}
exec(compile(open(os.path.join(ROOT, "blender", "build_stadium.py"), encoding="utf-8").read(),
             "build_stadium.py", "exec"), lib)
MB, mat, B, get_coll, export_glb = lib["MB"], lib["mat"], lib["B"], lib["get_coll"], lib["export_glb"]
OUT_MODELS, OUT_BLEND = lib["OUT_MODELS"], lib["OUT_BLEND"]

# same esplanade as main.js (PLAZA): perimeter radii + 1, corner radius 22
PLAZA = dict(hx=148 + 1, hz=116 + 1, r=22)
NEAR_LIMIT = 300.0  # metres, measured as hypot(x / 1.3, z) like the stadium's oval


def in_plaza(x, z):
    hx, hz, r = PLAZA["hx"], PLAZA["hz"], PLAZA["r"]
    ax, az = abs(x) - (hx - r), abs(z) - (hz - r)
    if ax <= 0 or az <= 0:
        return abs(x) <= hx and abs(z) <= hz
    return math.hypot(ax, az) <= r


def inside(poly, x, z):
    c = False
    n = len(poly)
    for i in range(n):
        x1, z1 = poly[i]
        x2, z2 = poly[(i + 1) % n]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1) + x1:
            c = not c
    return c


PALETTE = [0xC99E74, 0xD9C3A0, 0xE5D8C0, 0xBB8E68, 0xCDB394]


def materials():
    M = [mat(f"facade_{i}", c, rough=0.92) for i, c in enumerate(PALETTE)]
    M += [
        mat("facade_band", 0xEDE6D6, rough=0.9),        # 5 floor bands, cornice, sills
        mat("window_dark", 0x1A2129, rough=0.18, metal=0.3),  # 6
        mat("window_lit", 0xFFC98A, rough=0.4),          # 7 (emissive, set below)
        mat("metal_grey", 0x5B6066, rough=0.5, metal=0.6),  # 8 shutters, railings, antennas
        mat("roof_concrete", 0xA59D90, rough=0.97),      # 9
        mat("tank_black", 0x1D1E20, rough=0.55),         # 10
        mat("tank_white", 0xE8EAEA, rough=0.4),          # 11
    ]
    lit = M[7]
    bsdf = lit.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Emission Color"].default_value = (1.0, 0.62, 0.28, 1)
    bsdf.inputs["Emission Strength"].default_value = 1.6
    return M


def build_block(mb, poly, h, rnd):
    n = len(poly)
    storeys = max(2, round(h / 3.0))
    fh = h / storeys
    wall = rnd.randrange(5)
    shops = rnd.random() < 0.45
    para = 0.9

    # roof slab (ngon; Blender triangulates concave footprints on export)
    mb.face(tuple(mb.vert(x, h, z) for x, z in poly), 9)

    def quad(a, b, y0, y1, off, m, nx, nz):
        ax, az = a[0] + nx * off, a[1] + nz * off
        bx, bz = b[0] + nx * off, b[1] + nz * off
        mb.face((mb.vert(ax, y0, az), mb.vert(bx, y0, bz), mb.vert(bx, y1, bz), mb.vert(ax, y1, az)), m)

    def box(cx, cz, ux, uz, nx, nz, w, d, y0, y1, m, d0=0.0):
        """Box on a wall: w along the wall (ux, uz), from d0 to d out of it."""
        pts = []
        for s in (-w / 2, w / 2):
            for k in (d0, d):
                pts.append((cx + ux * s + nx * k, cz + uz * s + nz * k))
        v = [mb.vert(x, y, z) for (x, z) in pts for y in (y0, y1)]
        # pts order: (-w,d0) (-w,d) (w,d0) (w,d); v = pts*2 + (y0,y1)
        F = [(1, 3, 7, 5), (0, 4, 6, 2), (2, 6, 7, 3), (0, 1, 5, 4), (4, 5, 7, 6), (0, 2, 3, 1)]
        for f in F:
            mb.face(tuple(v[k] for k in f), m)

    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        dx, dz = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dz)
        if L < 0.3:
            continue
        ux, uz = dx / L, dz / L
        nx, nz = uz, -ux
        mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        if inside(poly, mx + nx * 0.3, mz + nz * 0.3):
            nx, nz = -nx, -nz

        # wall up to the top of the parapet
        quad(a, b, 0.0, h + para, 0.0, wall, nx, nz)
        # cornice and floor bands
        quad(a, b, h - 0.3, h + 0.05, 0.07, 5, nx, nz)
        quad(a, b, h + para - 0.08, h + para, 0.05, 5, nx, nz)
        for s in range(1, storeys):
            quad(a, b, s * fh - 0.08, s * fh + 0.08, 0.04, 5, nx, nz)

        bays = int(L // 3.2)
        if bays < 1:
            continue
        for k in range(bays):
            u = (k + 0.5) * L / bays
            cx, cz = a[0] + ux * u, a[1] + uz * u
            for s in range(storeys):
                y = s * fh
                if s == 0 and shops:
                    # rolling shutter of a ground-floor shop
                    sw = min(2.6, L / bays - 0.5)
                    box(cx, cz, ux, uz, nx, nz, sw, 0.05, 0.0, 2.6, 8)
                    box(cx, cz, ux, uz, nx, nz, sw + 0.3, 0.35, 2.6, 2.9, 5)
                    continue
                ww, wh = 1.15, 1.3
                m = 7 if rnd.random() < 0.18 else 6
                box(cx, cz, ux, uz, nx, nz, ww, 0.02, y + 0.95, y + 0.95 + wh, m)
                # sill
                box(cx, cz, ux, uz, nx, nz, ww + 0.25, 0.14, y + 0.86, y + 0.95, 5)
                # balcony on the upper floors of long facades
                if s >= 1 and L > 7 and rnd.random() < 0.22:
                    bw = min(2.4, L / bays - 0.3)
                    box(cx, cz, ux, uz, nx, nz, bw, 0.95, y - 0.05, y + 0.1, 5)
                    box(cx, cz, ux, uz, nx, nz, bw, 0.95, y + 0.1, y + 1.05, 8, d0=0.9)

    # roof furniture around the centroid, only where it lands on the roof
    cx = sum(p[0] for p in poly) / n
    cz = sum(p[1] for p in poly) / n
    if inside(poly, cx, cz):
        ox, oz = rnd.uniform(-2, 2), rnd.uniform(-2, 2)
        if inside(poly, cx + ox, cz + oz):
            # stair hut (cage d'escalier)
            box(cx + ox, cz + oz, 1, 0, 0, 1, 2.6, 1.3, h, h + 2.6, wall, d0=-1.3)
            box(cx + ox, cz + oz, 1, 0, 0, 1, 2.8, 1.4, h + 2.6, h + 2.75, 5, d0=-1.4)
        for t in range(rnd.randint(1, 3)):
            tx, tz = cx + rnd.uniform(-4, 4), cz + rnd.uniform(-4, 4)
            if not inside(poly, tx, tz):
                continue
            m = 10 if rnd.random() < 0.6 else 11
            r, th = 0.55, 1.25
            ring0, ring1 = [], []
            for k in range(8):
                ang = 2 * math.pi * k / 8
                ring0.append(mb.vert(tx + r * math.cos(ang), h + 0.2, tz + r * math.sin(ang)))
                ring1.append(mb.vert(tx + r * math.cos(ang), h + 0.2 + th, tz + r * math.sin(ang)))
            for k in range(8):
                k2 = (k + 1) % 8
                mb.face((ring0[k], ring0[k2], ring1[k2], ring1[k]), m)
            mb.face(tuple(reversed(ring1)), m)
        # satellite dishes on the parapet
        for t in range(rnd.randint(0, 3)):
            i = rnd.randrange(n)
            a, b = poly[i], poly[(i + 1) % n]
            f = rnd.uniform(0.2, 0.8)
            px, pz = a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
            # step a little inwards
            px, pz = px + (cx - px) * 0.08, pz + (cz - pz) * 0.08
            r = 0.4
            yy = h + para + 0.35
            rim = [mb.vert(px + r * math.cos(2 * math.pi * k / 8), yy + 0.25 * math.sin(2 * math.pi * k / 8) * 0.5,
                           pz + r * math.sin(2 * math.pi * k / 8) * 0.6) for k in range(8)]
            mb.face(tuple(rim), 11)
        # antenna
        if rnd.random() < 0.5:
            ax_, az_ = cx + rnd.uniform(-2, 2), cz + rnd.uniform(-2, 2)
            if inside(poly, ax_, az_):
                box(ax_, az_, 1, 0, 0, 1, 0.06, 0.03, h, h + 4.0, 8, d0=-0.03)
                box(ax_, az_, 1, 0, 0, 1, 1.4, 0.02, h + 3.4, h + 3.45, 8, d0=-0.02)


def build():
    if os.path.exists(OUT_BLEND) and bpy.data.filepath != OUT_BLEND:
        bpy.ops.wm.open_mainfile(filepath=OUT_BLEND)
    c = bpy.data.collections.get("Apartments")
    if c:
        for o in list(c.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(c)
    bpy.data.orphans_purge(do_recursive=True)
    coll = get_coll("Apartments")
    M = materials()

    data = json.load(open(os.path.join(ROOT, "src", "data", "oujda-osm.json"), encoding="utf-8"))
    rnd = random.Random(2027)
    mb = MB()
    used = []
    for idx, bld in enumerate(data["buildings"]):
        h = bld[0]
        n = (len(bld) - 1) // 2
        if n < 3:
            continue
        poly = [(bld[1 + i * 2], bld[2 + i * 2]) for i in range(n)]
        cx = sum(p[0] for p in poly) / n
        cz = sum(p[1] for p in poly) / n
        if in_plaza(cx, cz) or math.hypot(cx / 1.3, cz) > NEAR_LIMIT:
            continue
        build_block(mb, poly, h, rnd)
        used.append(idx)

    ob = mb.to_object("Apartments", M, coll)
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)

    os.makedirs(OUT_MODELS, exist_ok=True)
    export_glb([ob], os.path.join(OUT_MODELS, "apartments.glb"))
    with open(os.path.join(OUT_MODELS, "apartments.json"), "w", encoding="utf-8") as f:
        json.dump({"source": "OpenStreetMap contributors (ODbL)", "replaced": used}, f)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    return {"buildings": len(used), "tris": tris}


if __name__ in ("__main__", "__mcp__"):
    result = build()
    print(result)
