/* Colours and pen strokes for every drawing on the site. All canvases take their colours from here, the pages from style.css.
   Drafting rules: thin lines for sizes, long and short dashes for centre lines, numbers upright in a gap of their line. */

export const SHEET = "#0F2E4A", INK = "#E9F1F6", SOFT = "#9FB6C6", FAINT = "#46647C";     // the paper, lines and text, labels, thin lines
export const MARK = "#FF6A2B", NUMBER = "#FF8A55", NAVY = "#0B2238";                       // orange, orange for small text, text on orange
export const DEEP = "#06121D", WALL = "#0A2136", SEEN = "#1C4868", HATCH = "#47667F";      // outline of solid parts, sides of buildings, what the drone sees, hatching
export const FONT = 'Gidole, "DIN Alternate", Bahnschrift, sans-serif';
export const CENTRE = [16, 4, 3, 4], PHANTOM = [14, 4, 3, 4, 3, 4];                        // dash patterns

/* Parallel projection. Elevation 90 degrees is a plan view, lower values show the sides of things. Metres, z up. */
export class Camera {
  constructor(azimuth = 0, elevation = Math.PI / 2, scale = 1, ox = 0, oy = 0) {
    Object.assign(this, { scale, ox, oy });
    this.turn(azimuth, elevation);
  }
  turn(azimuth, elevation) {
    Object.assign(this, { azimuth, elevation, c: Math.cos(azimuth), s: Math.sin(azimuth), up: Math.sin(elevation), side: Math.cos(elevation) });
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

/* ---------- Lines and text ---------- */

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
export function circle(g, [x, y], r, { fill = null, color = INK, width = 1, dash = [] } = {}) {
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (width) { g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash); g.stroke(); g.setLineDash([]); }
}

/* A label on its baseline, or centred on y with middle. halo is the colour of a soft edge that keeps it readable on top of lines. */
export function write(g, text, x, y, { size = 17, color = INK, align = "left", halo = null, middle = false } = {}) {
  g.font = `${size}px ${FONT}`;
  g.textAlign = align;
  if (middle) y += size * 0.34;
  if (halo) { g.lineJoin = "round"; g.lineWidth = 6; g.strokeStyle = halo; g.strokeText(text, x, y); }
  g.fillStyle = color;
  g.fillText(text, x, y);
}
export function widthOf(g, text, size = 17) { g.font = `${size}px ${FONT}`; return g.measureText(text).width; }

/* Filled arrowhead at the end of a to b. */
export function arrowhead(g, a, b, size = 11, color = INK) {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]), w = 0.17;
  trace(g, [b, [b[0] - size * Math.cos(t - w), b[1] - size * Math.sin(t - w)], [b[0] - size * Math.cos(t + w), b[1] - size * Math.sin(t + w)]], true);
  g.fillStyle = color;
  g.fill();
}

/* Parallel lines at 45 degrees inside a rectangle: not allowed here. */
export function hatched(g, x, y, w, h, { step = 7, color = INK, width = 0.8 } = {}) {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.beginPath();
  for (let c = x - h; c < x + w; c += step) { g.moveTo(c, y + h); g.lineTo(c + h, y); }
  g.strokeStyle = color; g.lineWidth = width; g.stroke();
  g.restore();
}

/* A value in a box, next to the point it belongs to. */
export function tag(g, text, x, y, { size = 18, left = false, fill = SHEET, color = INK, border = INK } = {}) {
  const w = widthOf(g, text, size) + 18, h = size + 11, x0 = left ? x - w : x;
  g.fillStyle = fill; g.fillRect(x0, y - h / 2, w, h);
  if (border) { g.strokeStyle = border; g.lineWidth = 1; g.strokeRect(x0, y - h / 2, w, h); }
  write(g, text, x0 + 9, y, { size, color, middle: true });
  return w;
}

/* ---------- Sizes, in page pixels ---------- */

/* Size between two points, on a line at height y (level) or at x (upright). The extension lines leave a small gap at the part. */
export function level(g, a, b, y, text, { size = 17, color = INK } = {}) {
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], m = (x0 + x1) / 2, half = widthOf(g, text, size) / 2 + 7;
  for (const p of [a, b]) { const d = Math.sign(y - p[1]) || 1; line(g, [[p[0], p[1] + 5 * d], [p[0], y + 6 * d]], { width: 0.9, color }); }
  if (x1 - x0 > 2 * half + 26) {
    line(g, [[x0, y], [m - half, y]], { width: 0.9, color }); line(g, [[m + half, y], [x1, y]], { width: 0.9, color });
    arrowhead(g, [m, y], [x0, y], 11, color); arrowhead(g, [m, y], [x1, y], 11, color);
    write(g, text, m, y, { size, color, align: "center", middle: true });
  } else {                                                   // too narrow: arrows from outside, number beside them
    line(g, [[x0 - 22, y], [x0, y]], { width: 0.9, color }); line(g, [[x1, y], [x1 + 22, y]], { width: 0.9, color });
    arrowhead(g, [x0 - 22, y], [x0, y], 11, color); arrowhead(g, [x1 + 22, y], [x1, y], 11, color);
    write(g, text, x1 + 28, y, { size, color, middle: true });
  }
}
export function upright(g, a, b, x, text, { size = 17, color = INK } = {}) {
  const [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])], m = (y0 + y1) / 2;
  for (const p of [a, b]) { const d = Math.sign(x - p[0]) || 1; line(g, [[p[0] + 5 * d, p[1]], [x + 6 * d, p[1]]], { width: 0.9, color }); }
  if (y1 - y0 > size + 34) {
    line(g, [[x, y0], [x, m - size * 0.75]], { width: 0.9, color }); line(g, [[x, m + size * 0.75], [x, y1]], { width: 0.9, color });
    arrowhead(g, [x, m], [x, y0], 11, color); arrowhead(g, [x, m], [x, y1], 11, color);
    write(g, text, x, m, { size, color, align: "center", middle: true });
  } else {
    line(g, [[x, y0 - 22], [x, y0]], { width: 0.9, color }); line(g, [[x, y1], [x, y1 + 22]], { width: 0.9, color });
    arrowhead(g, [x, y0 - 22], [x, y0], 11, color); arrowhead(g, [x, y1 + 22], [x, y1], 11, color);
    write(g, text, x + (x >= a[0] ? 10 : -10), m, { size, color, align: x >= a[0] ? "left" : "right", middle: true });
  }
}

/* A note with a line to the feature it describes: arrow at `to`, elbow, then a short shelf under the text. */
export function leader(g, to, elbow, text, { size = 17, color = INK } = {}) {
  const w = widthOf(g, text, size) + 8, way = elbow[0] < to[0] ? -1 : 1, end = [elbow[0] + way * w, elbow[1]];
  line(g, [to, elbow, end], { width: 0.9, color });
  arrowhead(g, elbow, to, 11, color);
  write(g, text, (elbow[0] + end[0]) / 2, elbow[1] - 6, { size, color, align: "center" });
}

/* Part number in a circle, with a line to a dot on the part. */
export function balloon(g, number, at, part, { r = 14, lit = false, fill = SHEET } = {}) {
  const color = lit ? MARK : INK, d = Math.hypot(part[0] - at[0], part[1] - at[1]) || 1;
  line(g, [[at[0] + (part[0] - at[0]) / d * r, at[1] + (part[1] - at[1]) / d * r], part], { width: 0.9, color });
  circle(g, part, 2.5, { fill: color, width: 0 });
  circle(g, at, r, { fill: lit ? MARK : fill, color, width: 1.2 });
  write(g, String(number), ...at, { align: "center", middle: true, color: lit ? NAVY : INK });
}

/* The target: a circle with four short lines, like the mark of a hole on a plan. halo is the colour of an edge that sets it off from what is behind it. */
export function target(g, [x, y], { r = 15, width = 2, dash = [], halo = null, open = 0 } = {}) {      // open: from 0 to 1, how much of the cross is taken out of the middle
  const from = r * 0.33 + (r * 0.67 - 4) * open, to = r * 1.66 + (8 - r * 0.66) * open;
  const cross = pen => { for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) line(g, [[x + u * from, y + v * from], [x + u * to, y + v * to]], pen); };
  if (halo) { circle(g, [x, y], r, { color: halo, width: width + 5 }); cross({ color: halo, width: 6 }); }
  circle(g, [x, y], r, { color: MARK, width, dash });
  cross({ color: MARK, width: 1.2 });
}

/* A fill of thin parallel lines, for shapes that are cut through. */
export function hatchFill(g, { step = 7, color = INK, width = 0.9, ground = SHEET } = {}) {
  const dpr = g.getTransform().a, n = Math.round(step * dpr), tile = document.createElement("canvas"), t = tile.getContext("2d");
  tile.width = tile.height = n;
  t.fillStyle = ground; t.fillRect(0, 0, n, n);
  t.strokeStyle = color; t.lineWidth = width * dpr;
  t.beginPath();
  for (const o of [-n, 0, n]) { t.moveTo(o - 2, n + 2); t.lineTo(o + n + 2, -2); }
  t.stroke();
  const fill = g.createPattern(tile, "repeat");
  fill.setTransform(new DOMMatrix().scale(1 / dpr));
  return fill;
}
