"""
Footballers and match ball for the pre-match line-up — built in Blender.

The body is a stick skeleton wrapped with the Skin modifier and smoothed with
Subdivision Surface, then each face gets a kit slot from where it sits on the
body: boots, socks, skin, shorts, shirt, sleeves, head, hair. The web app gives
each team its own colours for those slots.

Run inside Blender with PROJECT_ROOT set (see build_stadium.py).
Outputs: public/models/players.glb (objects Player, Ball) and the Players
collection in blender/stade-oujda.blend.
"""
import bpy
import bmesh
import math
import os

try:
    ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
except NameError:
    ROOT = PROJECT_ROOT  # noqa: F821

lib = {"bpy": bpy, "__name__": "lib", "PROJECT_ROOT": ROOT}
exec(compile(open(os.path.join(ROOT, "blender", "build_stadium.py"), encoding="utf-8").read(),
             "build_stadium.py", "exec"), lib)
mat, B, get_coll, export_glb = lib["mat"], lib["B"], lib["get_coll"], lib["export_glb"]
OUT_MODELS, OUT_BLEND = lib["OUT_MODELS"], lib["OUT_BLEND"]

# three.js coordinates: Y up, the player faces +Z, feet on y = 0, ~1.80 m tall
JOINTS = {
    "pelvis": ((0, 0.98, 0), (0.135, 0.10)),
    "spine": ((0, 1.18, 0.005), (0.125, 0.085)),
    "chest": ((0, 1.38, 0.01), (0.165, 0.105)),
    "neck": ((0, 1.55, 0.0), (0.055, 0.055)),
    "head": ((0, 1.66, 0.012), (0.095, 0.105)),
    "crown": ((0, 1.79, 0.0), (0.075, 0.08)),
}
for s, sx in (("L", 1), ("R", -1)):
    JOINTS.update({
        f"hip{s}": ((0.095 * sx, 0.94, 0), (0.085, 0.085)),
        f"knee{s}": ((0.105 * sx, 0.52, 0.025), (0.055, 0.058)),
        f"ankle{s}": ((0.11 * sx, 0.09, -0.01), (0.04, 0.042)),
        f"toe{s}": ((0.115 * sx, 0.035, 0.16), (0.04, 0.03)),
        f"shoulder{s}": ((0.19 * sx, 1.47, 0.0), (0.06, 0.06)),
        f"elbow{s}": ((0.235 * sx, 1.20, -0.02), (0.042, 0.042)),
        f"wrist{s}": ((0.255 * sx, 0.96, 0.02), (0.033, 0.03)),
        f"hand{s}": ((0.262 * sx, 0.87, 0.035), (0.042, 0.025)),
    })
BONES = [("pelvis", "spine"), ("spine", "chest"), ("chest", "neck"), ("neck", "head"), ("head", "crown")]
for s in "LR":
    BONES += [("pelvis", f"hip{s}"), (f"hip{s}", f"knee{s}"), (f"knee{s}", f"ankle{s}"), (f"ankle{s}", f"toe{s}"),
              ("chest", f"shoulder{s}"), (f"shoulder{s}", f"elbow{s}"), (f"elbow{s}", f"wrist{s}"),
              (f"wrist{s}", f"hand{s}")]

SLOTS = ["kit_skin", "kit_shirt", "kit_shorts", "kit_socks", "kit_boots", "kit_hair"]


def slot_for(x, y, z):
    ax = abs(x)
    if ax > 0.175 and y > 0.8:            # arms
        return 1 if y > 1.25 else 0       # sleeve / forearm
    if y < 0.11:
        return 4                          # boots
    if y < 0.47:
        return 3                          # socks
    if y < 0.66:
        return 0                          # knees
    if y < 1.02:
        return 2                          # shorts
    if y < 1.545:
        return 1                          # shirt
    if y > 1.72 or (y > 1.6 and z < -0.045):
        return 5                          # hair
    return 0                              # face, neck


def build_player(coll):
    names = list(JOINTS)
    me = bpy.data.meshes.new("PlayerSkeleton")
    me.from_pydata([B(*JOINTS[n][0]) for n in names], [(names.index(a), names.index(b)) for a, b in BONES], [])
    ob = bpy.data.objects.new("PlayerSkeleton", me)
    coll.objects.link(ob)
    skin = ob.modifiers.new("Skin", "SKIN")
    skin.use_smooth_shade = True
    sd = me.skin_vertices[0].data
    for i, n in enumerate(names):
        sd[i].radius = JOINTS[n][1]
        sd[i].use_root = (n == "pelvis")
    sub = ob.modifiers.new("Subdiv", "SUBSURF")
    sub.levels = 2
    sub.render_levels = 2

    dg = bpy.context.evaluated_depsgraph_get()
    body = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    body.name = "Player"
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.meshes.remove(me)

    # no decimation: the subdivided quads run in rings round each limb, so
    # the kit edges (sleeves, shorts, socks) stay straight lines
    pl = bpy.data.objects.new("Player", body)
    coll.objects.link(pl)
    final = body

    for s in SLOTS:
        final.materials.append(bpy.data.materials.get(s))
    for p in final.polygons:
        c = p.center  # Blender coords -> three: (x, z, -y)
        p.material_index = slot_for(c.x, c.z, -c.y)
        p.use_smooth = True
    return pl


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    return (a + ab * t - p).length


def rig_player(pl, coll):
    """Armature on the skeleton joints + distance-based skin weights, then a
    Walk cycle and an Idle loop as glTF animations."""
    from mathutils import Vector, Quaternion, Matrix

    arm_data = bpy.data.armatures.new("PlayerRig")
    rig = bpy.data.objects.new("PlayerRig", arm_data)
    coll.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones
    J = {n: Vector(B(*JOINTS[n][0])) for n in JOINTS}

    hips = eb.new("hips")
    hips.head = J["pelvis"]
    hips.tail = J["pelvis"] + Vector((0, 0, 0.1))
    made = {"hips": hips}
    tail_owner = {}
    for a, b in BONES:
        bn = eb.new(f"{a}-{b}")
        bn.head, bn.tail = J[a], J[b]
        made[bn.name] = bn
        tail_owner[b] = bn
    for a, b in BONES:
        bn = made[f"{a}-{b}"]
        bn.parent = tail_owner.get(a, hips)
        bn.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")

    # skin weights: two nearest bones by distance to the bone segment
    segs = [(bn.name, bn.head_local.copy(), bn.tail_local.copy()) for bn in arm_data.bones if bn.name != "hips"]
    groups = {name: pl.vertex_groups.new(name=name) for name, _, _ in segs}
    pl.vertex_groups.new(name="hips")
    for v in pl.data.vertices:
        d = sorted(((seg_dist(v.co, a, b), name) for name, a, b in segs))[:2]
        (d0, n0), (d1, n1) = d
        if d1 > d0 * 1.6:
            groups[n0].add([v.index], 1.0, "REPLACE")
        else:
            w0, w1 = 1 / (d0 ** 4 + 1e-6), 1 / (d1 ** 4 + 1e-6)
            groups[n0].add([v.index], w0 / (w0 + w1), "REPLACE")
            groups[n1].add([v.index], w1 / (w0 + w1), "REPLACE")
    pl.parent = rig
    mod = pl.modifiers.new("Armature", "ARMATURE")
    mod.object = rig

    # ---- actions -----------------------------------------------------
    # every rotation is about a WORLD axis (Blender X = sideways, Z = up),
    # converted into each bone's rest frame
    def local_q(bone_name, axis, angle):
        bone = arm_data.bones[bone_name]
        R = bone.matrix_local.to_3x3()
        ax = (R.inverted() @ Vector(axis)).normalized()
        return Quaternion(ax, angle)

    pose = rig.pose
    for pb in pose.bones:
        pb.rotation_mode = "QUATERNION"
    rig.animation_data_create()

    def key_action(name, frames, fn):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        rig.animation_data.action = act
        for f in range(frames + 1):
            p = f / frames
            for pb in pose.bones:
                pb.rotation_quaternion = (1, 0, 0, 0)
                pb.location = (0, 0, 0)
            fn(p)
            for pb in pose.bones:
                pb.keyframe_insert("rotation_quaternion", frame=f + 1)
                if pb.name == "hips":
                    pb.keyframe_insert("location", frame=f + 1)
        for fc in act.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
        return act

    X = (1, 0, 0)  # sideways: swing forwards/backwards
    Z = (0, 0, 1)  # up: twist
    Y = (0, 1, 0)  # front-back axis: sway
    PB = pose.bones

    def walk(p):
        s = math.sin(2 * math.pi * p)
        c = math.cos(2 * math.pi * p)
        # legs: forward is -Y in Blender, i.e. a negative angle about +X
        PB["hipL-kneeL"].rotation_quaternion = local_q("hipL-kneeL", X, -0.42 * s)
        PB["hipR-kneeR"].rotation_quaternion = local_q("hipR-kneeR", X, 0.42 * s)
        PB["kneeL-ankleL"].rotation_quaternion = local_q("kneeL-ankleL", X, 0.08 + 0.62 * max(0.0, c))
        PB["kneeR-ankleR"].rotation_quaternion = local_q("kneeR-ankleR", X, 0.08 + 0.62 * max(0.0, -c))
        PB["ankleL-toeL"].rotation_quaternion = local_q("ankleL-toeL", X, -0.25 * max(0.0, -s))
        PB["ankleR-toeR"].rotation_quaternion = local_q("ankleR-toeR", X, -0.25 * max(0.0, s))
        # arms swing against the legs
        PB["shoulderL-elbowL"].rotation_quaternion = local_q("shoulderL-elbowL", X, 0.38 * s)
        PB["shoulderR-elbowR"].rotation_quaternion = local_q("shoulderR-elbowR", X, -0.38 * s)
        PB["elbowL-wristL"].rotation_quaternion = local_q("elbowL-wristL", X, -0.35 - 0.2 * max(0.0, -s))
        PB["elbowR-wristR"].rotation_quaternion = local_q("elbowR-wristR", X, -0.35 - 0.2 * max(0.0, s))
        # body: bob twice per cycle, hips and chest twist against each other
        PB["hips"].location = (0, 0.03 * abs(c) - 0.015, 0)  # bone-local Y is up for the hips bone
        PB["hips"].rotation_quaternion = local_q("hips", Z, 0.07 * s)
        PB["spine-chest"].rotation_quaternion = local_q("spine-chest", Z, -0.1 * s)

    def idle(p):
        s = math.sin(2 * math.pi * p)
        PB["hips"].rotation_quaternion = local_q("hips", Y, 0.015 * s)
        PB["spine-chest"].rotation_quaternion = local_q("spine-chest", X, -0.02 * (1 + s))
        PB["shoulderL-elbowL"].rotation_quaternion = local_q("shoulderL-elbowL", Y, 0.04 + 0.01 * s)
        PB["shoulderR-elbowR"].rotation_quaternion = local_q("shoulderR-elbowR", Y, -0.04 - 0.01 * s)
        PB["neck-head"].rotation_quaternion = local_q("neck-head", Z, 0.05 * math.sin(2 * math.pi * p + 1))

    key_action("Idle", 96, idle)   # 4 s at 24 fps
    key_action("Walk", 24, walk)   # 1 s: two steps
    rig.animation_data.action = None
    for pb in pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    return rig


def build_ball(coll):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.11)
    # the 12 original icosahedron corners become the black panels
    corners = [v.co.copy().normalized() for v in bm.verts if len(v.link_edges) == 5]
    me = bpy.data.meshes.new("Ball")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(bpy.data.materials.get("ball_white"))
    me.materials.append(bpy.data.materials.get("ball_black"))
    for p in me.polygons:
        n = p.center.normalized()
        p.material_index = 1 if max(n.dot(c) for c in corners) > 0.94 else 0
        p.use_smooth = True
    ob = bpy.data.objects.new("Ball", me)
    coll.objects.link(ob)
    ob.location = B(0, 0.11, 0)
    return ob


def build():
    if os.path.exists(OUT_BLEND) and bpy.data.filepath != OUT_BLEND:
        bpy.ops.wm.open_mainfile(filepath=OUT_BLEND)
    c = bpy.data.collections.get("Players")
    if c:
        for o in list(c.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(c)
    for name in ("Walk", "Idle"):
        a = bpy.data.actions.get(name)
        if a:
            bpy.data.actions.remove(a)
    bpy.data.orphans_purge(do_recursive=True)
    coll = get_coll("Players")

    # neutral colours here; the app recolours shirt/shorts/socks per team
    mat("kit_skin", 0xB98563, rough=0.55)
    mat("kit_shirt", 0x1D7A46, rough=0.65)
    mat("kit_shorts", 0xF2F2F2, rough=0.7)
    mat("kit_socks", 0x1D7A46, rough=0.8)
    mat("kit_boots", 0x111111, rough=0.35)
    mat("kit_hair", 0x1A1410, rough=0.8)
    mat("ball_white", 0xF4F4F0, rough=0.35)
    mat("ball_black", 0x15171A, rough=0.4)

    pl = build_player(coll)
    rig = rig_player(pl, coll)
    ball = build_ball(coll)
    tris = sum(len(p.vertices) - 2 for p in pl.data.polygons)

    os.makedirs(OUT_MODELS, exist_ok=True)
    rig.location = (0, 0, 0)
    export_glb([rig, pl, ball], os.path.join(OUT_MODELS, "players.glb"))
    # in the .blend, leave the player standing next to the centre spot
    rig.location = B(1.5, 0, 0)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    return {
        "player_tris": tris,
        "ball_tris": sum(len(p.vertices) - 2 for p in ball.data.polygons),
        "actions": [a.name for a in bpy.data.actions],
        "bones": len(rig.data.bones),
    }


if __name__ in ("__main__", "__mcp__"):
    result = build()
    print(result)
