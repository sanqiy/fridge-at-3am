// fridge-at-3am — one procedurally drawn PNG, no dependencies.
// The cake has a bite missing, frosting on its mouth, and a fork hidden
// behind its back. The milk and the cheese have just caught it.
// A wall clock (hands only, no text) says 3:00 under the fridge bulb.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const W = 1024;
const H = 1024;
const SS = 2; // supersample, then box-downsample for clean edges
const SW = W * SS;
const SH = H * SS;
const px = new Uint8Array(SW * SH * 3);

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const INK = rgb("#16233f"); // cartoon outline
const WALL_TOP = rgb("#8fc6e2");
const WALL_BOT = rgb("#2c5f88");

function blend(sx: number, sy: number, c: RGB, a: number): void {
  if (sx < 0 || sy < 0 || sx >= SW || sy >= SH || a <= 0) return;
  const i = (sy * SW + sx) * 3;
  px[i] = px[i] * (1 - a) + c[0] * a;
  px[i + 1] = px[i + 1] * (1 - a) + c[1] * a;
  px[i + 2] = px[i + 2] * (1 - a) + c[2] * a;
}

// Paint every supersampled pixel in a bbox whose centre (in 1024-space)
// satisfies `inside`, coloured by `shade`.
function paint(
  x0: number, y0: number, x1: number, y1: number,
  inside: (x: number, y: number) => boolean,
  shade: (x: number, y: number) => [RGB, number],
): void {
  const sx0 = Math.max(0, Math.floor(x0 * SS));
  const sy0 = Math.max(0, Math.floor(y0 * SS));
  const sx1 = Math.min(SW - 1, Math.ceil(x1 * SS));
  const sy1 = Math.min(SH - 1, Math.ceil(y1 * SS));
  for (let sy = sy0; sy <= sy1; sy++) {
    const y = (sy + 0.5) / SS;
    for (let sx = sx0; sx <= sx1; sx++) {
      const x = (sx + 0.5) / SS;
      if (inside(x, y)) {
        const [c, a] = shade(x, y);
        blend(sx, sy, c, a);
      }
    }
  }
}
const solid = (c: RGB, a = 1) => (): [RGB, number] => [c, a];

function rect(x: number, y: number, w: number, h: number, c: RGB, a = 1): void {
  paint(x, y, x + w, y + h, (pxx, pyy) => pxx >= x && pxx < x + w && pyy >= y && pyy < y + h, solid(c, a));
}
function sdRoundRect(x: number, y: number, cx: number, cy: number, hw: number, hh: number, r: number): number {
  const qx = Math.abs(x - cx) - (hw - r);
  const qy = Math.abs(y - cy) - (hh - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}
function rrect(x: number, y: number, w: number, h: number, r: number, c: RGB, a = 1): void {
  paint(x, y, x + w, y + h,
    (pxx, pyy) => sdRoundRect(pxx, pyy, x + w / 2, y + h / 2, w / 2, h / 2, r) <= 0, solid(c, a));
}
function rrectOutline(x: number, y: number, w: number, h: number, r: number, t: number, c: RGB, a = 1): void {
  paint(x - t, y - t, x + w + t, y + h + t,
    (pxx, pyy) => Math.abs(sdRoundRect(pxx, pyy, x + w / 2, y + h / 2, w / 2, h / 2, r)) <= t / 2, solid(c, a));
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1): void {
  paint(cx - rx, cy - ry, cx + rx, cy + ry,
    (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, solid(c, a));
}
function circle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  ellipse(cx, cy, r, r, c, a);
}
// Ellipse with a cartoon outline: dark copy underneath, colour inset.
function blob(cx: number, cy: number, rx: number, ry: number, c: RGB, t = 7): void {
  ellipse(cx, cy, rx + t, ry + t, INK);
  ellipse(cx, cy, rx, ry, c);
}
function poly(pts: [number, number][], c: RGB, a = 1): void {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  paint(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }, solid(c, a));
}
function distSeg(x: number, y: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}
function line(x1: number, y1: number, x2: number, y2: number, t: number, c: RGB, a = 1): void {
  const m = t / 2 + 2;
  paint(Math.min(x1, x2) - m, Math.min(y1, y2) - m, Math.max(x1, x2) + m, Math.max(y1, y2) + m,
    (x, y) => distSeg(x, y, x1, y1, x2, y2) <= t / 2, solid(c, a));
}
// Stroked arc; angles in degrees, y-down (0 = east, 90 = south).
function arc(cx: number, cy: number, r: number, t: number, a0: number, a1: number, c: RGB, a = 1): void {
  paint(cx - r - t, cy - r - t, cx + r + t, cy + r + t, (x, y) => {
    if (Math.abs(Math.hypot(x - cx, y - cy) - r) > t / 2) return false;
    let deg = (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    const lo = ((a0 % 360) + 360) % 360;
    const hi = ((a1 % 360) + 360) % 360;
    return lo <= hi ? deg >= lo && deg <= hi : deg >= lo || deg <= hi;
  }, solid(c, a));
}
function radialGlow(cx: number, cy: number, r: number, c: RGB, peak: number): void {
  paint(cx - r, cy - r, cx + r, cy + r, () => true, (x, y) => {
    const d = Math.hypot(x - cx, y - cy) / r;
    return [c, d >= 1 ? 0 : peak * (1 - d) * (1 - d)];
  });
}
function eye(cx: number, cy: number, rx: number, ry: number, lookX: number, lookY: number): void {
  blob(cx, cy, rx, ry, rgb("#ffffff"), 6);
  circle(cx + lookX, cy + lookY, Math.min(rx, ry) * 0.42, INK);
  circle(cx + lookX + 5, cy + lookY - 6, Math.min(rx, ry) * 0.14, rgb("#ffffff"));
}
function sweatDrop(cx: number, cy: number, s: number): void {
  poly([[cx, cy - s * 1.5], [cx - s * 0.75, cy + s * 0.4], [cx + s * 0.75, cy + s * 0.4]], INK);
  circle(cx, cy + s * 0.35, s * 0.78, INK);
  poly([[cx, cy - s * 1.25], [cx - s * 0.55, cy + s * 0.35], [cx + s * 0.55, cy + s * 0.35]], rgb("#9fdcff"));
  circle(cx, cy + s * 0.35, s * 0.58, rgb("#9fdcff"));
  circle(cx - s * 0.2, cy + s * 0.15, s * 0.18, rgb("#ffffff"));
}

// ---------- room: dark kitchen around a glowing open fridge ----------
paint(0, 0, W, H, () => true, (x, y) => {
  const d = Math.hypot(x - 512, y - 470) / 760;
  return [mix(rgb("#1d3355"), rgb("#070d1d"), Math.min(1, d)), 1];
});
rrect(44, 28, 936, 968, 58, INK);
rrect(54, 38, 916, 948, 50, rgb("#cfe6f2"));
paint(84, 68, 940, 956,
  (x, y) => sdRoundRect(x, y, 512, 512, 428, 444, 40) <= 0,
  (x, y) => [mix(WALL_TOP, WALL_BOT, (y - 68) / 888), 1]);
// side walls fall into shadow
paint(84, 68, 940, 956,
  (x, y) => sdRoundRect(x, y, 512, 512, 428, 444, 40) <= 0,
  (x) => [rgb("#123a5c"), 0.38 * Math.pow(Math.abs(x - 512) / 428, 2.4)]);
// back-wall panel seams
for (const sx of [300, 512, 724]) line(sx, 84, sx, 940, 4, rgb("#ffffff"), 0.14);

// bulb glow + bulb
radialGlow(512, 168, 470, rgb("#ffe9a8"), 0.5);
rect(492, 68, 40, 34, rgb("#8aa7b8"));
blob(512, 140, 40, 48, rgb("#fff3b0"), 7);
circle(498, 122, 12, rgb("#ffffff"));
// filament squiggle + short rays so it reads as a bulb, not an egg
line(494, 162, 502, 138, 5, rgb("#e8a33d"));
line(502, 138, 512, 158, 5, rgb("#e8a33d"));
line(512, 158, 522, 138, 5, rgb("#e8a33d"));
line(522, 138, 530, 162, 5, rgb("#e8a33d"));
for (const [x1, y1, x2, y2] of [[448, 108, 428, 92], [576, 108, 596, 92], [440, 162, 414, 162], [584, 162, 610, 162]] as [number, number, number, number][]) {
  line(x1, y1, x2, y2, 7, rgb("#ffe9a8"), 0.9);
}

// clock on the back wall: minute hand up, hour hand right -> 3:00
blob(188, 192, 66, 66, rgb("#ffffff"), 8);
for (let i = 0; i < 12; i++) {
  const a = (i / 12) * Math.PI * 2;
  circle(188 + Math.sin(a) * 50, 192 - Math.cos(a) * 50, i % 3 === 0 ? 6 : 3.5, INK);
}
line(188, 192, 188, 148, 9, INK); // minute -> 12
line(188, 192, 226, 192, 11, rgb("#e63950")); // hour -> 3
circle(188, 192, 8, INK);

// ---------- top shelf with sleepy jars ----------
function jar(cx: number, base: number, w: number, h: number, body: RGB, lid: RGB): void {
  rrect(cx - w / 2 - 5, base - h - 5, w + 10, h + 10, 16, INK);
  rrect(cx - w / 2, base - h, w, h, 13, body);
  rrect(cx - w / 2 - 3, base - h - 20, w + 6, 24, 8, INK);
  rrect(cx - w / 2 + 2, base - h - 16, w - 4, 16, 6, lid);
  rect(cx - w / 2 + 10, base - h + 22, 10, h - 44, rgb("#ffffff"), 0.35);
}
jar(330, 322, 74, 104, rgb("#c94f5e"), rgb("#7c2d3a"));
jar(672, 322, 74, 104, rgb("#5d9c59"), rgb("#33572f"));
jar(806, 322, 62, 128, rgb("#e0a83c"), rgb("#8a5a17"));
// sleeping jar eyes (closed curves)
arc(318, 262, 10, 5, 15, 165, INK);
arc(342, 262, 10, 5, 15, 165, INK);
arc(660, 262, 10, 5, 15, 165, INK);
arc(684, 262, 10, 5, 15, 165, INK);
circle(330, 288, 6, INK); // sleepy little mouths
circle(672, 288, 6, INK);
rect(84, 322, 856, 20, INK);
rect(84, 322, 856, 13, rgb("#dff2fb"));
rect(84, 342, 856, 26, rgb("#123a5c"), 0.3);

// ---------- crisper drawer along the bottom ----------
rrect(126, 786, 772, 142, 22, INK);
rrect(134, 794, 756, 126, 18, rgb("#bfe0ef"));
// lettuce ruffles, carrots, broccoli behind the drawer front
for (const [cx, cy, r] of [[215, 888, 42], [272, 868, 48], [330, 890, 40], [272, 900, 44]] as [number, number, number][]) {
  circle(cx, cy, r, rgb("#6fae5f"), 0.9);
  arc(cx, cy, r - 12, 5, 160, 330, rgb("#4c7d40"), 0.7);
}
for (const cx of [438, 492, 546]) {
  poly([[cx - 22, 878], [cx + 22, 878], [cx, 932]], rgb("#e8873a"), 0.95);
  line(cx, 878, cx - 12, 854, 7, rgb("#4c7d40"));
  line(cx, 878, cx + 12, 854, 7, rgb("#4c7d40"));
}
for (const [cx, cy, r] of [[640, 862, 36], [700, 848, 42], [758, 866, 34]] as [number, number, number][]) {
  circle(cx, cy, r, rgb("#4e8f4a"), 0.95);
  rect(cx - 8, cy + r - 6, 16, 34, rgb("#9cc184"), 0.95);
}
rrect(134, 794, 756, 126, 18, rgb("#ffffff"), 0.22);
rrect(432, 812, 160, 20, 10, INK);
rrect(438, 816, 148, 12, 6, rgb("#8fb8cc"));

// main shelf the cast stands on
rect(84, 724, 856, 22, INK);
rect(84, 724, 856, 14, rgb("#e6f5fc"));
rect(84, 746, 856, 24, rgb("#123a5c"), 0.32);

// soft shadows on the shelf
ellipse(512, 730, 268, 26, rgb("#123a5c"), 0.35);
ellipse(208, 730, 86, 18, rgb("#123a5c"), 0.35);
ellipse(832, 730, 96, 18, rgb("#123a5c"), 0.35);

// ---------- witness 1: milk carton, pointing ----------
poly([[140, 724], [140, 512], [186, 446], [232, 446], [278, 512], [278, 724]], INK);
poly([[149, 724], [149, 516], [190, 456], [228, 456], [269, 516], [269, 724]], rgb("#ffffff"));
poly([[149, 516], [269, 516], [269, 556], [149, 556]], rgb("#3d8fd1"));
rect(149, 656, 120, 68, rgb("#3d8fd1"));
circle(209, 612, 27, rgb("#bfe6ff"));
circle(209, 612, 27, rgb("#3d8fd1"), 0); // keep label flat
eye(182, 592, 17, 22, 8, -3);
eye(234, 592, 17, 22, 8, -3);
blob(209, 640, 13, 17, rgb("#7c2d3a"), 5); // gasp
line(262, 648, 330, 606, 17, INK); // pointing arm
line(262, 648, 330, 606, 10, rgb("#ffffff"));
circle(338, 602, 15, INK);
circle(338, 602, 10, rgb("#ffffff"));
line(338, 602, 366, 592, 9, rgb("#ffffff")); // accusing finger

// ---------- witness 2: cheese wedge, pointing back ----------
poly([[742, 652], [916, 548], [916, 724], [742, 724]], INK);
poly([[754, 654], [907, 562], [907, 715], [754, 715]], rgb("#ffc93c"));
poly([[880, 578], [907, 562], [907, 715], [880, 715]], rgb("#f08c1e")); // rind
circle(812, 676, 17, rgb("#e0a41e"));
circle(862, 640, 12, rgb("#e0a41e"));
circle(786, 700, 10, rgb("#e0a41e"));
eye(838, 622, 16, 21, -8, -3);
eye(884, 614, 15, 20, -8, -3);
blob(862, 662, 12, 16, rgb("#7c2d3a"), 5); // gasp
line(786, 676, 716, 640, 17, INK); // pointing arm
line(786, 676, 716, 640, 10, rgb("#ffc93c"));
circle(708, 636, 15, INK);
circle(708, 636, 10, rgb("#ffc93c"));
line(708, 636, 682, 628, 9, rgb("#ffc93c")); // accusing finger

// ---------- the fork, hidden behind the cake's back ----------
line(694, 612, 764, 500, 15, INK);
line(694, 612, 764, 500, 8, rgb("#c9d6e2"));
for (const off of [-16, 0, 16]) {
  line(764 + off, 502, 772 + off, 452, 9, INK);
  line(764 + off, 502, 772 + off, 452, 5, rgb("#dbe7f0"));
}
circle(756, 470, 17, rgb("#fff1f6")); // frosting still on the fork
circle(778, 458, 13, rgb("#ffd3e4"));

// ---------- the cake ----------
const CAKE_L = 322;
const CAKE_R = 702;
const CAKE_T = 430;
const CAKE_B = 700;
// plate
blob(512, 708, 252, 40, rgb("#f4fbff"), 8);
ellipse(512, 702, 196, 28, rgb("#cfe8f5"));
// body with rounded bottom corners
paint(CAKE_L - 8, CAKE_T, CAKE_R + 8, CAKE_B + 8,
  (x, y) => x >= CAKE_L - 8 && x <= CAKE_R + 8 && y >= CAKE_T && y <= CAKE_B + 8 &&
    sdRoundRect(x, y, 512, (CAKE_T + CAKE_B) / 2, (CAKE_R - CAKE_L) / 2 + 8, (CAKE_B - CAKE_T) / 2 + 8, 34) <= 0,
  solid(INK));
paint(CAKE_L, CAKE_T, CAKE_R, CAKE_B,
  (x, y) => x >= CAKE_L && x <= CAKE_R && y >= CAKE_T && y <= CAKE_B &&
    sdRoundRect(x, y, 512, (CAKE_T + CAKE_B) / 2, (CAKE_R - CAKE_L) / 2, (CAKE_B - CAKE_T) / 2, 28) <= 0,
  (x, y) => {
    // pink frosting, cream layer, sponge layer
    if (y > 566 && y < 600) return [rgb("#fff3da"), 1];
    if (y >= 600 && y < 632) return [rgb("#f7c873"), 1];
    const shade = 1 - 0.16 * Math.abs(x - 512) / 190;
    const base = rgb("#ff8fb3");
    return [[base[0] * shade, base[1] * shade, base[2] * shade], 1];
  });
// top surface
blob(512, CAKE_T, 190, 60, rgb("#ffd3e4"), 8);
ellipse(512, CAKE_T - 4, 158, 44, rgb("#ffe7f0"));
// frosting drips down the front rim
for (const [dx, len] of [[-168, 34], [-118, 52], [-62, 36], [-6, 58], [52, 38], [108, 50], [158, 32]] as [number, number][]) {
  ellipse(512 + dx, CAKE_T + 34 + len / 2, 21, len / 2 + 14, rgb("#ff8fb3"));
  arc(512 + dx, CAKE_T + 34 + len / 2, 21, 4, 20, 160, INK, 0.55);
}
// cherries — three present, one stem with no cherry by the bite
for (const [cx, cy] of [[398, 404], [492, 388], [578, 402]] as [number, number][]) {
  arc(cx + 12, cy - 20, 20, 6, 200, 320, rgb("#3f7a3a"));
  blob(cx, cy, 27, 25, rgb("#d92344"), 6);
  circle(cx - 9, cy - 9, 7, rgb("#ffffff"), 0.9);
}
arc(650, 392, 20, 6, 200, 330, rgb("#3f7a3a")); // lonely stem

// THE BITE: scallops centred OUTSIDE the top-right rim, so they carve a
// concave missing chunk out of the silhouette. The cut is filled with the
// exact wall shading at each pixel (gradient + side shadow + bulb glow),
// so it reads as absence, not as a blue blob pasted on.
const scallops: [number, number, number][] = [[648, 390, 28], [684, 406, 30], [702, 442, 28], [704, 478, 23]];
paint(620, 330, 765, 500,
  (x, y) => scallops.some(([cx, cy, r]) => Math.hypot(x - cx, y - cy) <= r),
  (x, y) => {
    let c = mix(WALL_TOP, WALL_BOT, (y - 68) / 888);
    c = mix(c, rgb("#123a5c"), 0.38 * Math.pow(Math.abs(x - 512) / 428, 2.4));
    const d = Math.hypot(x - 512, y - 168) / 470;
    if (d < 1) c = mix(c, rgb("#ffe9a8"), 0.5 * (1 - d) * (1 - d));
    return [c, 1];
  });
for (const [cx, cy, r] of scallops) {
  arc(cx, cy, r - 5, 9, 85, 200, rgb("#ffe9c4")); // exposed sponge inside the bite
  arc(cx, cy, r - 1, 6, 85, 200, INK); // bite outline
}
// crumbs on the plate and shelf
for (const [cx, cy, r] of [[646, 700, 9], [688, 712, 7], [610, 714, 6], [724, 722, 6], [392, 712, 6]] as [number, number, number][]) {
  circle(cx, cy, r, rgb("#f7c873"));
  circle(cx, cy, r, INK, 0);
}

// cake arms: one raised in a "who, me?" wave, one reaching back to the fork
line(336, 592, 294, 514, 19, INK);
line(336, 592, 294, 514, 11, rgb("#ff8fb3"));
circle(290, 504, 18, INK);
circle(290, 504, 13, rgb("#ffd3e4"));
line(278, 492, 266, 470, 8, rgb("#ffd3e4")); // splayed innocent fingers
line(292, 488, 290, 464, 8, rgb("#ffd3e4"));
line(304, 492, 314, 470, 8, rgb("#ffd3e4"));
line(692, 600, 722, 566, 19, INK);
line(692, 600, 722, 566, 11, rgb("#ff8fb3"));
circle(726, 562, 17, INK);
circle(726, 562, 12, rgb("#ffd3e4"));

// guilty face: eyes slid sideways toward the witnesses
eye(442, 528, 36, 46, 17, -10);
eye(578, 528, 36, 46, 17, -10);
arc(442, 486, 46, 11, 205, 325, INK); // high worried brows
arc(578, 486, 46, 11, 215, 335, INK);
ellipse(392, 600, 30, 17, rgb("#ff5d8f"), 0.55); // blush
ellipse(632, 600, 30, 17, rgb("#ff5d8f"), 0.55);
// frosting smeared around the mouth and streaked up one cheek — the evidence
for (const [cx, cy, r] of [[480, 620, 17], [548, 614, 18], [572, 598, 13], [592, 584, 9]] as [number, number, number][]) {
  circle(cx, cy, r, rgb("#fff7ea"));
}
ellipse(514, 646, 15, 21, rgb("#fff7ea")); // chin drip
blob(512, 620, 15, 11, rgb("#7c2d3a"), 5); // small "who, me?" mouth
circle(512, 624, 6, rgb("#e56b8c"));
sweatDrop(344, 386, 20);
sweatDrop(742, 368, 17);

// witnesses' pointing arms redrawn IN FRONT of the cake, so the accusation
// is unmissable at thumbnail size
line(262, 644, 326, 600, 21, INK);
line(262, 644, 326, 600, 13, rgb("#ffffff"));
circle(334, 596, 19, INK);
circle(334, 596, 14, rgb("#ffffff"));
line(334, 596, 372, 584, 15, INK);
line(334, 596, 372, 584, 9, rgb("#ffffff"));
line(786, 676, 712, 634, 21, INK);
line(786, 676, 712, 634, 13, rgb("#ffc93c"));
circle(704, 630, 19, INK);
circle(704, 630, 14, rgb("#ffc93c"));
line(704, 630, 668, 620, 15, INK);
line(704, 630, 668, 620, 9, rgb("#ffc93c"));

// cold breath puffs + frost in the corners
for (const [cx, cy, r] of [[150, 420, 20], [182, 404, 14], [874, 436, 18], [844, 420, 12]] as [number, number, number][]) {
  circle(cx, cy, r, rgb("#ffffff"), 0.28);
}
for (const [cx, cy, r] of [[96, 84, 42], [928, 84, 42], [96, 940, 46], [928, 940, 46]] as [number, number, number][]) {
  circle(cx, cy, r, rgb("#ffffff"), 0.2);
}
// warm spotlight cone from the bulb, caught-in-the-act lighting
poly([[452, 176], [572, 176], [820, 740], [204, 740]], rgb("#ffe9a8"), 0.08);
radialGlow(512, 520, 430, rgb("#ffe9a8"), 0.1);
// fridge frame line on top of everything
rrectOutline(84, 68, 856, 888, 40, 7, INK, 0.85);
rrectOutline(54, 38, 916, 948, 50, 6, INK);

// ---------- downsample + PNG encode (hand-rolled, zlib only) ----------
const out = new Uint8Array(W * H * 3);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const di = (y * W + x) * 3;
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let dy = 0; dy < SS; dy++)
        for (let dx = 0; dx < SS; dx++)
          sum += px[((y * SS + dy) * SW + x * SS + dx) * 3 + c];
      out[di + c] = Math.round(sum / (SS * SS));
    }
  }
}
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, data.length);
  const body = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i);
  body.set(data, 4);
  const crc = new Uint8Array(4);
  new DataView(crc.buffer).setUint32(0, crc32(body));
  const all = new Uint8Array(4 + body.length + 4);
  all.set(len, 0);
  all.set(body, 4);
  all.set(crc, 4 + body.length);
  return all;
}
// Paeth-filtered scanlines for a small file
const raw = new Uint8Array(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  const ro = y * (1 + W * 3);
  raw[ro] = 4;
  for (let i = 0; i < W * 3; i++) {
    const a = i >= 3 ? out[y * W * 3 + i - 3] : 0;
    const b = y > 0 ? out[(y - 1) * W * 3 + i] : 0;
    const c = y > 0 && i >= 3 ? out[(y - 1) * W * 3 + i - 3] : 0;
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    raw[ro + 1 + i] = (out[y * W * 3 + i] - pred) & 0xff;
  }
}
const ihdr = new Uint8Array(13);
const dv = new DataView(ihdr.buffer);
dv.setUint32(0, W);
dv.setUint32(4, H);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // truecolour RGB
const pngParts = [
  new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", new Uint8Array(0)),
];
const png = new Uint8Array(pngParts.reduce((n, p) => n + p.length, 0));
let off = 0;
for (const p of pngParts) {
  png.set(p, off);
  off += p.length;
}

const target = process.env.OUTPUT ?? "/output/entry.png";
try {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, png);
  console.log(`wrote ${target} (${png.length} bytes, ${W}x${H})`);
} catch {
  writeFileSync("entry.png", png);
  console.log(`wrote entry.png (${png.length} bytes, ${W}x${H})`);
}
