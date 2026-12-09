"""quiltHide: a thick patchwork quilt dropped (cloth simulation) over a kid curled up in the default bed.
Same origin as the "bed" model (floor, footprint centre; headboard at engine -z), so put both at the same pos/rotY and
give the bed duvet: "none". Anchors: head (the bump where the kid's head is), peek (the quilt's top edge, centre)."""
import math, os, sys
import bpy
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import reset, image, normal_from_height, material, export

sc = reset()
W, L, S = 5.0, 7.6, 0.38                 # the bed model's defaults (furniture.ts bedModel)
INNER, M_TOP = W - 2 * S, 2.0
MZ0, MZ1 = -L / 2 + S + 0.02, L / 2 - S - 0.02   # mattress ends along engine z; Blender y = -z

colliders = []
def box(size, loc, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object; o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        bv = o.modifiers.new("b", "BEVEL"); bv.width = bevel; bv.segments = 4
        bpy.ops.object.modifier_apply(modifier="b")
    colliders.append(o); return o
def blob(r, loc, scale=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, rotation=[math.radians(a) for a in rot], segments=24, ring_count=16)
    o = bpy.context.object; o.scale = scale
    colliders.append(o); return o

# the bed under it (engine z -> Blender -y)
box((INNER - 0.04, -(MZ0 - MZ1), M_TOP - 1.08), (0, 0, (M_TOP + 1.08) / 2), bevel=0.17)       # mattress
for sx in (-1, 1):
    box((0.16, L - 2 * S, 0.5), (sx * (W / 2 - S / 2), 0, 0.95))                                # side rails
    box((2.0, 1.2, 0.5), (sx * 1.06, -(MZ0 + 0.55), M_TOP + 0.25), bevel=0.2)                    # pillows
box((W, S, 2.45), (0, -(L / 2 - S / 2), 2.45 / 2))                                               # footboard
box((W, S, 4.3), (0, -(-L / 2 + S / 2), 4.3 / 2))                                                # headboard
# the kid, curled on their side facing +x, head on the pillow
blob(0.62, (-0.2, -(MZ0 + 0.85), M_TOP + 0.95), (1.0, 1.0, 0.95))                                # head
blob(0.75, (-0.35, -(MZ0 + 2.05), M_TOP + 0.6), (1.15, 0.8, 0.85), (0, 0, 10))                   # shoulders
blob(0.7, (-0.15, -(MZ0 + 3.2), M_TOP + 0.55), (1.0, 1.0, 0.85))                                  # hips
blob(0.5, (0.75, -(MZ0 + 3.6), M_TOP + 0.45), (1.3, 0.75, 0.75), (0, 0, -25))                     # knees drawn up
blob(0.38, (0.2, -(MZ0 + 4.45), M_TOP + 0.3), (1.0, 1.4, 0.7))                                    # feet
for o in colliders:
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_add(type="COLLISION")
    o.collision.thickness_outer = 0.02
    o.collision.cloth_friction = 8

# the quilt: a square sheet dropped from above, top edge just over the pillows
QW, QL = 6.9, 6.5
top = -(MZ0 + 0.25)
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, top - QL / 2, M_TOP + 2.0))
q = bpy.context.object; q.name = "quiltHide"; q.scale = (QW, QL, 1)
bpy.ops.object.transform_apply(scale=True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.subdivide(number_cuts=79); bpy.ops.object.mode_set(mode="OBJECT")
cl = q.modifiers.new("cloth", "CLOTH")
s = cl.settings
s.quality = 10; s.mass = 0.6; s.air_damping = 2.0
s.tension_stiffness = 25; s.compression_stiffness = 25; s.shear_stiffness = 12; s.bending_stiffness = 4.0
s.tension_damping = 8; s.bending_damping = 1.5
cl.collision_settings.distance_min = 0.025; cl.collision_settings.collision_quality = 4
sc.frame_start, sc.frame_end = 1, 110
cl.point_cache.frame_end = 110
for f in range(1, 111):
    sc.frame_set(f)
bpy.context.view_layer.objects.active = q
bpy.ops.object.modifier_apply(modifier="cloth")
sol = q.modifiers.new("thick", "SOLIDIFY"); sol.thickness = 0.13; sol.offset = 1.0; sol.use_rim = True
sub = q.modifiers.new("smooth", "SUBSURF"); sub.levels = 1; sub.render_levels = 1
bpy.ops.object.shade_smooth()

# ---- patchwork texture: 7 x 7 patches inside a binding strip; quilting stitches; puffed patches in the normal map
N, B, PX = 7, 0.035, 1024
rng = np.random.default_rng(7)
pal = np.array([[138, 42, 46], [200, 154, 58], [42, 58, 94], [232, 220, 192], [122, 138, 94], [184, 106, 106], [58, 106, 106], [110, 70, 110]], np.float32) / 255
yy, xx = np.mgrid[0:PX, 0:PX] / PX
col = np.zeros((PX, PX, 3), np.float32); hgt = np.zeros((PX, PX), np.float32)
inner = (xx > B) & (xx < 1 - B) & (yy > B) & (yy < 1 - B)
u = (xx - B) / (1 - 2 * B) * N; v = (yy - B) / (1 - 2 * B) * N
iu, iv = np.clip(u.astype(int), 0, N - 1), np.clip(v.astype(int), 0, N - 1)
fu, fv = u - iu, v - iv
kind = rng.integers(0, 4, (N, N)); ci = rng.integers(0, len(pal), (N, N)); ci2 = rng.integers(0, len(pal), (N, N))
for a in range(N):
    for b in range(N):
        while b and ci[a, b] == ci[a, b - 1]: ci[a, b] = rng.integers(0, len(pal))
for a in range(N):
    for b in range(N):
        m = inner & (iu == a) & (iv == b)
        c1, c2 = pal[ci[a, b]], pal[ci2[a, b]] * 0.6 + pal[ci[a, b]] * 0.4
        lu, lv = fu[m], fv[m]
        if kind[a, b] == 1:   pat = (np.floor(lu * 9) % 2 == 0)                                   # stripes
        elif kind[a, b] == 2: pat = ((np.hypot((lu * 6) % 1 - 0.5, (lv * 6) % 1 - 0.5)) < 0.2)     # dots
        elif kind[a, b] == 3: pat = (np.floor(lu * 8) % 2) != (np.floor(lv * 8) % 2)              # gingham
        else:                 pat = np.zeros_like(lu, bool)                                         # plain
        col[m] = np.where(pat[:, None], c2, c1)
col[~inner] = np.array([92, 34, 40]) / 255                                                           # binding
# seams (dark), quilting stitches (light dashes just inside every seam), fabric weave grain
d = np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv))
col[inner & (d < 0.012)] *= 0.45
st = inner & (d > 0.045) & (d < 0.055) & (((np.where(np.minimum(fu, 1 - fu) < np.minimum(fv, 1 - fv), fv, fu) * 40) % 1) < 0.55)
col[st] = col[st] * 0.35 + np.array([0.93, 0.9, 0.82]) * 0.65
col *= (0.93 + 0.07 * ((np.sin(xx * PX * 1.6) * np.sin(yy * PX * 1.6)) > 0))[..., None]
col *= (0.94 + 0.06 * rng.random((PX, PX)))[..., None]
hgt[inner] = (np.sin(np.pi * fu[inner]) * np.sin(np.pi * fv[inner])) ** 0.45
edge = np.minimum(np.minimum(xx, 1 - xx), np.minimum(yy, 1 - yy))
hgt[~inner] = np.sin(np.clip(edge[~inner] / B, 0, 1) * np.pi) ** 0.5 * 0.8
hgt[st] -= 0.12
nrm = normal_from_height(hgt, 14.0)
mat = material("quilt", base=image("quilt_col", np.clip(col, 0, 1)), normal=image("quilt_nrm", nrm, non_color=True),
               normal_strength=1.0, rough=0.9, sheen=0.35)
q.data.materials.append(mat)

# anchors (Blender empties, engine names): the head bump and the quilt's top edge
for name, loc in (("anchor_head", (-0.2, -(MZ0 + 0.85), M_TOP + 1.6)), ("anchor_peek", (0, top, M_TOP + 0.9))):
    e = bpy.data.objects.new(name, None); sc.collection.objects.link(e); e.location = loc; e.parent = q
export("quiltHide", [q] + [o for o in sc.objects if o.name.startswith("anchor_")])
