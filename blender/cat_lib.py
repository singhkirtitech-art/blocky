"""SDF helpers for the cat models (blender/cats.py), copied from blender/dragon_lib.py so the cats do not depend on
another model's library. Engine coordinates (y up, the cat faces +z); engine (x, y, z) -> Blender (x, -z, y)."""
import math, os, sys, json
import numpy as np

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

