"""Shared builders for the dragon and egg models (blender/dragons.py).

Everything here works in ENGINE coordinates (y up, the dragon faces +z, its left = +x) and converts to Blender's z-up
only when a mesh or bone is created: engine (x, y, z) -> Blender (x, -z, y).

Bodies are signed distance fields (ellipsoids, round cones, rounded boxes joined with smooth-min), polygonised with
surface nets and then projected exactly onto the field, with the field's gradient as the shading normal: soft,
seamless clay-like shapes with no lumps from the mesher. Every part is a skinned mesh on one armature with a fixed
bone layout shared by all dragons (see BONES below), so src/engine/vfx/dragon.ts can pose any of them.

Vertex data written for the engine:
  COLOR_0      the baked colour (so the .glb also looks right as a plain prop)
  TEXCOORD_0   (belly, accent) masks      TEXCOORD_1  (blush, mouth) masks
  the effect re-colours a dragon from these masks (colour params).
"""
import math, os, sys, json
import numpy as np
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import OUT  # noqa: E402

# ---------------------------------------------------------------------------------------------------- small maths
def to_b(P):
    P = np.asarray(P, float)
    return np.stack([P[..., 0], -P[..., 2], P[..., 1]], -1)


def nrm(v):
    v = np.asarray(v, float)
    return v / max(1e-12, np.linalg.norm(v))


def frame(fwd, up=(0, 1, 0)):
    """3x3 matrix, columns = local x (side), y (up), z (fwd) in world space"""
    z = nrm(fwd); x = np.cross(up, z)
    if np.linalg.norm(x) < 1e-6: x = np.cross((0, 0, 1), z)
    x = nrm(x); y = np.cross(z, x)
    return np.stack([x, y, z], 1)


def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def rot_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def _len(v):
    return np.sqrt(np.einsum("ij,ij->i", v, v))


def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def sstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def seg_dist(P, a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    ba = b - a; pa = P - a
    t = np.clip(pa @ ba / max(1e-12, ba @ ba), 0, 1)
    return _len(pa - t[:, None] * ba), t


# ---------------------------------------------------------------------------------------------------- SDF primitives
class Prim:
    """a distance function on (N,3) points with a bounding box (lo, hi)"""
    def __init__(self, f, lo, hi):
        self.f, self.lo, self.hi = f, np.asarray(lo, float), np.asarray(hi, float)


def ellipsoid(c, r, R=None):
    c = np.asarray(c, float); r = np.asarray(r, float); R = np.eye(3) if R is None else np.asarray(R, float)
    def f(P):
        q = (P - c) @ R
        k0 = _len(q / r); k1 = _len(q / (r * r))
        return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)
    m = r.max()
    return Prim(f, c - m, c + m)


def round_cone(a, b, r1, r2, sx=1.0):
    """capsule from a (radius r1) to b (radius r2); sx widens it along world x (an oval cross-section)"""
    a = np.asarray(a, float); b = np.asarray(b, float)
    S = np.array([1 / sx, 1, 1])
    A, Bp = a * S, b * S
    ba = Bp - A; l2 = ba @ ba; rr = r1 - r2; a2 = l2 - rr * rr; il2 = 1.0 / l2
    def f(P):
        p = P * S
        pa = p - A; y = pa @ ba; z = y - l2
        xv = pa * l2 - np.outer(y, ba); x2 = np.einsum("ij,ij->i", xv, xv)
        y2 = y * y * l2; z2 = z * z * l2
        k = np.sign(rr) * rr * rr * x2
        d3 = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - r1
        d1 = np.sqrt(x2 + z2) * il2 - r2
        d2 = np.sqrt(x2 + y2) * il2 - r1
        d = np.where(np.sign(z) * a2 * z2 > k, d1, np.where(np.sign(y) * a2 * y2 < k, d2, d3))
        return d * min(1.0, sx)
    m = max(r1, r2) * max(1.0, sx)
    return Prim(f, np.minimum(a, b) - m, np.maximum(a, b) + m)


def round_box(c, half, rad, R=None):
    c = np.asarray(c, float); half = np.asarray(half, float); R = np.eye(3) if R is None else np.asarray(R, float)
    def f(P):
        q = np.abs((P - c) @ R) - (half - rad)
        return _len(np.maximum(q, 0)) + np.minimum(q.max(1), 0) - rad
    m = np.linalg.norm(half)
    return Prim(f, c - m, c + m)


def plane(p, n):
    """half space below the plane through p with outward normal n (negative inside)"""
    p = np.asarray(p, float); n = nrm(n)
    return Prim(lambda P: (P - p) @ n, [-1e9] * 3, [1e9] * 3)


def chain(pts, radii, sx=1.0):
    """a smooth tube through points: one round cone per segment (joined exactly, no blend needed)"""
    out = []
    for i in range(len(pts) - 1):
        out.append(round_cone(pts[i], pts[i + 1], radii[i], radii[i + 1], sx))
    return out


class SDF:
    """a list of operations: ('add', prim, k) smooth union, ('sub', prim, k) smooth subtraction, ('int', prim, k)"""
    def __init__(self):
        self.ops = []

    def add(self, prims, k=0.0):
        for p in (prims if isinstance(prims, (list, tuple)) else [prims]): self.ops.append(("add", p, k))
        return self

    def sub(self, prims, k=0.0):
        for p in (prims if isinstance(prims, (list, tuple)) else [prims]): self.ops.append(("sub", p, k))
        return self

    def inter(self, prims, k=0.0):
        for p in (prims if isinstance(prims, (list, tuple)) else [prims]): self.ops.append(("int", p, k))
        return self

    def __call__(self, P):
        d = np.full(len(P), 1e3)
        # a primitive is skipped for points far outside its box; "far" must cover every blend radius used in this field
        # (a later op blends with it) and the caller's own blends (self.margin), or the field steps at the box faces
        kmax = max([k for op, p, k in self.ops] + [getattr(self, "margin", 0.0)])
        for op, p, k in self.ops:
            if op == "int":
                d = smax(d, p.f(P), k); continue
            mg = 1.5 * max(k, kmax) + 1e-9
            m = np.all((P >= p.lo - mg) & (P <= p.hi + mg), 1)
            if not m.any(): continue
            v = p.f(P[m])
            d[m] = smin(d[m], v, k) if op == "add" else smax(d[m], -v, k)
        return d

    def bbox(self):
        los = [p.lo for op, p, k in self.ops if op == "add"]; his = [p.hi for op, p, k in self.ops if op == "add"]
        return np.min(los, 0), np.max(his, 0)


def grad(sdf, V, h):
    g = np.zeros_like(V)
    for i in range(3):
        e = np.zeros(3); e[i] = h
        g[:, i] = (sdf(V + e) - sdf(V - e)) / (2 * h)
    return g


# ---------------------------------------------------------------------------------------------------- meshing
def surface_nets(sdf, cell, lo=None, hi=None):
    """polygonise sdf < 0: one vertex per surface cell, one quad per sign-changing grid edge; then each vertex is
    projected onto the zero level. Returns (V (N,3), quads (M,4), normals (N,3))"""
    if lo is None: lo, hi = sdf.bbox()
    lo = np.asarray(lo, float) - 3 * cell; hi = np.asarray(hi, float) + 3 * cell
    n = (np.ceil((hi - lo) / cell).astype(int) + 1)
    xs = [lo[i] + np.arange(n[i]) * cell for i in range(3)]
    G = np.stack(np.meshgrid(*xs, indexing="ij"), -1).reshape(-1, 3)
    D = np.empty(len(G))
    for s in range(0, len(G), 400000): D[s:s + 400000] = sdf(G[s:s + 400000])
    D = D.reshape(n)
    nx, ny, nz = n
    corners = [(0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 0), (0, 0, 1), (1, 0, 1), (0, 1, 1), (1, 1, 1)]
    C = np.stack([D[i:nx - 1 + i, j:ny - 1 + j, k:nz - 1 + k] for i, j, k in corners], -1)
    active = (C.min(-1) < 0) & (C.max(-1) >= 0)
    idx = np.argwhere(active)
    cid = -np.ones(active.shape, int); cid[active] = np.arange(len(idx))
    Ca = C[active]; off = np.array(corners, float)
    acc = np.zeros((len(idx), 3)); cnt = np.zeros(len(idx))
    for a, b in [(0, 1), (2, 3), (4, 5), (6, 7), (0, 2), (1, 3), (4, 6), (5, 7), (0, 4), (1, 5), (2, 6), (3, 7)]:
        da, db = Ca[:, a], Ca[:, b]
        m = (da < 0) != (db < 0)
        t = da[m] / (da[m] - db[m])
        acc[m] += off[a] + (off[b] - off[a]) * t[:, None]; cnt[m] += 1
    V = lo + (idx + acc / cnt[:, None]) * cell
    inside = D < 0
    quads = []
    for ax in range(3):
        b_, c_ = [(1, 2), (0, 2), (0, 1)][ax]
        sl0 = [slice(None)] * 3; sl1 = [slice(None)] * 3
        sl0[ax] = slice(0, n[ax] - 1); sl1[ax] = slice(1, n[ax])
        ch = inside[tuple(sl0)] != inside[tuple(sl1)]
        P = np.argwhere(ch)
        P = P[(P[:, b_] >= 1) & (P[:, c_] >= 1) & (P[:, b_] <= n[b_] - 2) & (P[:, c_] <= n[c_] - 2)]
        ins = inside[P[:, 0], P[:, 1], P[:, 2]]
        def c(db, dc):
            q = P.copy(); q[:, b_] += db; q[:, c_] += dc
            return cid[q[:, 0], q[:, 1], q[:, 2]]
        Q = np.stack([c(-1, -1), c(0, -1), c(0, 0), c(-1, 0)], 1)
        nq = np.cross(V[Q[:, 2]] - V[Q[:, 0]], V[Q[:, 3]] - V[Q[:, 1]])
        want = np.where(ins, 1.0, -1.0)
        flip = nq[:, ax] * want < 0
        Q[flip] = Q[flip][:, ::-1]
        quads.append(Q)
    Q = np.concatenate(quads)
    for _ in range(4):
        d = sdf(V); g = grad(sdf, V, cell * 0.5)
        V = V - (d / np.maximum(np.einsum("ij,ij->i", g, g), 1e-9))[:, None] * g
    N = grad(sdf, V, cell * 0.35)
    N /= np.maximum(_len(N), 1e-9)[:, None]
    # a couple of gentle smoothing passes along the surface (removes the grid's faint stair pattern), re-projected
    nb = [[] for _ in range(len(V))]
    for q in Q:
        for i in range(4):
            nb[q[i]].append(q[(i + 1) % 4]); nb[q[i]].append(q[(i + 3) % 4])
    deg = np.array([len(x) for x in nb]); flat = np.concatenate([np.array(x, int) for x in nb])
    own = np.repeat(np.arange(len(V)), deg)
    for _ in range(2):
        avg = np.zeros_like(V); np.add.at(avg, own, V[flat]); avg /= np.maximum(deg, 1)[:, None]
        V = V + 0.5 * (avg - V)
        d = sdf(V); g = grad(sdf, V, cell * 0.5)
        V = V - (d / np.maximum(np.einsum("ij,ij->i", g, g), 1e-9))[:, None] * g
    N = grad(sdf, V, cell * 0.35)
    N /= np.maximum(_len(N), 1e-9)[:, None]
    return V, Q, N


# ---------------------------------------------------------------------------------------------------- swept tubes
def loft(path, radii, ring=12, cap=True, sx=None, up=(0, 1, 0), tip_round=True):
    """a tube through path points with per-point radius (radius 0 at the end = a point). sx: per-point x-stretch of
    the cross-section (flattened horns / fins). Returns (V, faces as lists)"""
    path = np.asarray(path, float); n = len(path)
    V, F = [], []
    prev_x = None
    for i in range(n):
        t = path[min(i + 1, n - 1)] - path[max(i - 1, 0)]
        z = nrm(t)
        x = np.cross(up, z) if prev_x is None else prev_x - z * (prev_x @ z)
        if np.linalg.norm(x) < 1e-6: x = np.cross((1, 0, 0), z)
        x = nrm(x); y = np.cross(z, x); prev_x = x
        r = radii[i]; s = 1.0 if sx is None else sx[i]
        for k in range(ring):
            a = 2 * math.pi * k / ring
            V.append(path[i] + r * (math.cos(a) * s * x + math.sin(a) * y))
    for i in range(n - 1):
        for k in range(ring):
            a, b = i * ring + k, i * ring + (k + 1) % ring
            F.append([a, b, b + ring, a + ring])
    if cap:
        c0 = len(V); V.append(path[0]); F += [[c0, (k + 1) % ring, k] for k in range(ring)]
        c1 = len(V); V.append(path[-1]); F += [[c1, (n - 1) * ring + k, (n - 1) * ring + (k + 1) % ring] for k in range(ring)]
    return np.array(V), F


def curve(pts, n=24):
    """Catmull-Rom through pts, n samples"""
    P = np.asarray(pts, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    segs = len(P) - 3
    for i in range(n):
        u = i / (n - 1) * segs; s = min(int(u), segs - 1); t = u - s
        p0, p1, p2, p3 = P[s], P[s + 1], P[s + 2], P[s + 3]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    return np.array(out)


# ---------------------------------------------------------------------------------------------------- Blender objects
MATS = {}


def mat(name, color=(0.8, 0.8, 0.8), rough=0.6, metal=0.0, vcol=False, emit=None, emit_k=0.0, sheen=0.0, coat=0.0):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Base Color"].default_value = (*color, 1)
    if emit is not None:
        b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = emit_k
    if sheen: b.inputs["Sheen Weight"].default_value = sheen
    if coat: b.inputs["Coat Weight"].default_value = coat
    MATS[name] = m
    return m


def srgb(h):
    h = h.lstrip("#"); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mesh_normals(V, F):
    V = np.asarray(V, float); N = np.zeros_like(V)
    for f in F:
        for i in range(len(f)):
            a, b, c = V[f[i - 1]], V[f[i]], V[f[(i + 1) % len(f)]]
            N[f[i]] += np.cross(c - b, a - b)
    return N / np.maximum(_len(N), 1e-12)[:, None]


class Part:
    """a mesh being assembled: verts (engine coords), faces, per-vertex normals (or None), colours, masks, weights"""
    def __init__(self, name, material):
        self.name, self.mat = name, material
        self.V = np.zeros((0, 3)); self.F = []; self.N = None
        self.col = None; self.m0 = None; self.m1 = None; self.W = None  # W: dict bone -> weights array

    def add(self, V, F, N=None):
        o = len(self.V)
        V = np.asarray(V, float)
        if N is None: N = mesh_normals(V, F)
        self.V = np.vstack([self.V, V]); self.F += [[o + i for i in f] for f in F]
        self.N = np.asarray(N, float) if self.N is None else np.vstack([self.N, N])
        return self


def make_object(part, arm, smooth=True):
    me = bpy.data.meshes.new(part.name)
    VB = to_b(part.V)
    me.from_pydata([tuple(v) for v in VB], [], [list(f) for f in part.F])
    me.update()
    me.materials.append(part.mat)
    for p in me.polygons: p.use_smooth = smooth
    nv = len(VB)
    col = part.col if part.col is not None else np.ones((nv, 3))
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    ca.data.foreach_set("color", np.hstack([col, np.ones((nv, 1))]).astype(np.float32).ravel())
    li = np.zeros(len(me.loops), int); me.loops.foreach_get("vertex_index", li)
    for nm, m in (("mask0", part.m0), ("mask1", part.m1)):
        uv = me.uv_layers.new(name=nm)
        mm = m if m is not None else np.zeros((nv, 2))
        uv.data.foreach_set("uv", mm[li].astype(np.float32).ravel())
    if part.N is not None:
        NB = to_b(part.N)
        me.normals_split_custom_set_from_vertices([tuple(n) for n in NB])
    ob = bpy.data.objects.new(part.name, me)
    bpy.context.scene.collection.objects.link(ob)
    if arm is not None:
        ob.parent = arm
        mod = ob.modifiers.new("arm", "ARMATURE"); mod.object = arm
        for bone, w in part.W.items():
            vg = ob.vertex_groups.new(name=bone)
            nz = np.nonzero(w > 1e-4)[0]
            for i in nz: vg.add([int(i)], float(w[i]), "REPLACE")
    return ob


def make_armature(name, bones):
    """bones: list of (name, head, tail, parent) in engine coords"""
    ad = bpy.data.armatures.new(name); arm = bpy.data.objects.new(name, ad)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for nm, h, t, par in bones:
        b = ad.edit_bones.new(nm); b.head = tuple(to_b(h)); b.tail = tuple(to_b(t)); b.roll = 0
        if par: b.parent = eb[par]
        b.use_connect = False; b.use_deform = True
        eb[nm] = b
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def export_glb(name, objects):
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects: o.select_set(True)
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=False,
                              export_yup=True, export_skins=True, export_animations=False, export_morph=False,
                              export_vertex_color="NONE", export_all_vertex_colors=False, export_texcoords=True,
                              export_normals=True, export_materials="EXPORT", export_extras=True)
    mf = os.path.join(OUT, "manifest.json")
    names = json.load(open(mf)) if os.path.exists(mf) else []
    if name not in names: names.append(name)
    json.dump(sorted(names), open(mf, "w"))
    print(f"wrote {path} ({os.path.getsize(path) // 1024} KB)")


def squash(prim, c, s):
    """the primitive squashed about point c by factors s (per axis): distances scaled by min(s)"""
    c = np.asarray(c, float); s = np.asarray(s, float)
    def f(P):
        return prim.f(c + (P - c) / s) * s.min()
    lo = c + (prim.lo - c) * s; hi = c + (prim.hi - c) * s
    return Prim(f, np.minimum(lo, hi), np.maximum(lo, hi))


def union_prim(prims, k):
    """several primitives as one (smooth union), e.g. for a part built on its own"""
    def f(P):
        d = np.full(len(P), 1e3)
        for p in prims: d = smin(d, p.f(P), k)
        return d
    return Prim(f, np.min([p.lo for p in prims], 0) - k, np.max([p.hi for p in prims], 0) + k)
