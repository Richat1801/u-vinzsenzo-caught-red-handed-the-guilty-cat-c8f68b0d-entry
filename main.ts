// Caught Red-Handed: The Guilty Cat
// A deterministic, stdlib-only procedural cartoon: an orange tabby sitting
// beside a freshly knocked-over coffee mug, paws up, eyes sliding away,
// insisting it was framed. Rendered at 2x and box-downsampled for AA.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const W = 960, H = 960, SS = 2;
const SW = W * SS, SH = H * SS;
const buf = new Uint8Array(SW * SH * 4);

type RGB = [number, number, number];
const INK: RGB = [58, 32, 22];

function put(x: number, y: number, c: RGB, a = 1) {
  if (x < 0 || y < 0 || x >= SW || y >= SH) return;
  const i = (y * SW + x) * 4;
  if (a >= 1) { buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255; }
  else {
    buf[i] = Math.round(buf[i] * (1 - a) + c[0] * a);
    buf[i + 1] = Math.round(buf[i + 1] * (1 - a) + c[1] * a);
    buf[i + 2] = Math.round(buf[i + 2] * (1 - a) + c[2] * a);
    buf[i + 3] = 255;
  }
}
const mix = (a: RGB, b: RGB, t: number): RGB =>
  [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];

// ---- shape primitives (coordinates in 960-space) ----
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, rot = 0, alpha = 1) {
  const R = Math.max(rx, ry) + 2, cos = Math.cos(-rot), sin = Math.sin(-rot);
  const x0 = Math.floor((cx - R) * SS), x1 = Math.ceil((cx + R) * SS);
  const y0 = Math.floor((cy - R) * SS), y1 = Math.ceil((cy + R) * SS);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x / SS - cx, dy = y / SS - cy;
    const u = (dx * cos - dy * sin) / rx, v = (dx * sin + dy * cos) / ry;
    if (u * u + v * v <= 1) put(x, y, c, alpha);
  }
}
function ellipseO(cx: number, cy: number, rx: number, ry: number, c: RGB, ow = 7, rot = 0, alpha = 1) {
  ellipse(cx, cy, rx + ow, ry + ow, INK, rot, alpha);
  ellipse(cx, cy, rx, ry, c, rot, alpha);
}
function poly(pts: number[][], c: RGB, alpha = 1) {
  let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9;
  for (const p of pts) { mnx = Math.min(mnx, p[0]); mxx = Math.max(mxx, p[0]); mny = Math.min(mny, p[1]); mxy = Math.max(mxy, p[1]); }
  const x0 = Math.floor(mnx * SS), x1 = Math.ceil(mxx * SS), y0 = Math.floor(mny * SS), y1 = Math.ceil(mxy * SS);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x / SS, py = y / SS; let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) put(x, y, c, alpha);
  }
}
function polyO(pts: number[][], c: RGB, ow = 7) {
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  cx /= pts.length; cy /= pts.length;
  const grown = pts.map(p => {
    const dx = p[0] - cx, dy = p[1] - cy, d = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / d) * ow, p[1] + (dy / d) * ow];
  });
  poly(grown, INK); poly(pts, c);
}
function capsule(x1: number, y1: number, x2: number, y2: number, r: number, c: RGB, alpha = 1) {
  const mnx = Math.min(x1, x2) - r - 2, mxx = Math.max(x1, x2) + r + 2;
  const mny = Math.min(y1, y2) - r - 2, mxy = Math.max(y1, y2) + r + 2;
  const vx = x2 - x1, vy = y2 - y1, len2 = vx * vx + vy * vy || 1;
  for (let y = Math.floor(mny * SS); y <= Math.ceil(mxy * SS); y++)
    for (let x = Math.floor(mnx * SS); x <= Math.ceil(mxx * SS); x++) {
      const px = x / SS, py = y / SS;
      let t = ((px - x1) * vx + (py - y1) * vy) / len2; t = Math.max(0, Math.min(1, t));
      const dx = px - (x1 + vx * t), dy = py - (y1 + vy * t);
      if (dx * dx + dy * dy <= r * r) put(x, y, c, alpha);
    }
}
function capsuleO(x1: number, y1: number, x2: number, y2: number, r: number, c: RGB, ow = 6) {
  capsule(x1, y1, x2, y2, r + ow, INK); capsule(x1, y1, x2, y2, r, c);
}
function path(pts: number[][], r: number, c: RGB, alpha = 1) {
  for (let i = 0; i + 1 < pts.length; i++) capsule(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], r, c, alpha);
}
function bez(p0: number[], p1: number[], p2: number[], p3: number[], n = 28): number[][] {
  const out: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}
function rrect(cx: number, cy: number, w: number, h: number, r: number, c: RGB, rot = 0, alpha = 1) {
  const R = Math.hypot(w, h) / 2 + 2, cos = Math.cos(-rot), sin = Math.sin(-rot);
  for (let y = Math.floor((cy - R) * SS); y <= Math.ceil((cy + R) * SS); y++)
    for (let x = Math.floor((cx - R) * SS); x <= Math.ceil((cx + R) * SS); x++) {
      const dx = x / SS - cx, dy = y / SS - cy;
      const u = Math.abs(dx * cos - dy * sin) - (w / 2 - r);
      const v = Math.abs(dx * sin + dy * cos) - (h / 2 - r);
      const d = Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0);
      if (d <= r) put(x, y, c, alpha);
    }
}
function rrectO(cx: number, cy: number, w: number, h: number, r: number, c: RGB, ow = 7, rot = 0) {
  rrect(cx, cy, w + ow * 2, h + ow * 2, r + ow, INK, rot);
  rrect(cx, cy, w, h, r, c, rot);
}

// ---- stroke font (unit box, y down) ----
const GLYPH: Record<string, number[][][]> = {
  A: [[[0, 1], [0.5, 0], [1, 1]], [[0.22, 0.62], [0.78, 0.62]]],
  B: [[[0, 0], [0, 1]], [[0, 0], [0.62, 0], [0.85, 0.22], [0.62, 0.48], [0, 0.48]], [[0.62, 0.48], [0.9, 0.72], [0.62, 1], [0, 1]]],
  C: [[[0.92, 0.2], [0.62, 0], [0.28, 0.08], [0.05, 0.5], [0.28, 0.92], [0.62, 1], [0.92, 0.8]]],
  D: [[[0, 0], [0, 1]], [[0, 0], [0.55, 0], [0.95, 0.5], [0.55, 1], [0, 1]]],
  E: [[[0.85, 0], [0, 0], [0, 1], [0.85, 1]], [[0, 0.5], [0.68, 0.5]]],
  F: [[[0.85, 0], [0, 0], [0, 1]], [[0, 0.5], [0.65, 0.5]]],
  I: [[[0.5, 0], [0.5, 1]], [[0.15, 0], [0.85, 0]], [[0.15, 1], [0.85, 1]]],
  L: [[[0, 0], [0, 1], [0.85, 1]]],
  M: [[[0, 1], [0, 0], [0.5, 0.55], [1, 0], [1, 1]]],
  O: [[[0.5, 0], [0.9, 0.15], [1, 0.5], [0.9, 0.85], [0.5, 1], [0.1, 0.85], [0, 0.5], [0.1, 0.15], [0.5, 0]]],
  R: [[[0, 1], [0, 0], [0.62, 0], [0.88, 0.24], [0.62, 0.5], [0, 0.5]], [[0.45, 0.5], [0.92, 1]]],
  S: [[[0.88, 0.18], [0.6, 0], [0.25, 0.1], [0.12, 0.35], [0.5, 0.52], [0.85, 0.65], [0.75, 0.92], [0.4, 1], [0.12, 0.84]]],
  T: [[[0, 0], [1, 0]], [[0.5, 0], [0.5, 1]]],
  W: [[[0, 0], [0.22, 1], [0.5, 0.3], [0.78, 1], [1, 0]]],
  "'": [[[0.5, 0], [0.42, 0.28]]],
  "!": [[[0.5, 0], [0.5, 0.68]], [[0.5, 0.92], [0.5, 0.98]]],
  ".": [[[0.5, 0.94], [0.5, 1]]],
};
function text(s: string, cx: number, cy: number, size: number, c: RGB, rot = 0, weight = 0.16) {
  const adv = size * 0.78, total = adv * s.length - size * 0.22;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const xf = (lx: number, ly: number): number[] => {
    const x = lx - total / 2, y = ly - size / 2;
    return [cx + x * cos - y * sin, cy + x * sin + y * cos];
  };
  for (let i = 0; i < s.length; i++) {
    const g = GLYPH[s[i]]; if (!g) continue;
    for (const stroke of g) {
      const pts = stroke.map(p => xf(i * adv + p[0] * size * 0.62, p[1] * size));
      path(pts, (size * weight) / 2, c);
    }
  }
}

// ================= scene =================
const ORANGE: RGB = [245, 146, 44], ORANGE_D: RGB = [214, 105, 24];
const CREAM: RGB = [255, 240, 214], PINK: RGB = [244, 130, 140];
const COFFEE: RGB = [92, 46, 20], COFFEE_L: RGB = [140, 82, 38];

// wall gradient + tiles hint
for (let y = 0; y < SH; y++) {
  const t = y / SH;
  const c = t < 0.66 ? mix([255, 226, 178], [255, 205, 150], t / 0.66)
                     : mix([176, 106, 58], [128, 72, 36], (t - 0.66) / 0.34);
  for (let x = 0; x < SW; x++) put(x, y, c);
}
// wall tiles (subtle grid, upper area)
for (let gx = 0; gx <= 960; gx += 120) capsule(gx, 0, gx, 632, 2, [240, 190, 130], 0.55);
for (let gy = 0; gy <= 632; gy += 105) capsule(0, gy, 960, gy, 2, [240, 190, 130], 0.55);
// table edge + planks
capsule(0, 634, 960, 634, 6, [96, 52, 26]);
for (const py of [712, 792, 872]) capsule(0, py, 960, py, 3, [110, 62, 30], 0.7);
for (const [px, py] of [[180, 712], [560, 792], [830, 712], [330, 872], [720, 872]] as number[][])
  capsule(px, py, px, py + 78, 3, [110, 62, 30], 0.7);
// window light blob top-right + hanging plant silhouette hint
ellipse(852, 118, 150, 108, [255, 244, 205], 0, 0.65);
rrectO(852, 118, 212, 160, 18, [255, 250, 225], 6);
capsule(852, 38, 852, 198, 5, INK); capsule(746, 118, 958, 118, 5, INK);
ellipse(852, 78, 34, 34, [255, 205, 64]);

// soft shadow under cat + mug
ellipse(392, 858, 268, 44, [90, 48, 22], 0, 0.35);
ellipse(742, 830, 190, 36, [90, 48, 22], 0, 0.35);

// ---- coffee spill (drawn before mug/cat feet, over table) ----
const spill: number[][] = [
  [596, 762], [626, 730], [682, 714], [756, 708], [826, 722], [884, 752],
  [922, 792], [926, 838], [894, 878], [828, 902], [748, 910], [664, 902],
  [596, 876], [556, 836], [552, 796], [570, 776],
];
polyO(spill, COFFEE, 5);
const spillIn = spill.map(p => [p[0] * 0.94 + 44, p[1] * 0.96 + 30]);
poly(spillIn, COFFEE_L, 0.55);
ellipse(720, 772, 120, 26, [196, 128, 70], -0.06, 0.8);
ellipse(806, 812, 62, 14, [226, 168, 104], -0.1, 0.85);
ellipse(648, 812, 44, 11, [226, 168, 104], 0.08, 0.8);
// droplets + splash
for (const [dx, dy, dr] of [[560, 716, 13], [528, 762, 9], [918, 716, 11], [940, 790, 8], [596, 866, 10], [868, 884, 9], [500, 822, 7]] as number[][])
  ellipseO(dx, dy, dr, dr * 0.72, COFFEE, 3);
// coffee paw-print trail: from spill toward the cat (the evidence!)
function pawPrint(cx: number, cy: number, s: number, rot: number, c: RGB, alpha = 1) {
  ellipse(cx, cy, 17 * s, 13 * s, c, rot, alpha);
  for (const [ox, oy] of [[-20, -13], [-7, -19], [7, -19], [20, -13]] as number[][]) {
    const cos = Math.cos(rot), sin = Math.sin(rot);
    ellipse(cx + (ox * cos - oy * sin) * s, cy + (ox * sin + oy * cos) * s, 6.5 * s, 8 * s, c, rot, alpha);
  }
}
// (trail itself is stamped in the foreground, after the cat, below)

// ================= cat =================
// tail curled around front, coffee-dipped tip
path(bez([560, 800], [660, 850], [560, 902], [430, 896]), 30, INK);
path(bez([560, 800], [660, 850], [560, 902], [430, 896]), 23, ORANGE);
path(bez([472, 900], [450, 899], [438, 897], [430, 896]), 23, ORANGE_D);
for (const t of [0.25, 0.45, 0.65]) {
  const p = bez([560, 800], [660, 850], [560, 902], [430, 896])[Math.round(t * 28)];
  capsule(p[0] - 6, p[1] - 20, p[0] + 8, p[1] + 20, 7, ORANGE_D);
}
// body (sitting pear)
ellipseO(392, 688, 178, 182, ORANGE, 8);
ellipse(392, 726, 104, 126, CREAM);            // belly
// haunches + feet
ellipseO(252, 806, 84, 62, ORANGE, 7, -0.25);
ellipseO(532, 806, 84, 62, ORANGE, 7, 0.25);
ellipseO(268, 856, 66, 30, ORANGE, 6);
ellipseO(516, 856, 66, 30, ORANGE, 6);
for (const fx of [244, 268, 292, 492, 516, 540]) capsule(fx, 840, fx, 862, 4, INK);
// body stripes
for (const [sx, sy, sr] of [[262, 640, 0.5], [252, 700, 0.35], [522, 640, -0.5], [532, 700, -0.35]] as number[][])
  capsule(sx - 26 * Math.cos(sr), sy - 26 * Math.sin(sr), sx + 26 * Math.cos(sr), sy + 26 * Math.sin(sr), 9, ORANGE_D);

// raised shrug arms (paws up: "not me!")
capsuleO(258, 612, 150, 500, 40, ORANGE, 7);
capsuleO(526, 612, 648, 512, 40, ORANGE, 7);
// paws with toe beans
function raisedPaw(cx: number, cy: number, stained: boolean) {
  ellipseO(cx, cy, 52, 58, ORANGE, 7);
  ellipse(cx, cy + 16, 24, 19, stained ? COFFEE : PINK);
  for (const [ox, oy] of [[-30, -22], [-10, -34], [12, -34], [31, -20]] as number[][])
    ellipse(cx + ox, cy + oy, 10, 13, stained ? COFFEE : PINK);
  if (stained) { ellipse(cx - 18, cy + 34, 12, 8, COFFEE, 0.4); ellipse(cx + 24, cy + 28, 9, 6, COFFEE, -0.3); }
}
raisedPaw(138, 462, false);
raisedPaw(664, 474, true);   // the incriminating coffee paw

// ears: flattened sideways (airplane ears = guilty)
polyO([[252, 300], [118, 352], [238, 402]], ORANGE, 8);
polyO([[532, 300], [666, 352], [546, 402]], ORANGE, 8);
poly([[238, 322], [158, 352], [234, 382]], PINK);
poly([[546, 322], [626, 352], [550, 382]], PINK);
// head
ellipseO(392, 398, 196, 178, ORANGE, 8);
// forehead stripes
for (const [sx, tilt] of [[330, -0.18], [392, 0], [454, 0.18]] as number[][])
  capsule(sx, 238, sx + tilt * 60, 292, 10, ORANGE_D);
for (const [sx, sy, r] of [[228, 420, 0.25], [556, 420, -0.25], [240, 486, 0.45], [544, 486, -0.45]] as number[][])
  capsule(sx - 24 * Math.cos(r), sy - 24 * Math.sin(r), sx + 24 * Math.cos(r), sy + 24 * Math.sin(r), 9, ORANGE_D);
// cream muzzle
ellipse(392, 492, 118, 76, CREAM);
// huge sideways-glancing eyes (looking LEFT, away from the mug)
function eye(cx: number, cy: number) {
  ellipseO(cx, cy, 56, 68, [255, 255, 255], 7);
  ellipse(cx - 34, cy - 18, 20, 30, INK);                    // pupil hard left/up
  ellipse(cx - 42, cy - 32, 7, 10, [255, 255, 255]);
  ellipse(cx - 22, cy - 4, 4, 6, [255, 255, 255]);
}
eye(312, 392); eye(472, 392);
// raised guilty brows
path(bez([248, 308], [300, 272], [348, 272], [380, 300]), 9, INK);
path(bez([404, 300], [436, 272], [484, 272], [536, 308]), 9, INK);
// nose + tiny whistling mouth, shifted away from mug
polyO([[372, 462], [412, 462], [392, 486]], PINK, 4);
ellipseO(352, 522, 17, 21, [120, 52, 40], 5);                 // "o" whistle lips
path(bez([392, 486], [378, 504], [366, 512], [358, 514]), 5, INK);
// music note from the whistle (casual, nothing to see here)
ellipse(112, 318, 15, 11, INK, -0.4);
capsule(125, 314, 125, 260, 6, INK);
poly([[125, 260], [158, 272], [125, 294]], INK);
ellipse(66, 268, 12, 9, INK, -0.4);
capsule(77, 264, 77, 220, 5, INK);
poly([[77, 220], [104, 230], [77, 248]], INK);
// droopy whiskers
for (const [x1, y1, x2, y2] of [[282, 478, 168, 458], [280, 502, 172, 510], [286, 526, 196, 556],
                                [502, 478, 616, 458], [504, 502, 612, 510], [498, 526, 588, 556]] as number[][])
  capsule(x1, y1, x2, y2, 4, [255, 252, 245]);
// blush + sweat drop of pure innocence
ellipse(252, 482, 30, 16, PINK, 0, 0.55);
ellipse(532, 482, 30, 16, PINK, 0, 0.55);
polyO([[586, 268], [612, 322], [560, 322]], [110, 200, 245], 5);
ellipse(586, 322, 26, 24, [110, 200, 245]);
ellipse(576, 312, 7, 10, [225, 245, 255]);

// steam curls (behind the mug, peeking over it: freshly spilled!)
for (const [sx, sy] of [[700, 732], [802, 716], [910, 782]] as number[][]) {
  path(bez([sx, sy], [sx - 30, sy - 48], [sx + 30, sy - 88], [sx, sy - 134]), 8, [178, 208, 228], 0.9);
}

// ================= mug (knocked over, on its side) =================
// handle loop sticking up
path(bez([790, 596], [866, 540], [922, 606], [862, 676]), 17, INK);
path(bez([790, 596], [866, 540], [922, 606], [862, 676]), 10, [216, 48, 49]);
// body: tilted cylinder lying on its side, mouth toward lower-left spill
const mugRot = 0.62;
rrectO(748, 668, 236, 168, 34, [216, 48, 49], 8, mugRot);
rrect(748, 668, 236, 52, 20, [238, 92, 84], mugRot);          // glossy band
// mouth ellipse at the low end, coffee still inside
const mx = 748 - Math.cos(mugRot) * 118, my = 668 - Math.sin(mugRot) * 118;
ellipseO(mx, my, 34, 82, [255, 246, 230], 7, mugRot);
ellipse(mx, my, 22, 64, COFFEE, mugRot);
ellipse(mx - 4, my - 18, 10, 26, COFFEE_L, mugRot);
// base ring at high end
const bx = 748 + Math.cos(mugRot) * 116, by = 668 + Math.sin(mugRot) * 116;
ellipseO(bx, by, 26, 78, [178, 32, 36], 7, mugRot);
// mug slogan, rotated with the mug (offset along its perpendicular)
const pxn = -Math.sin(mugRot), pyn = Math.cos(mugRot);
const tcx = 748 + Math.cos(mugRot) * 22, tcy = 668 + Math.sin(mugRot) * 22;
text("WORLD'S", tcx - pxn * 32, tcy - pyn * 32, 34, [255, 246, 230], mugRot, 0.2);
text("BEST CAT", tcx + pxn * 32, tcy + pyn * 32, 34, [255, 246, 230], mugRot, 0.2);
// spoon flung aside + overturned saucer in the foreground corner
capsuleO(884, 856, 796, 902, 8, [178, 188, 200], 4);
ellipseO(896, 848, 26, 17, [205, 214, 226], 4, -0.5);
ellipseO(128, 886, 82, 27, [255, 246, 230], 6, -0.08);
ellipse(128, 880, 50, 14, COFFEE, -0.08, 0.8);
// coffee paw-print trail in the foreground: spill -> cat (case closed)
pawPrint(692, 854, 1.05, -0.55, [60, 28, 11], 0.95);
pawPrint(604, 894, 1.05, -0.3, [60, 28, 11], 0.92);
pawPrint(514, 924, 1.0, -0.05, [60, 28, 11], 0.88);

// ================= speech bubble =================
polyO([[196, 196], [150, 262], [252, 214]], [255, 255, 255], 6); // tail toward cat
rrectO(262, 112, 452, 158, 44, [255, 255, 255], 8);
text("I WAS", 262, 80, 62, INK, -0.02, 0.19);
text("FRAMED!", 262, 150, 62, [216, 48, 49], -0.02, 0.19);

// ---- downsample + PNG encode ----
const out = new Uint8Array(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let r = 0, g = 0, b = 0;
  for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
    const i = ((y * SS + dy) * SW + x * SS + dx) * 4;
    r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
  }
  const o = (y * W + x) * 4, n = SS * SS;
  out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n); out[o + 2] = Math.round(b / n); out[o + 3] = 255;
}
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c; }
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, data.length);
  const td = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) td[i] = type.charCodeAt(i);
  td.set(data, 4);
  const crc = new Uint8Array(4); new DataView(crc.buffer).setUint32(0, crc32(td));
  const all = new Uint8Array(4 + td.length + 4);
  all.set(len, 0); all.set(td, 4); all.set(crc, 4 + td.length);
  return all;
}
const raw = new Uint8Array(H * (1 + W * 4));
for (let y = 0; y < H; y++) { raw[y * (1 + W * 4)] = 0; raw.set(out.subarray(y * W * 4, (y + 1) * W * 4), y * (1 + W * 4) + 1); }
const ihdr = new Uint8Array(13);
const dv = new DataView(ihdr.buffer);
dv.setUint32(0, W); dv.setUint32(4, H); ihdr[8] = 8; ihdr[9] = 6;
const pngParts = [
  new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", new Uint8Array(0)),
];
const png = new Uint8Array(pngParts.reduce((s, p) => s + p.length, 0));
let off = 0; for (const p of pngParts) { png.set(p, off); off += p.length; }

const dest = process.env.ENTRY_OUTPUT || "/output/entry.png";
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, png);
console.log(`wrote ${dest} ${png.length} bytes ${W}x${H}`);
