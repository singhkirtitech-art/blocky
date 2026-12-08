// Effects for The Candles Pick Your Magic: the cold black wind and the ring of black fire.
// Stateless like the rest of the library: everything is a closed-form function of the frame and a seed.
import * as THREE from "three";
import { hash01, rng } from "../core/rng";
import { additive, disc, hdr, makeFlame, vfx } from "./index";

// ---------------------------------------------------------------- darkwind
// A cold black wind: dark smoky puffs and thin streaks pouring along `dir` through a box. The front arrives at `start`
// (entering from the upwind side at `speed` studs per frame); `end` fades it out (the wind running back to the hills).
// Drawn with normal blending, so it darkens what it passes over instead of glowing.
vfx.add("darkwind", (p, seed) => {
  const box: [number, number, number] = p.box ?? [40, 10, 30], centre = new THREE.Vector3(...((p.centre ?? [0, 4, 0]) as [number, number, number]));
  const dir = new THREE.Vector3(...((p.dir ?? [1, 0, 0]) as [number, number, number])).normalize();
  const n = p.count ?? 170, streaks = p.streaks ?? 70, speed = p.speed ?? 0.9, start = p.start ?? -1000, end = p.end ?? Infinity;
  const color = new THREE.Color(p.color ?? "#05030a"), opacity = p.opacity ?? 0.8, size = p.size ?? 6.5;
  const side = new THREE.Vector3(-dir.z, 0, dir.x), up = new THREE.Vector3(0, 1, 0);
  // "hole": the dark keeps away from a flame. radius r around holeAt [x, z] (default the centre; with "follow" the box
  // travels with the actor, so the hole stays on them), opening between frames hole0 and hole0 + 10
  const hr: number = p.hole ?? 0, hs: number = p.holeStart ?? 0, hAt: [number, number] = p.holeAt ?? [centre.x, centre.z], h0: number = p.hole0 ?? -1000;
  const L = Math.abs(dir.x) * box[0] + Math.abs(dir.z) * box[2], W = Math.abs(side.x) * box[0] + Math.abs(side.z) * box[2];
  const g = new THREE.Group(), r = rng(seed);
  const puffs = Array.from({ length: n }, () => {
    const m = new THREE.SpriteMaterial({ map: disc(), color, transparent: true, depthWrite: false, opacity: 0, fog: true });
    const s = new THREE.Sprite(m); g.add(s);
    // a faint violet rim behind each puff: black smoke on a night sky has no contrast, the rim gives it a readable edge
    const rm = additive(disc(), hdr(p.rim ?? "#5a46a0", 1)); rm.opacity = 0; rm.fog = true;
    const rs = new THREE.Sprite(rm); rs.renderOrder = -1; g.add(rs);
    return { s, m, rs, rm, a: r(), b: r() - 0.5, c: r() ** 1.6, sp: 0.7 + r() * 0.6, sz: 0.6 + r() * 0.8, ph: r() * 6.28 }; // c ** 1.6: thickest near the ground
  });
  // the streaks are pale (moonlit air moving fast): they show the wind's speed and direction where the smoke cannot
  const streakMat = new THREE.MeshBasicMaterial({ color: p.streakColor ?? "#9aa4c8", transparent: true, depthWrite: false, opacity: 0, side: THREE.DoubleSide, fog: true });
  const lines = Array.from({ length: streaks }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), streakMat.clone()); g.add(m);
    return { m, a: r(), b: r() - 0.5, c: r(), sp: 1.2 + r() * 0.8, len: 3 + r() * 6 };
  });
  const P = new THREE.Vector3();
  return {
    object: g,
    update: (f, cam) => {
      const t = f, front = (t - start) * speed * 1.4, fade = Math.min(1, Math.max(0, 1 - (t - end) / 20));
      const place = (a: number, b: number, c: number, sp: number, wob: number) => {
        const u = ((a + (t * speed * sp) / L) % 1 + 1) % 1; // position along the wind, wrapping
        const along = (u - 0.5) * L;
        P.copy(centre).addScaledVector(dir, along).addScaledVector(side, b * W).addScaledVector(up, (c - 0.5) * box[1] + Math.sin(t * 0.08 + wob) * 0.8);
        if (hr > 0) { // push anything inside the hole out to its edge: the dark leans away from the flame
          const R = hs + (hr - hs) * Math.min(1, Math.max(0, (t - h0) / 10)), dx = P.x - hAt[0], dz = P.z - hAt[1], d = Math.hypot(dx, dz);
          if (d < R) { const k = R / Math.max(d, 0.001); P.x = hAt[0] + dx * k; P.z = hAt[1] + dz * k; }
        }
        const arrived = Math.min(1, Math.max(0, (front - (along + L / 2)) / 6)); // has the front reached this spot yet
        const edge = Math.min(1, u * 6, (1 - u) * 6);
        return arrived * edge * fade;
      };
      for (const q of puffs) {
        const k = place(q.a, q.b, q.c, q.sp, q.ph);
        q.s.position.copy(P);
        q.s.scale.setScalar(size * q.sz * (0.85 + 0.15 * Math.sin(t * 0.1 + q.ph)));
        q.m.opacity = opacity * k * (0.6 + 0.4 * hash01(Math.floor(t / 3) + q.ph * 100, seed));
        q.m.rotation = q.ph + t * 0.02;
        q.rs.position.copy(P);
        q.rs.scale.setScalar(q.s.scale.x * 1.25);
        q.rm.opacity = 0.11 * k * (p.rimGain ?? 1);
      }
      for (const q of lines) {
        const k = place(q.a, q.b, q.c, q.sp, q.a * 9);
        q.m.position.copy(P);
        // face the camera, then turn in the picture plane so the streak lies along the wind
        const dc = dir.clone().applyQuaternion(cam.quaternion.clone().invert());
        q.m.quaternion.copy(cam.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan2(dc.y, dc.x)));
        q.m.scale.set(q.len, 0.07, 1);
        (q.m.material as THREE.MeshBasicMaterial).opacity = 0.3 * k;
      }
    },
  };
});

// ---------------------------------------------------------------- firering
// A ring of black fire that rolls outward from `centre` (radius r0 at frame f0 to r1 at f1), a dark shock band in
// front of it, and black flames that linger and die behind it.
vfx.add("firering", (p, seed) => {
  const centre = new THREE.Vector3(...((p.centre ?? [0, 0, 0]) as [number, number, number]));
  const r0 = p.r0 ?? 1, r1 = p.r1 ?? 120, f0 = p.f0 ?? 0, f1 = p.f1 ?? 40, count = p.count ?? 40, fsize = p.size ?? 4;
  const g = new THREE.Group();
  const flames = Array.from({ length: count }, (_, i) => {
    const fl = makeFlame({ kind: "black", size: fsize * (0.8 + 0.4 * hash01(i, seed)), light: 0 }, seed + i * 7);
    g.add(fl.object);
    return { fl, a: (i / count) * Math.PI * 2 + hash01(i * 3, seed) * 0.15 };
  });
  const bandMat = new THREE.MeshBasicMaterial({ color: "#100818", transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: true });
  const band = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 96, 1), bandMat);
  band.rotation.x = -Math.PI / 2;
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#6a3cff").multiplyScalar(0.5), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const glow = new THREE.Mesh(new THREE.RingGeometry(0.96, 1.02, 96, 1), glowMat);
  glow.rotation.x = -Math.PI / 2;
  g.add(band, glow);
  g.position.copy(centre);
  return {
    object: g,
    update: (f, cam) => {
      const u = Math.min(1, Math.max(0, (f - f0) / Math.max(1, f1 - f0))), live = f >= f0 && f <= f1 + 20;
      const ease = 1 - Math.pow(1 - u, 2), R = r0 + (r1 - r0) * ease, k = f > f1 ? Math.max(0, 1 - (f - f1) / 20) : 1;
      band.visible = glow.visible = live;
      band.scale.setScalar(R); glow.scale.setScalar(R);
      bandMat.opacity = 0.55 * k; glowMat.opacity = 0.9 * k;
      for (const { fl, a } of flames) {
        fl.object.visible = live;
        fl.object.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
        fl.object.scale.setScalar(Math.max(0.001, k * (0.7 + 0.6 * ease)));
        fl.update(f, cam);
      }
    },
  };
});

// ---------------------------------------------------------------- moon
// A crisp pale disc with two faint maria and a soft blue halo; ignores fog so it reads through the night haze.
vfx.add("moon", (p) => {
  const g = new THREE.Group(), size: number = p.size ?? 16;
  const face = new THREE.Group();
  const disk = new THREE.Mesh(new THREE.CircleGeometry(size / 2, 48), new THREE.MeshBasicMaterial({ color: hdr(p.color ?? "#f2f0e6", 1.25), fog: false, toneMapped: false }));
  face.add(disk);
  for (const [x, y, r] of [[-0.12, 0.1, 0.16], [0.14, -0.08, 0.12], [0.05, 0.22, 0.07]] as const) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(size * r, 24), new THREE.MeshBasicMaterial({ color: hdr("#d4d2cc", 1.1), fog: false, toneMapped: false }));
    m.position.set(x * size, y * size, 0.01); face.add(m);
  }
  const halo = new THREE.Sprite(additive(disc(), hdr("#8ea2ff", 0.3)));
  halo.scale.setScalar(size * 3.4);
  g.add(halo, face);
  g.position.set(...((p.pos ?? [-60, 80, -260]) as [number, number, number]));
  return { object: g, update: (_f, cam) => { face.quaternion.copy(cam.quaternion); } };
});
