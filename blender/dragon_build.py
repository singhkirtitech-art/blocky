"""The generic dragon: one skeleton layout, a signed-distance body (core + head + legs), a hinged lower jaw, eyes with
iris/pupil caps, highlights and blinking lids, horns, a back ridge, membrane wings with finger bones, claws and a tail
tip. blender/dragons.py describes each kind with key points and calls Dragon.build().

Bone layout (all kinds): root > hips > spine > chest > neck1 > neck2 > neck3 > head > jaw, eyeL/eyeR, lidL/lidR;
hips > tail1..tail6; hips > thighL > shinL > footL (and R); chest > armL > forearmL > pawL (and R);
chest > wingL1 > wingL2 > fingerL1..3 (and R). L = the dragon's left = +x (it faces +z).
"""
import math, json
import numpy as np
import bpy
from dragon_lib import (SDF, Part, mesh_normals, chain, curve, ellipsoid, export_glb, frame, grad, loft, make_armature,
                        make_object, mat, nrm, round_cone, seg_dist, smax, smin, srgb, sstep, surface_nets, _len)


# ---------------------------------------------------------------------------------------------------- geometry helpers
def ell_grid(c, R, sc, rad, a0, a1, b0, b1, na, nb):
    """a patch of an ellipsoid: direction d(a, b) = cos b (cos a up + sin a fwd) + sin b side, in the frame R
    (columns side, up, fwd), radii rad*sc. Returns V (na*nb, 3), quads, normals"""
    A = np.linspace(a0, a1, na); Bv = np.linspace(b0, b1, nb)
    V, N = [], []
    for a in A:
        for b in Bv:
            d = np.array([math.sin(b), math.cos(b) * math.cos(a), math.cos(b) * math.sin(a)])
            p = d * sc * rad
            V.append(c + R @ p); N.append(R @ nrm(d / (sc * sc)))
    F = [[i * nb + j, i * nb + j + 1, (i + 1) * nb + j + 1, (i + 1) * nb + j] for i in range(na - 1) for j in range(nb - 1)]
    return np.array(V), F, np.array(N)


def cap(c, R, sc, rad, axis_local, theta, rings=10, segs=28):
    """a spherical (ellipsoidal) cap around a local direction, polar angle 0..theta. Returns V, F, N"""
    ax = nrm(axis_local)
    t1 = nrm(np.cross(ax, [0, 1, 0] if abs(ax[1]) < 0.9 else [1, 0, 0])); t2 = np.cross(ax, t1)
    V, N = [c + R @ (ax * sc * rad)], [R @ nrm(ax / (sc * sc))]
    for i in range(1, rings + 1):
        th = theta * i / rings
        for j in range(segs):
            ph = 2 * math.pi * j / segs
            d = math.cos(th) * ax + math.sin(th) * (math.cos(ph) * t1 + math.sin(ph) * t2)
            V.append(c + R @ (d * sc * rad)); N.append(R @ nrm(d / (sc * sc)))
    F = [[0, 1 + (j + 1) % segs, 1 + j] for j in range(segs)]
    for i in range(rings - 1):
        o0, o1 = 1 + i * segs, 1 + (i + 1) * segs
        for j in range(segs):
            F.append([o0 + j, o0 + (j + 1) % segs, o1 + (j + 1) % segs, o1 + j])
    return np.array(V), F, np.array(N)


def fix_winding(V, F, N):
    """make each face's winding agree with the vertex normals (outward)"""
    out = []
    for f in F:
        a, b, c = V[f[0]], V[f[1]], V[f[2]]
        n = np.cross(b - a, c - a)
        out.append(f if n @ N[f].sum(0) >= 0 else f[::-1])
    return out


def coons(C0, C1, D0, D1, nu, nv):
    """Coons patch from four boundary functions: C0(u) at v=0, C1(u) at v=1, D0(v) at u=0, D1(v) at u=1"""
    P = np.zeros((nv, nu, 3))
    P00, P10, P01, P11 = C0(0), C0(1), C1(0), C1(1)
    for j in range(nv):
        v = j / (nv - 1)
        for i in range(nu):
            u = i / (nu - 1)
            P[j, i] = (1 - v) * C0(u) + v * C1(u) + (1 - u) * D0(v) + u * D1(v) - (
                (1 - u) * (1 - v) * P00 + u * (1 - v) * P10 + (1 - u) * v * P01 + u * v * P11)
    return P


def polyfun(pts):
    """a function u in [0,1] -> point along a polyline (arc-length parametrised)"""
    P = np.asarray(pts, float); L = np.concatenate([[0], np.cumsum(_len(np.diff(P, axis=0)))]); L /= L[-1]
    def f(u):
        i = min(np.searchsorted(L, u, side="right") - 1, len(P) - 2); t = (u - L[i]) / max(1e-9, L[i + 1] - L[i])
        return P[i] * (1 - t) + P[i + 1] * t
    return f


def nearest_on_polyline(P, poly):
    """for each point: arc length s of the nearest point on the polyline, the nearest point, the segment index"""
    poly = np.asarray(poly, float)
    best = np.full(len(P), 1e9); S = np.zeros(len(P)); Q = np.zeros_like(P); I = np.zeros(len(P), int)
    cum = np.concatenate([[0], np.cumsum(_len(np.diff(poly, axis=0)))])
    for i in range(len(poly) - 1):
        d, t = seg_dist(P, poly[i], poly[i + 1])
        m = d < best
        best[m] = d[m]; S[m] = cum[i] + t[m] * (cum[i + 1] - cum[i]); Q[m] = poly[i] + t[m, None] * (poly[i + 1] - poly[i]); I[m] = i
    return S, Q, I, best


# ---------------------------------------------------------------------------------------------------- the dragon
class Dragon:
    def __init__(self, name, cell):
        from dragon_lib import MATS
        MATS.clear()
        self.name, self.cell = name, cell
        self.core, self.headg, self.legs, self.holes, self.sockets = SDF(), SDF(), SDF(), SDF(), SDF()
        self.k_head, self.k_legs, self.k_hole = 0.05, 0.03, 0.01
        self.mouth = None           # dict(y, z0, smile, tilt, region (Prim), gap, k)
        self.lash = 0.07           # lash line radius / eye radius (0 = none)
        self.belly_poly = None      # spine polyline (tail tip -> head) for the belly plates, with radii
        self.plates = dict(depth=0.0, spacing=0.6, a_in=50, a_out=68)
        self.bones = []             # (name, head, tail, parent, R, side)
        self.extra = []             # finished Parts
        self.cols = {}
        self.rig = {}
        self.accent_fn = None       # V, N -> accent mask (0..1) on the body
        self.blush_pts = []         # (point, radius)
        self.eye_specs = []
        self.jaw_extra = SDF()      # tongue etc. (added to the jaw)

    # ------------------------------------------------------------------ skeleton
    def bone(self, name, head, tail, parent, R, side=0):
        self.bones.append((name, np.asarray(head, float), np.asarray(tail, float), parent, R, side))

    def bone_of(self, name):
        return next(b for b in self.bones if b[0] == name)

    def weights(self, V, allowed, power=6.0, top=4):
        bs = [b for b in self.bones if b[0] in allowed]
        W = np.zeros((len(V), len(bs)))
        for j, (nm, h, t, par, R, side) in enumerate(bs):
            d, _ = seg_dist(V, h, t)
            w = (R / np.maximum(d, 1e-6)) ** power
            if side: w *= sstep(-0.25 * R, 0.25 * R, side * V[:, 0])
            W[:, j] = w
        if top < len(bs):
            thr = -np.sort(-W, 1)[:, top - 1:top]
            W[W < thr] = 0
        W /= np.maximum(W.sum(1, keepdims=True), 1e-12)
        return {b[0]: W[:, j] for j, b in enumerate(bs)}

    def rigid(self, part, bone):
        part.W = {bone: np.ones(len(part.V))}
        return part

    # ------------------------------------------------------------------ the body field
    def plate_field(self, P):
        """belly weight (0..1) and plate profile at points: (belly, plate, core_s)"""
        poly = np.asarray([p for p, r in self.belly_poly]); rad = np.asarray([r for p, r in self.belly_poly])
        S, Q, I, dist = nearest_on_polyline(P, poly)
        seg = np.diff(poly, axis=0); T = seg / _len(seg)[:, None]
        Ti = T[I]
        ventral = np.stack([np.zeros(len(P)), -Ti[:, 2], Ti[:, 1]], 1)
        ventral /= np.maximum(_len(ventral), 1e-9)[:, None]
        dirv = P - Q; dirv /= np.maximum(_len(dirv), 1e-9)[:, None]
        cosang = np.einsum("ij,ij->i", dirv, ventral)
        pi = self.plates
        belly = sstep(math.cos(math.radians(pi["a_out"])), math.cos(math.radians(pi["a_in"])), cosang)
        # plate coordinate: integrate 1 / spacing along the polyline (spacing grows with the local radius)
        cum = np.concatenate([[0], np.cumsum(_len(seg))])
        sp = rad * pi["spacing"]
        q = np.concatenate([[0], np.cumsum(_len(seg) * 2 / (sp[:-1] + sp[1:]))])
        t = (S - cum[I]) / np.maximum(cum[I + 1] - cum[I], 1e-9)
        qq = q[I] + t * (q[I + 1] - q[I])
        g = qq - np.floor(qq)
        prof = sstep(0.0, 0.2, g) * sstep(1.0, 0.8, g)
        # no plates past the ends
        belly *= sstep(cum[0] + 0.3 * sp[0], cum[0] + sp[0], S) * sstep(cum[-1], cum[-1] - sp[-1] * 0.5, S)
        return belly, prof

    def mouth_cutter(self, P):
        m = self.mouth
        y = m["y"] + m["smile"] * P[:, 0] ** 2 + m["tilt"] * (P[:, 2] - m["z0"])
        plane = P[:, 1] - y
        return np.maximum(plane, m["region"].f(P))

    def parts_d(self, P):
        dc = self.core(P)
        if self.plates["depth"] > 0 and self.belly_poly:
            m = dc < self.cell * 6
            if m.any():
                b, pr = self.plate_field(P[m])
                dc[m] -= self.plates["depth"] * b * pr
        dh = self.headg(P) if self.headg.ops else np.full(len(P), 1e3)
        dl = self.legs(P) if self.legs.ops else np.full(len(P), 1e3)
        return dc, dh, dl

    def union_d(self, P):
        dc, dh, dl = self.parts_d(P)
        return smin(smin(dc, dh, self.k_head), dl, self.k_legs)

    def body_d(self, P):
        d = self.union_d(P)
        if self.mouth: d = smax(d, -self.mouth_cutter(P), self.mouth["k"])
        if self.holes.ops: d = smax(d, -self.holes(P), self.k_hole)
        if self.sockets.ops: d = smax(d, -self.sockets(P), getattr(self, "k_socket", self.k_hole))
        return d

    def jaw_d(self, P):
        m = self.mouth
        d = self.union_d(P)
        d = smax(d, self.mouth_cutter(P) + m["gap"], m["k"])
        if self.jaw_extra.ops:
            d = smin(d, smax(self.jaw_extra(P), self.mouth_cutter(P) + m["gap"] * 1.5, 0.0), 0.004 * self.cell / 0.006)
        return d

    def body_bbox(self):
        los, his = [], []
        for g in (self.core, self.headg, self.legs):
            if g.ops:
                lo, hi = g.bbox(); los.append(lo); his.append(hi)
        return np.min(los, 0), np.max(his, 0)

    # ------------------------------------------------------------------ colours
    def colour(self, V, belly, accent, blush, mouth):
        c = self.cols
        col = np.tile(srgb(c["body"]), (len(V), 1))
        for w, key in ((belly, "belly"), (accent, "accent"), (blush, "blush"), (mouth, "mouth")):
            col = col * (1 - w[:, None]) + np.array(srgb(c[key])) * w[:, None]
        return col

    def body_masks(self, V, N):
        dc, dh, dl = self.parts_d(V)
        core_w = sstep(-0.5 * self.k_head, 0.5 * self.k_head, np.minimum(dh, dl) - dc)
        belly = np.zeros(len(V))
        if self.belly_poly:
            b, pr = self.plate_field(V)
            belly = b * core_w
        accent = self.accent_fn(V, N) if self.accent_fn else np.zeros(len(V))
        blush = np.zeros(len(V))
        for p, r in self.blush_pts:
            blush = np.maximum(blush, sstep(r, r * 0.35, _len(V - np.asarray(p))))
        mouth = np.zeros(len(V))
        u = self.union_d(V)
        if self.mouth:
            mouth = sstep(-0.3 * self.cell, -1.5 * self.cell, u) * sstep(2 * self.cell, self.cell, np.abs(self.mouth_cutter(V)))
        if self.holes.ops:
            mouth = np.maximum(mouth, sstep(-0.2 * self.cell, -1.2 * self.cell, u) * sstep(1.5 * self.cell, 0.5 * self.cell, np.abs(self.holes(V))))
        return belly, accent, blush, mouth

    # ------------------------------------------------------------------ eyes
    def eye(self, c, fwd, rad, iris, pupil, sc=(1, 1.1, 1), shine=((32, 24, 0.34), (-28, -18, 0.15)), lid_open=28, side=1,
            iris_col="#2a1a4a", iris_col2="#6a4aa0"):
        """an eye: ball (with iris and pupil caps) on bone eyeL/R, highlights on the head, a lid on lidL/R.
        iris, pupil: half-angles of the caps (deg). shine: (up deg, outward deg, size) per highlight. lid_open: the
        open lid's edge, in degrees down from the eye's top (the iris top is at 90 - iris)."""
        c = np.asarray(c, float); R = frame(fwd); sc = np.asarray(sc, float)
        L = "L" if side > 0 else "R"
        self.eye_specs.append(dict(side=L, c=c.tolist(), f=R[:, 2].tolist(), u=R[:, 1].tolist(), s=R[:, 0].tolist(), r=rad,
                                   lidOpen=lid_open, iris=iris))
        ball = Part("eyeWhite", mat("eyeWhite", srgb("#f6f4fa"), rough=0.25, coat=1.0))
        V, F, N = cap(c, R, sc, rad, [0, 0, 1], math.pi, rings=18, segs=32); ball.add(V, fix_winding(V, F, N), N)
        ir = Part("iris", mat("iris", srgb(iris_col), rough=0.2, vcol=True, coat=1.0))
        V, F, N = cap(c, R, sc, rad * 1.006, [0, 0, 1], math.radians(iris), rings=12, segs=32)
        # iris colour: darker at the top, lighter low down (a lit crescent), as vertex colour
        loc = (V - c) @ R
        k = sstep(rad * 0.3, -rad * 0.9, loc[:, 1])
        ir.col = np.array(srgb(iris_col))[None] * (1 - k[:, None]) + np.array(srgb(iris_col2))[None] * k[:, None]
        ir.m0 = np.stack([k, np.zeros(len(V))], 1)
        ir.add(V, fix_winding(V, F, N), N)
        pu = Part("pupil", mat("pupil", srgb("#0c0810"), rough=0.15, coat=1.0))
        V, F, N = cap(c, R, sc, rad * 1.011, [0, 0, 1], math.radians(pupil), rings=8, segs=28); pu.add(V, fix_winding(V, F, N), N)
        for p in (ball, ir, pu): self.rigid(p, "eye" + L); self.extra.append(p)
        sh = Part("shine", mat("shine", (1, 1, 1), rough=0.3, emit=(1, 1, 1), emit_k=0.6))
        for up, out, size in shine:
            a = math.radians(90 - up); o = math.radians(out)
            d = np.array([math.sin(o) * math.sin(a), math.cos(a), math.cos(o) * math.sin(a)])
            V, F, N = cap(c, R, sc, rad * 1.02, d, math.asin(min(0.95, size)), rings=4, segs=20)
            sh.add(V, fix_winding(V, F, N), N)
        self.rigid(sh, "eyeBase" + L if any(b[0] == "eyeBase" + L for b in self.bones) else "head"); self.extra.append(sh)
        # the lids: two thin hemispherical shells (upper on lidL/R, lower on lidLowL/R) hinged on the eye's side axis.
        # Open, the upper lid's front edge crosses the eye lid_open deg down from the top and the lower one sits low
        # in the socket (low_open); closed, both edges meet low_meet deg from the top (a sleepy "u" line).
        # A dark lash line runs along the upper lid's edge.
        low_open, meet = 162.0, 112.0
        def shell(edge_deg, up_side):
            # a hemisphere whose rim is the great circle through the side points and the front point at edge_deg
            tilt = math.radians(edge_deg - 90) if up_side else math.radians(edge_deg + 90)
            ax = np.array([0, math.cos(tilt), math.sin(tilt)])
            Vo, Fo, No = cap(c, R, sc, rad * 1.07, ax, math.pi / 2, rings=9, segs=32)
            Vi, Fi, Ni = cap(c, R, sc, rad * 1.035, ax, math.pi / 2, rings=9, segs=32)
            n = len(Vo)
            V = np.vstack([Vo, Vi]); NN = np.vstack([No, -Ni])
            F = [f for f in Fo] + [[i + n for i in f[::-1]] for f in Fi]
            o = 1 + 8 * 32
            for j in range(32):
                a_, b_ = o + j, o + (j + 1) % 32
                F.append([a_, b_, b_ + n, a_ + n])
            return V, fix_winding(V, F, NN), NN
        for nm, edge, up_side, bone in (("lid", lid_open, True, "lid" + L), ("lid", low_open, False, "lidLow" + L)):
            V, F, NN = shell(edge, up_side)
            lid = Part(nm, mat("body", vcol=True)); lid.add(V, F, NN)
            lid.col = np.tile(srgb(self.cols["body"]), (len(V), 1))
            self.rigid(lid, bone); self.extra.append(lid)
        # the lash line along the upper lid's rim, tapering into both corners
        e0 = math.radians(lid_open)
        front = np.array([0, math.cos(e0), math.sin(e0)]); sidev = np.array([side * 1.0, 0, 0])
        phis = np.linspace(-1.0, 1.0, 25) * (math.pi / 2 + 0.25)
        P = np.array([c + R @ ((math.cos(ph) * front + math.sin(ph) * sidev) * sc * rad * 1.072) for ph in phis])
        t = np.abs(phis) / phis.max()
        rr = rad * self.lash * (1 - 0.75 * t ** 2)
        V, F = loft(P, rr, ring=8)
        la = Part("lash", mat("lash", srgb("#2a1846"), rough=0.55)); la.add(V, F, mesh_normals(V, F))
        self.rigid(la, "lid" + L); self.extra.append(la)
        self.eye_specs[-1]["lidClose"] = meet - lid_open
        self.eye_specs[-1]["lowClose"] = low_open - meet

    # ------------------------------------------------------------------ horns, ridge, claws
    def horn(self, pts, r0, name="horns", material="horn", bone="head", n=18, ring=14, flat=1.0, power=1.0):
        P = curve(pts, n)
        t = np.linspace(0, 1, n)
        radii = r0 * (1 - t) ** power * 0.97 + r0 * 0.03
        radii[-1] = r0 * 0.02
        V, F = loft(P, radii, ring=ring, sx=np.full(n, flat))
        part = Part(name, mat(material, srgb(self.cols.get(material, "#ffffff")), rough=0.45, coat=0.4))
        N = mesh_normals(V, F)
        part.add(V, F, N)
        self.rigid(part, bone)
        return part

    def surface_point(self, p, along=None):
        """project a point onto the body surface (Newton steps on the body field)"""
        V = np.asarray([p], float)
        for _ in range(12):
            d = self.body_d(V); g = grad(self.body_d, V, self.cell * 0.5)
            V = V - (d / np.maximum(np.einsum("ij,ij->i", g, g), 1e-9))[:, None] * g
        g = grad(self.body_d, V, self.cell * 0.5)[0]
        return V[0], nrm(g)

    def merge(self, parts, name, material):
        out = Part(name, material)
        W = {}
        for p in parts:
            out.add(p.V, p.F, p.N if p.N is not None else mesh_normals(p.V, p.F))
            for b in (p.W or {}):
                W.setdefault(b, None)
        for b in W: W[b] = np.concatenate([(p.W or {}).get(b, np.zeros(len(p.V))) for p in parts])
        out.W = W or None
        if any(p.col is not None for p in parts):
            out.col = np.vstack([p.col if p.col is not None else np.ones((len(p.V), 3)) for p in parts])
        if any(p.m0 is not None for p in parts):
            out.m0 = np.vstack([p.m0 if p.m0 is not None else np.zeros((len(p.V), 2)) for p in parts])
        if any(p.m1 is not None for p in parts):
            out.m1 = np.vstack([p.m1 if p.m1 is not None else np.zeros((len(p.V), 2)) for p in parts])
        return out

    def weights_nearest(self, part):
        """skin a part lying on the body with the weights of the nearest body vertex, per vertex (it bends with it)"""
        V = np.asarray(part.V, float); idx = np.zeros(len(V), int)
        for s0 in range(0, len(V), 256):
            d = ((V[s0:s0 + 256, None, :] - self.body_V[None, :, :]) ** 2).sum(-1)
            idx[s0:s0 + 256] = d.argmin(1)
        part.W = {b: w[idx] for b, w in self.body_W.items() if w[idx].max() > 1e-4}
        return part

    def weights_like_body(self, part, body_V, body_W):
        """skin a small rigid-ish part with the weights of the body surface right under its base (nearest body vertex
        to each part's centroid region)"""
        c = part.V.mean(0)
        i = int(np.argmin(_len(body_V - c)))
        part.W = {b: np.full(len(part.V), w[i]) for b, w in body_W.items() if w[i] > 1e-4}
        return part

    def ridge(self, poly, sizes, lean=0.6, flat=0.55, sink=0.35, material="spike", name="spikes", shape="spike", seed=1):
        """spikes along a back polyline: sizes[i] = (base radius, height) at the poly points"""
        out = []
        for p, (rb, h) in zip(poly, sizes):
            if rb <= 0: continue
            base, n = self.surface_point(p)
            back = np.array([0, 0, -1.0])
            axis = nrm(n * (1 - lean) + back * lean * 0.8 + np.array([0, 1, 0]) * 0.2)
            nn = 9
            t = np.linspace(0, 1, nn)
            if shape == "nub":
                pts = [base - axis * rb * sink + axis * h * tt for tt in t]
                radii = rb * np.sqrt(np.maximum(1 - t ** 2.2, 0.0)) + 1e-4
            else:
                tipbend = nrm(axis + back * 0.6)
                pts = curve([base - axis * rb * sink, base + axis * h * 0.5, base + axis * h * 0.75 + tipbend * h * 0.25], nn)
                radii = rb * (1 - t) ** 1.15 + rb * 0.06 * (t < 0.999)
                radii[-1] = rb * 0.08
            V, F = loft(np.array(pts), radii, ring=12, sx=np.full(nn, flat), up=(0, 0, -1))
            sp = Part(name, mat(material, srgb(self.cols.get(material, "#ffffff")), rough=0.5, coat=0.3))
            sp.add(V, F, mesh_normals(V, F))
            out.append(sp)
        return out

    def claws(self, tips, r, length, name="claws"):
        out = []
        for p, d, bone in tips:
            d = nrm(d)
            P = curve([np.asarray(p) - d * length * 0.3, np.asarray(p) + d * length * 0.4, np.asarray(p) + d * length * 0.7 + np.array([0, -1, 0]) * length * 0.3], 7)
            t = np.linspace(0, 1, 7); radii = r * (1 - t) ** 0.9 + r * 0.05; radii[-1] = r * 0.08
            V, F = loft(P, radii, ring=10)
            cp = Part(name, mat("horn", srgb(self.cols.get("horn", "#ffffff")), rough=0.45, coat=0.4))
            cp.add(V, F, mesh_normals(V, F)); self.rigid(cp, bone); out.append(cp)
        return out

    # ------------------------------------------------------------------ wings
    def wing(self, side, root, root_b, elbow, wrist, tips, bone_r, scallop=0.22, billow=0.04, res=10, thumb=None):
        """a membrane wing: arm root > elbow > wrist, fingers wrist > tips[i]; the membrane runs between the fingers
        and from the last finger back to the body (root_b). Coordinates are for the LEFT wing; side -1 mirrors."""
        S = np.array([side, 1, 1.0])
        root, root_b, elbow, wrist = [np.asarray(p, float) * S for p in (root, root_b, elbow, wrist)]
        tips = [np.asarray(t, float) * S for t in tips]
        L = "L" if side > 0 else "R"
        self.bone("wing%s1" % L, root, elbow, "chest", bone_r * 3, 0)
        self.bone("wing%s2" % L, elbow, wrist, "wing%s1" % L, bone_r * 3, 0)
        for i, t in enumerate(tips):
            self.bone("finger%s%d" % (L, i + 1), wrist, t, "wing%s2" % L, bone_r * 3, 0)
        arm = curve([root, elbow, wrist], 12)
        fingers = [curve([wrist, wrist + (t - wrist) * 0.5 + np.array([0, 1, 0]) * np.linalg.norm(t - wrist) * 0.04, t], 10) for t in tips]
        # wing plane normal (for the billow)
        wn = nrm(np.cross(tips[0] - wrist, tips[-1] - wrist)); wn = wn if wn[1] > 0 else -wn
        mem = Part("wing", mat("wing", srgb(self.cols["wing"]), rough=0.55))
        def scal(a, b, inset):
            mid = (a + b) / 2
            def f(v):
                return a * (1 - v) + b * v + (wrist - mid) * inset * math.sin(math.pi * v)
            return f
        panels = []
        for i in range(len(tips) - 1):
            C0 = polyfun(fingers[i]); C1 = polyfun(fingers[i + 1])
            D0 = lambda v: wrist; D1 = scal(tips[i], tips[i + 1], scallop)
            panels.append(coons(C0, C1, D0, D1, res, res))
        # inner panel: bottom = arm (wrist > root), top = scallop (last tip > root_b), left = last finger, right = root > root_b
        armrev = polyfun(arm[::-1]); lastf = polyfun(fingers[-1])
        sc_in = scal(tips[-1], root_b, scallop * 0.8)
        panels.append(coons(armrev, sc_in, lastf, lambda v: root * (1 - v) + root_b * v, res + 4, res))
        for P in panels:
            nv, nu = P.shape[:2]
            uu, vv = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
            P = P + wn[None, None] * billow * (np.sin(np.pi * uu) * np.sin(np.pi * vv))[..., None]
            o = len(mem.V)
            Vp = P.reshape(-1, 3)
            F = [[o + j * nu + i, o + j * nu + i + 1, o + (j + 1) * nu + i + 1, o + (j + 1) * nu + i] for j in range(nv - 1) for i in range(nu - 1)]
            F = [[x - o for x in f] for f in F]
            mem.add(Vp, F)
        # drop degenerate faces (the panels meet at the wrist), give smooth normals facing up
        mem.F = [f for f in mem.F if len(set(f)) == 4 or len(set(f)) == 3]
        mem.F = [[i for k, i in enumerate(f) if i not in f[:k]] for f in mem.F]
        # every panel wound the same way (its face normals toward the wing's upper side), then smooth normals
        Vm = np.asarray(mem.V, float)
        def fnorm(f):
            n = np.zeros(3)
            for i in range(len(f)):
                n += np.cross(Vm[f[i - 1]], Vm[f[i]])
            return n
        mem.F = [f if fnorm(f) @ wn >= 0 else f[::-1] for f in mem.F]
        mem.N = mesh_normals(mem.V, mem.F)
        flip = mem.N @ wn < 0
        mem.N[flip] *= -1
        segs = [("wing%s1" % L, root, elbow), ("wing%s2" % L, elbow, wrist)] + [("finger%s%d" % (L, i + 1), wrist, t) for i, t in enumerate(tips)]
        # finger and arm bones: tubes in the body colour
        bones = []
        r_arm = [bone_r * 1.25] * 6 + list(np.linspace(bone_r * 1.25, bone_r, 6))
        V, F = loft(arm, r_arm, ring=10); bp = Part("wingbone", mat("body", vcol=True)); bp.add(V, F, mesh_normals(V, F)); bones.append(bp)
        for fpts in fingers:
            rr = np.linspace(bone_r, bone_r * 0.35, len(fpts))
            V, F = loft(fpts, rr, ring=8); bp = Part("wingbone", mat("body", vcol=True)); bp.add(V, F, mesh_normals(V, F)); bones.append(bp)
        # a knuckle ball at the wrist and the elbow
        for p, r in ((wrist, bone_r * 1.6), (elbow, bone_r * 1.4)):
            V, F, N = cap(p, np.eye(3), np.ones(3), r, [0, 1, 0], math.pi, rings=8, segs=12)
            bp = Part("wingbone", mat("body", vcol=True)); bp.add(V, fix_winding(V, F, N), N); bones.append(bp)
        allb = self.merge(bones, "wingbone", mat("body", vcol=True))
        allb.col = np.tile(srgb(self.cols["body"]), (len(allb.V), 1))

        def wts(V):
            W = {}
            for nm, a, b in segs:
                d, _ = seg_dist(V, a, b)
                W[nm] = (bone_r * 3 / np.maximum(d, 1e-6)) ** 4
            d, _ = seg_dist(V, root, root_b)
            W["chest"] = (bone_r * 3 / np.maximum(d, 1e-6)) ** 4 * 0.6
            keys = list(W); M = np.stack([W[k] for k in keys], 1)
            thr = -np.sort(-M, 1)[:, 3:4]; M[M < thr] = 0
            M /= M.sum(1, keepdims=True)
            return {k: M[:, j] for j, k in enumerate(keys)}
        mem.W = wts(mem.V); allb.W = wts(allb.V)
        # the claw on the thumb
        parts = [mem, allb]
        if thumb:
            d = nrm(np.asarray(thumb[0]) * S); ln = thumb[1]
            P = curve([wrist, wrist + d * ln * 0.6, wrist + d * ln + np.array([0, -1, 0]) * ln * 0.25], 7)
            t = np.linspace(0, 1, 7); rr = bone_r * 1.1 * (1 - t) + bone_r * 0.1; rr[-1] = bone_r * 0.1
            V, F = loft(P, rr, ring=8)
            cp = Part("wingclaw", mat("horn", srgb(self.cols.get("horn", "#ffffff")), rough=0.45))
            cp.add(V, F, mesh_normals(V, F)); self.rigid(cp, "wing%s2" % L); parts.append(cp)
        self.rig.setdefault("wings", {})[L] = dict(root=root.tolist(), elbow=elbow.tolist(), wrist=wrist.tolist(), tips=[t.tolist() for t in tips])
        self.extra += parts

    def folded_wing(self, side, root, knuckle, tips, front, bone_r, off=None, scallop=0.16, res=9, claw=None):
        """the wing as it looks folded: a closed fan lying on the flank, its own part on bone foldL/R (the effect grows
        it in as the membrane wing folds and shrinks away). root: the shoulder; knuckle: the wrist at the top back;
        tips: finger tips running down the flank, back to front; front: where the membrane's free edge meets the body
        ahead of the last finger. Everything is projected onto the body surface; the membrane sits off above it.
        Call after build() (needs the body field) and before finish(). Coordinates are for the LEFT side."""
        S = np.array([side, 1, 1.0]); L = "L" if side > 0 else "R"
        off = bone_r * 0.9 if off is None else off
        def onbody(P, h):
            P = np.asarray(P, float).reshape(-1, 3).copy()
            for _ in range(10):
                d = self.body_d(P) - h; g = grad(self.body_d, P, self.cell * 0.5)
                P = P - (d / np.maximum(np.einsum("ij,ij->i", g, g), 1e-9))[:, None] * g
            return P
        root, knuckle, front = [np.asarray(p, float) * S for p in (root, knuckle, front)]
        tips = [np.asarray(t, float) * S for t in tips]
        K = onbody([knuckle], off + bone_r * 0.7)[0]
        hb = off + bone_r * 0.55                              # bone tubes ride on the membrane
        def edge(a, b, n=12, h=hb, lift=0.0):
            t = np.linspace(0, 1, n)[:, None]
            P = a[None] * (1 - t) + b[None] * t
            return onbody(P, h + lift * np.sin(np.pi * t[:, 0]))
        tipsP = [onbody([t], off)[0] for t in tips]
        rootP = onbody([root], hb)[0]; frontP = onbody([front], off * 0.6)[0]
        arm = edge(rootP, K, 14)
        fingers = [edge(K, t, 12) for t in tipsP]
        # membrane: fan panels between consecutive edges out of the knuckle (finger i, finger i+1, ..., then the arm),
        # each with a scalloped free edge; projected onto the body + off so it hugs the flank
        mem = Part("wingFold", mat("wing", srgb(self.cols["wing"]), rough=0.55))
        edges = [polyfun(f) for f in fingers] + [polyfun(arm[::-1])]
        ends = tipsP + [rootP]
        for i in range(len(edges) - 1):
            a_end, b_end = ends[i], ends[i + 1]
            if i == len(edges) - 2:          # the last panel: finger -> front point -> shoulder along the body
                def D1(v, a_end=a_end, b_end=b_end):
                    if v < 0.6:
                        w = v / 0.6; mid = (a_end + frontP) / 2
                        return a_end * (1 - w) + frontP * w + (K - mid) * scallop * math.sin(math.pi * w)
                    w = (v - 0.6) / 0.4
                    return frontP * (1 - w) + b_end * w
            else:
                def D1(v, a_end=a_end, b_end=b_end):
                    mid = (a_end + b_end) / 2
                    return a_end * (1 - v) + b_end * v + (K - mid) * scallop * math.sin(math.pi * v)
            P = coons(edges[i], edges[i + 1], lambda v: K, D1, res, res)
            nv, nu = P.shape[:2]
            Vp = onbody(P.reshape(-1, 3), off)
            F = [[j * nu + k, j * nu + k + 1, (j + 1) * nu + k + 1, (j + 1) * nu + k] for j in range(nv - 1) for k in range(nu - 1)]
            mem.add(Vp, F, None)
        mem.F = [[i for k, i in enumerate(f) if i not in f[:k]] for f in mem.F]
        mem.F = [f for f in mem.F if len(f) >= 3]
        Vm = np.asarray(mem.V, float)
        Nm = grad(self.body_d, Vm, self.cell * 0.5); Nm /= np.maximum(_len(Nm), 1e-9)[:, None]
        mem.F = fix_winding(Vm, mem.F, Nm); mem.N = Nm
        # bone tubes in the body colour, a knuckle ball and a little thumb claw
        tubes = []
        V, F = loft(arm, np.linspace(bone_r * 1.25, bone_r * 1.05, len(arm)), ring=10)
        tubes.append((V, F))
        for f in fingers:
            V, F = loft(f, np.linspace(bone_r * 0.95, bone_r * 0.35, len(f)), ring=8); tubes.append((V, F))
        bp = Part("wingFoldBone", mat("body", vcol=True))
        for V, F in tubes: bp.add(V, F, mesh_normals(V, F))
        Vc, Fc, Nc = cap(K, np.eye(3), np.ones(3), bone_r * 1.7, [0, 1, 0], math.pi, rings=8, segs=12)
        bp.add(Vc, fix_winding(Vc, Fc, Nc), Nc)
        bp.col = np.tile(srgb(self.cols["body"]), (len(bp.V), 1))
        parts = [mem, bp]
        if claw:
            d = nrm(np.asarray(claw[0], float) * S); ln = claw[1]
            P = curve([K, K + d * ln * 0.6, K + d * ln + np.array([0, -1, 0]) * ln * 0.2], 7)
            t = np.linspace(0, 1, 7); rr = bone_r * 1.1 * (1 - t) + bone_r * 0.1; rr[-1] = bone_r * 0.1
            V, F = loft(P, rr, ring=8)
            cp = Part("wingFoldClaw", mat("horn", srgb(self.cols.get("horn", "#ffffff")), rough=0.45)); cp.add(V, F, mesh_normals(V, F))
            parts.append(cp)
        for p_ in parts: self.weights_nearest(p_)
        self.rig.setdefault("folded", {})[L] = dict(knuckle=K.tolist(), tips=[t.tolist() for t in tipsP])
        self.extra += parts

    # ------------------------------------------------------------------ build and export
    def build(self, body_allowed=None, jaw=True):
        print(self.name, "meshing body ...")
        mg = max(self.k_head, self.k_legs, self.k_hole, getattr(self, "k_socket", 0), self.mouth["k"] if self.mouth else 0)
        for g in (self.core, self.headg, self.legs, self.holes, self.sockets, self.jaw_extra):
            g.margin = mg
        lo, hi = self.body_bbox()
        V, Q, N = surface_nets(self.body_d, self.cell, lo, hi)
        print("  body verts", len(V))
        body = Part("body", mat("body", vcol=True, rough=0.5))
        body.add(V, Q.tolist(), N)
        belly, accent, blush, mouth = self.body_masks(V, N)
        body.m0 = np.stack([belly, accent], 1); body.m1 = np.stack([blush, mouth], 1)
        body.col = self.colour(V, belly, accent, blush, mouth)
        allowed = body_allowed or [b[0] for b in self.bones if not (b[0].startswith("wing") or b[0].startswith("finger") or b[0] in ("jaw", "eyeL", "eyeR", "lidL", "lidR", "lidLowL", "lidLowR", "eyeBaseL", "eyeBaseR", "root") or b[0].startswith("fold"))]
        body.W = self.weights(V, allowed)
        parts = [body]
        if jaw and self.mouth:
            m = self.mouth
            lo2, hi2 = m["region"].lo, m["region"].hi
            JV, JQ, JN = surface_nets(self.jaw_d, self.cell * 0.85, lo2, hi2)
            print("  jaw verts", len(JV))
            jp = Part("lowerJaw", mat("body", vcol=True))
            jp.add(JV, JQ.tolist(), JN)
            top = sstep(-0.3 * self.cell, -1.2 * self.cell, self.union_d(JV))
            jb = sstep(-0.2, -0.7, JN[:, 1])
            tongue = np.zeros(len(JV))
            if self.jaw_extra.ops:
                tongue = sstep(self.cell * 0.6, -self.cell * 0.2, self.jaw_extra(JV))
            jm = np.clip(top, 0, 1)
            jp.m0 = np.stack([jb * (1 - jm), np.zeros(len(JV))], 1); jp.m1 = np.stack([tongue, jm * (1 - tongue)], 1)
            jp.col = self.colour(JV, jb * (1 - jm), np.zeros(len(JV)), tongue, jm * (1 - tongue))
            self.rigid(jp, "jaw")
            parts.append(jp)
        self.body_V, self.body_W = V, body.W
        return parts

    def finish(self, parts):
        # group extra parts by name into one mesh each (one draw per material)
        groups = {}
        for p in parts + self.extra:
            groups.setdefault(p.name, []).append(p)
        # plain-prop colours for the materials (the dragon effect re-colours everything from the masks)
        from dragon_lib import MATS
        for key, m in MATS.items():
            c = {"body": "body", "wing": "wing", "horn": "horn", "spike": "spike"}.get(key)
            if c and c in self.cols:
                m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*srgb(self.cols[c]), 1)
        bones = [(nm, h, t, par) for nm, h, t, par, R, side in self.bones]
        arm = make_armature(self.name + "Rig", bones)
        rig = dict(self.rig)
        rig["eyes"] = self.eye_specs
        rig["bones"] = {nm: [h.tolist(), t.tolist()] for nm, h, t, par, R, side in self.bones}
        arm["dragon"] = json.dumps(rig)
        objs = [arm]
        for nm, ps in groups.items():
            p = ps[0] if len(ps) == 1 else self.merge(ps, nm, ps[0].mat)
            if p.W is None: raise RuntimeError("no weights for part " + nm)
            objs.append(make_object(p, arm))
        print("  triangles", sum(sum(len(pp.vertices) - 2 for pp in o.data.polygons) for o in objs[1:]))
        export_glb(self.name, objs)


def _sdf_part(self, name, prim, cell, bone=None, masks=(0, 1, 0, 0), material=None):
    """a separate smooth part (tail tip, saddle, rock) meshed from its own field, coloured from fixed mask values"""
    from dragon_lib import SDF as _S
    sd = _S().add(prim)
    V, Q, N = surface_nets(sd, cell, prim.lo, prim.hi)
    p = Part(name, material or mat("body", vcol=True))
    p.add(V, Q.tolist(), N)
    b, a, bl, mo = [np.full(len(V), float(x)) for x in masks]
    p.m0 = np.stack([b, a], 1); p.m1 = np.stack([bl, mo], 1); p.col = self.colour(V, b, a, bl, mo)
    if bone: self.rigid(p, bone)
    return p


Dragon.sdf_part = _sdf_part
