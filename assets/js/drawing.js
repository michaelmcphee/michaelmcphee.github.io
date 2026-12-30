/* Engineering drawing on a canvas: a tilting parallel projection, dimension lines, hatching, buildings and the drone.
   World axes are in metres: x to the right, y away from the viewer, z up. */

import { ROTORS, HOVER, rotation } from "./flight.js";

export const INK = "#15191C", PAPER = "#F4F6F5", MARK = "#E5480D", GREY = "#5A646B", FAINT = "#AEBABA";
export const FONT = 'Gidole, "DIN Alternate", Bahnschrift, sans-serif';
const WHITE = "#FFFFFF", SHADE = "#DDE4E2";

/* Parallel projection. Elevation 90 degrees is a plan view, lower values show the sides of things. */
export class Camera {
  constructor(azimuth = 0, elevation = Math.PI / 2, scale = 1, ox = 0, oy = 0) {
    Object.assign(this, { scale, ox, oy });
    this.turn(azimuth, elevation);
  }
  turn(azimuth, elevation) {
    this.c = Math.cos(azimuth);
    this.s = Math.sin(azimuth);
    this.up = Math.sin(elevation);
    this.side = Math.cos(elevation);
    return this;
  }
  at(x, y, z = 0) {
    return [this.ox + this.scale * (x * this.c + y * this.s), this.oy - this.scale * ((y * this.c - x * this.s) * this.up + z * this.side)];
  }
  /* The point on the floor under a pixel. */
  floor(px, py) {
    const X = (px - this.ox) / this.scale, Y = (this.oy - py) / this.scale / this.up;
    return [X * this.c - Y * this.s, X * this.s + Y * this.c];
  }
  /* Larger is closer to the viewer. */
  near(x, y, z) { return z * this.up - (y * this.c - x * this.s) * this.side; }
  /* Scale and centre so that these world points fill a rectangle of the canvas. */
  fit(points, [x0, y0, x1, y1]) {
    this.scale = 1; this.ox = 0; this.oy = 0;
    const p = points.map(q => this.at(...q)), xs = p.map(q => q[0]), ys = p.map(q => q[1]);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    this.scale = Math.min((x1 - x0) / w, (y1 - y0) / h);
    this.ox = (x0 + x1) / 2 - this.scale * (Math.max(...xs) + Math.min(...xs)) / 2;
    this.oy = (y0 + y1) / 2 - this.scale * (Math.max(...ys) + Math.min(...ys)) / 2;
    return this;
  }
}

/* ---------- Lines ---------- */

export function trace(g, points, close = false) {
  g.beginPath();
  points.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
  if (close) g.closePath();
}
export function line(g, points, { color = INK, width = 1, dash = [], close = false } = {}) {
  trace(g, points, close);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.setLineDash(dash);
  g.stroke();
  g.setLineDash([]);
}
export function shape(g, points, fill, width = 1, color = INK) {
  trace(g, points, true);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (width) { g.strokeStyle = color; g.lineWidth = width; g.stroke(); }
}

/* A label. halo is the colour of a soft edge that keeps it readable on top of lines. */
export function write(g, text, x, y, { size = 17, color = INK, align = "left", halo = null } = {}) {
  g.font = `${size}px ${FONT}`;
  g.textAlign = align;
  if (halo) { g.lineJoin = "round"; g.lineWidth = 5; g.strokeStyle = halo; g.strokeText(text, x, y); }
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/* Filled arrowhead at the end of a to b. */
export function arrowhead(g, a, b, size = 9, color = INK) {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]), w = 0.17;
  g.beginPath();
  g.moveTo(b[0], b[1]);
  g.lineTo(b[0] - size * Math.cos(t - w), b[1] - size * Math.sin(t - w));
  g.lineTo(b[0] - size * Math.cos(t + w), b[1] - size * Math.sin(t + w));
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

/* Dimension line between two floor points, moved sideways by out. The number lies on the floor too. */
export function dimension(g, cam, a, b, out, text, { size = 15, color = INK, grow = 1 } = {}) {
  const A = [a[0] + out[0], a[1] + out[1]], B = [b[0] + out[0], b[1] + out[1]], over = 1.18, gap = 0.18;
  for (const [p] of [[a], [b]]) line(g, [cam.at(p[0] + out[0] * gap, p[1] + out[1] * gap), cam.at(p[0] + out[0] * over, p[1] + out[1] * over)], { color, width: 0.75 });
  const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], from = [0, 1].map(i => mid[i] + (A[i] - mid[i]) * grow), to = [0, 1].map(i => mid[i] + (B[i] - mid[i]) * grow);
  const p = cam.at(...from), q = cam.at(...to);
  line(g, [p, q], { color, width: 0.75 });
  if (grow < 0.98) return;
  arrowhead(g, q, p, 10, color);
  arrowhead(g, p, q, 10, color);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]), e = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const o = cam.at(0, 0), u = cam.at(...e), v = cam.at(e[1], -e[0]), k = 1 / cam.scale;
  g.save();
  const m = cam.at(...mid);
  g.transform((u[0] - o[0]) * k, (u[1] - o[1]) * k, (v[0] - o[0]) * k, (v[1] - o[1]) * k, m[0], m[1]);
  write(g, text, 0, -6, { size, color, align: "center" });
  g.restore();
}

/* Parallel lines at 45 degrees over a rectangle of floor. */
export function hatch([w, h], step = 0.034) {
  const lines = [];
  for (let c = step; c < w + h; c += step) lines.push([[Math.max(0, c - h), Math.min(c, h)], [Math.min(c, w), Math.max(0, c - w)]]);
  return lines;
}

/* ---------- Buildings ---------- */

/* Corners of a box seen on the page: the outline of everything it covers. */
export function silhouette(cam, [x, y, w, d], h) {
  const p = (i, j, z) => cam.at(x + i * w, y + j * d, z);
  return cam.s < 0
    ? [p(0, 1, h), p(1, 1, h), p(1, 0, h), p(1, 0, 0), p(0, 0, 0), p(0, 1, 0)]
    : [p(0, 1, h), p(1, 1, h), p(1, 0, h), p(1, 0, 0), p(0, 0, 0), p(0, 0, h)];
}

export function building(g, cam, [x, y, w, d], h, { ink = 1 } = {}) {
  const p = (i, j, z) => cam.at(x + i * w, y + j * d, z), top = [p(0, 0, h), p(1, 0, h), p(1, 1, h), p(0, 1, h)];
  if (h > 1e-3 && cam.side > 1e-3) {
    if (cam.s < 0) shape(g, [p(0, 0, 0), p(0, 1, 0), p(0, 1, h), p(0, 0, h)], SHADE, 1.4);
    shape(g, [p(0, 0, 0), p(1, 0, 0), p(1, 0, h), p(0, 0, h)], WHITE, 0);
    g.globalAlpha = ink;
    const n = Math.round(w / 0.022);                    // upright shading lines
    g.beginPath();
    for (let i = 1; i < n; i++) { const a = p(i / n, 0, 0), b = p(i / n, 0, h); g.moveTo(...a); g.lineTo(...b); }
    g.strokeStyle = FAINT;
    g.lineWidth = 0.8;
    g.stroke();
    g.globalAlpha = 1;
    shape(g, [p(0, 0, 0), p(1, 0, 0), p(1, 0, h), p(0, 0, h)], null, 1.4);
  }
  shape(g, top, WHITE, 1.4);
}

/* ---------- The drone, from the sizes in its parts list (mm) ---------- */

const RING = Array.from({ length: 28 }, (_, i) => [Math.cos(i / 14 * Math.PI), Math.sin(i / 14 * Math.PI)]);
const PROP_R = 37.5, PROP_Z = 21;
const corner = ROTORS.map(([x, y]) => [Math.sign(x) * 40, Math.sign(y) * 40]);

/* Every visible face of a solid box, as [normal, corners], in body axes. */
function faces([cx, cy, cz], [w, d, h]) {
  const v = (i, j, k) => [cx + i * w / 2, cy + j * d / 2, cz + k * h / 2];
  return [
    [[0, 0, 1], [v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)]],
    [[0, 0, -1], [v(-1, -1, -1), v(1, -1, -1), v(1, 1, -1), v(-1, 1, -1)]],
    [[1, 0, 0], [v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1)]],
    [[-1, 0, 0], [v(-1, -1, -1), v(-1, 1, -1), v(-1, 1, 1), v(-1, -1, 1)]],
    [[0, 1, 0], [v(-1, 1, -1), v(1, 1, -1), v(1, 1, 1), v(-1, 1, 1)]],
    [[0, -1, 0], [v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), v(-1, -1, 1)]],
  ];
}
const BATTERY = faces([0, 0, -5.1], [18, 58, 6.2]), SENSOR = faces([-19, 0, -5.3], [16, 21.6, 6.5]);
const ANTENNA = faces([30, 0, -1], [8, 30, 1]), BOARD = faces([0, 0, 4.5], [50, 50, 1]);
const SOCKETS = [faces([0, 7.6, 10.5], [18, 2.5, 11]), faces([0, -7.6, 10.5], [18, 2.5, 11])], CHIP = faces([0, 0, 18.1], [21, 17.8, 4.2]);
const ARMS = corner.map(([x, y]) => { const a = Math.atan2(y, x), n = [-Math.sin(a) * 3, Math.cos(a) * 3]; return [[n[0], n[1]], [x + n[0], y + n[1]], [x - n[0], y - n[1]], [-n[0], -n[1]]]; });

/* pose: {pos, quat, motors}. spin: propeller angles. ghost: hidden lines only, for when something is in front. */
export function drone(g, cam, pose, { spin = [0, 0, 0, 0], ghost = false, width = 1, thrust = 0 } = {}) {
  const R = rotation(pose.quat), [px, py, pz] = pose.pos;
  const at = (x, y, z) => { x /= 1000; y /= 1000; z /= 1000; return cam.at(px + R[0][0] * x + R[0][1] * y + R[0][2] * z, py + R[1][0] * x + R[1][1] * y + R[1][2] * z, pz + R[2][0] * x + R[2][1] * y + R[2][2] * z); };
  const near = (x, y, z) => cam.near(R[0][0] * x + R[0][1] * y + R[0][2] * z, R[1][0] * x + R[1][1] * y + R[1][2] * z, R[2][0] * x + R[2][1] * y + R[2][2] * z);
  const ring = (x, y, z, r) => RING.map(([c, s]) => at(x + r * c, y + r * s, z));

  if (ghost) {
    for (const [x, y] of corner) line(g, ring(x, y, PROP_Z, PROP_R), { close: true, width: 0.9, dash: [3, 3] });
    line(g, [at(corner[0][0], corner[0][1], 0), at(corner[2][0], corner[2][1], 0)], { width: 0.9, dash: [3, 3] });
    line(g, [at(corner[1][0], corner[1][1], 0), at(corner[3][0], corner[3][1], 0)], { width: 0.9, dash: [3, 3] });
    return;
  }

  const solid = (f, fill) => { for (const [n, c] of f) if (near(...n) > 0) shape(g, c.map(p => at(...p)), fill, width); };
  const post = (x, y, z0, z1, r, fill) => {              // upright cylinder: sides first, then its top
    const a = ring(x, y, z0, r), b = ring(x, y, z1, r), d = [at(x, y, z1)[0] - at(x, y, z0)[0], at(x, y, z1)[1] - at(x, y, z0)[1]];
    let lo = 0, hi = 0, m = -Infinity, k = Infinity;
    a.forEach((p, i) => { const s = p[0] * -d[1] + p[1] * d[0]; if (s > m) { m = s; hi = i; } if (s < k) { k = s; lo = i; } });
    const half = []; for (let i = hi; i !== lo; i = (i + 1) % 28) half.push(i); half.push(lo);
    const other = []; for (let i = lo; i !== hi; i = (i + 1) % 28) other.push(i); other.push(hi);
    const low = q => q.reduce((s, i) => s + a[i][0] * d[0] + a[i][1] * d[1], 0) / q.length, base = low(half) < low(other) ? half : other;
    shape(g, [...base.map(i => a[i]), ...[...base].reverse().map(i => b[i])], fill, width);
    shape(g, b, fill, width);
  };

  solid(BATTERY, WHITE);
  solid(SENSOR, WHITE);
  solid(ANTENNA, WHITE);
  for (const a of ARMS) shape(g, a.map(([x, y]) => at(x, y, 0)), WHITE, width);
  const stack = () => { solid(BOARD, WHITE); SOCKETS.forEach(s => solid(s, INK)); solid(CHIP, INK); };
  const parts = [[near(0, 0, 8), stack], ...corner.map(([x, y]) => [near(x, y, 8), () => { post(x, y, -12, 14, 5.8, WHITE); post(x, y, 14, 18, 4.2, SHADE); }])];
  parts.sort((a, b) => a[0] - b[0]).forEach(p => p[1]());

  corner.map((c, i) => [near(c[0], c[1], PROP_Z), c, i]).sort((a, b) => a[0] - b[0]).forEach(([, [x, y], i]) => {
    const front = x > 0;
    g.globalAlpha = 0.3;
    shape(g, ring(x, y, PROP_Z, PROP_R), WHITE, 0);
    g.globalAlpha = 1;
    line(g, ring(x, y, PROP_Z, PROP_R), { close: true, width: width * 1.25, color: front ? MARK : INK });
    const c = Math.cos(spin[i]), s = Math.sin(spin[i]), blade = [];
    for (const [u, v] of [[-37, 0], [-26, 3.6], [-6, 1.6], [6, -1.6], [26, -3.6], [37, 0], [26, 1.2], [6, 1.6], [-6, -1.6], [-26, -1.2]]) blade.push(at(x + u * c - v * s, y + u * s + v * c, PROP_Z));
    shape(g, blade, front ? MARK : INK, 0);
  });

  if (thrust) corner.forEach(([x, y], i) => {
    const a = at(x, y, PROP_Z), b = at(x, y, PROP_Z + thrust * pose.motors[i] / HOVER);
    line(g, [a, b], { color: MARK, width: 2 });
    arrowhead(g, a, b, 11, MARK);
  });
}
