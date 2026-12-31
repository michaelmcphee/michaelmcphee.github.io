/* Plots and plans of recorded data. data-plot="plots.json#name" says what to draw:
     a plan has the same scale both ways, in metres, and sizes like any other drawing;
     a plot has two axes, and shows the values under the pointer. */

import { SHEET, INK, SOFT, FAINT, MARK, NUMBER, CENTRE, line, circle, write, level, upright, target, arrowhead } from "./drawing.js";
import { sharpen, near } from "./stage.js";

const COLOR = { mark: MARK, soft: SOFT, ink: INK }, LABEL = { mark: NUMBER, soft: SOFT, ink: INK };
const text = v => String(v).replace("-", "−");
const files = {}, load = file => files[file] ??= fetch(file).then(r => r.json());

async function mount(root) {
  const [file, name] = root.dataset.plot.split("#"), p = (await load(file))[name], canvas = root.querySelector("canvas"), g = canvas.getContext("2d");
  const series = p.series.map(s => ({ ...s, points: Array.from({ length: s.points.length / 2 }, (_, i) => [s.points[2 * i], s.points[2 * i + 1]]) }));
  let W = 0, H = 0, hover = null;

  function curves(at, small) {
    for (const s of series) {
      if (s.dots) for (const q of s.points) circle(g, at(q), small ? 3.5 : 4.5, { fill: SHEET, color: INK, width: 1.4 });
      else line(g, s.points.map(at), { color: COLOR[s.color] || INK, width: s.width || (s.color === "mark" ? 2.2 : 1.4), dash: s.dash ? CENTRE : [] });
      if (s.name && s.at) write(g, s.name, ...at(s.at), { size: small ? 16 : 18, color: LABEL[s.color] || INK, halo: SHEET });
    }
  }

  function plan() {
    const [x0, y0, x1, y1] = p.plan, k = Math.min(W / (x1 - x0), H / (y1 - y0)), small = W < 460, size = small ? 15 : 18;
    const left = (W - k * (x1 - x0)) / 2, top = (H - k * (y1 - y0)) / 2, at = ([x, y]) => [left + (x - x0) * k, top + (y1 - y) * k];
    curves(at, small);
    for (const [kind, ...m] of p.marks) {
      if (kind === "level") level(g, at([m[0], m[1]]), at([m[2], m[3]]), at([0, m[4]])[1], m[5], { size });
      if (kind === "upright") upright(g, at([m[0], m[1]]), at([m[2], m[3]]), at([m[4], 0])[0], m[5], { size });
      if (kind === "text") write(g, m[2], ...at(m), { size: size + 1 });
      if (kind === "start") { circle(g, at(m), 4, { fill: INK, width: 0 }); write(g, m[2], at(m)[0] + 12, at(m)[1] - 9, { size }); }
      if (kind === "goal") { target(g, at(m), { r: 10 }); write(g, m[2], at(m)[0] - 20, at(m)[1] + 6, { size, align: "right" }); }
      if (kind === "robot") {                                // its two wheels and the axle, with an arrow to the front
        const [x, y, a] = m, c = Math.cos(a), s = Math.sin(a), body = (u, v) => at([x + u * c - v * s, y + u * s + v * c]);
        line(g, [body(0, -0.2), body(0, 0.2)], { width: 1.4 });
        for (const v of [-0.2, 0.2]) { g.fillStyle = SHEET; line(g, [body(-0.0415, v - 0.016), body(0.0415, v - 0.016), body(0.0415, v + 0.016), body(-0.0415, v + 0.016)], { width: 1.4, close: true }); }
        line(g, [body(0, 0), body(0.1, 0)], { width: 1.4 }); arrowhead(g, body(0, 0), body(0.13, 0), 11);
      }
    }
    const named = series.filter(s => s.name && !s.at);
    named.forEach((s, i) => {
      const [x, y] = at(p.legend), row = y + i * (size + 9), w = small ? 34 : 48;
      line(g, [[x, row], [x + w, row]], { color: COLOR[s.color] || INK, width: s.color === "mark" ? 2.4 : 1.4, dash: s.dash ? CENTRE : [] });
      write(g, s.name, x + w + 10, row, { size, middle: true });
    });
  }

  function plot() {
    const small = W < 520, size = 15, y = { low: 0, ...p.y }, x = { low: 0, ...p.x }, x0 = 44, x1 = W - 10, top = 44, base = H - (x.label ? 56 : 34);
    const at = ([u, v]) => [x0 + (u - x.low) / (x.to - x.low) * (x1 - x0), base - (v - y.low) / (y.to - y.low) * (base - top)];
    write(g, p.title, 0, 18, { size: small ? 16 : 18 });
    for (let v = y.low; v <= y.to + 1e-9; v += y.step) {
      const r = at([0, v])[1], zero = Math.abs(v) < 1e-9;
      line(g, [[x0, r], [x1, r]], { width: zero ? 1.3 : 1, color: zero ? INK : FAINT });
      write(g, text(+v.toFixed(2)), x0 - 9, r + 5, { size, align: "right", color: SOFT });
    }
    for (let u = x.low; u <= x.to + 1e-9; u += x.step) {
      const last = u + x.step > x.to + 1e-9;
      write(g, text(u) + (last && x.unit ? ` ${x.unit}` : ""), at([u, 0])[0], base + 24, { size, align: last ? "right" : "center", color: SOFT });
    }
    if (x.label) write(g, x.label, (x0 + x1) / 2, base + 48, { size: small ? 15 : 17, align: "center" });
    curves(at, small);
    if (!hover) return;

    const steady = series.filter(s => !s.dots && s.points.length > 2), dots = series.find(s => s.dots), said = [];
    if (dots) {                                              // the nearest reading
      const near = dots.points.map(q => [q, at(q)]).sort((a, b) => Math.hypot(a[1][0] - hover[0], a[1][1] - hover[1]) - Math.hypot(b[1][0] - hover[0], b[1][1] - hover[1]))[0];
      circle(g, near[1], 6, { fill: MARK, color: SHEET, width: 2 });
      said.push([`${text(near[0][0])}: ${near[0][1].toFixed(1)} ${p.read[1]}`, INK]);
    } else if (hover[0] >= x0 && hover[0] <= x1) {           // every curve at this moment
      const u = x.low + (hover[0] - x0) / (x1 - x0) * (x.to - x.low), px = hover[0];
      line(g, [[px, top], [px, base]], { width: 0.8, color: SOFT });
      said.push([`${u.toFixed(1)} ${p.read[0]}`, INK]);
      for (const s of steady) {
        const q = s.points.reduce((a, b) => Math.abs(b[0] - u) < Math.abs(a[0] - u) ? b : a);
        circle(g, at(q), 5, { fill: COLOR[s.color] || INK, color: SHEET, width: 2 });
        said.push([`${s.name} ${text(q[1].toFixed(2))} ${p.read[1]}`, LABEL[s.color] || INK]);
      }
    }
    const right = hover[0] > W * 0.55, x2 = hover[0] + (right ? -14 : 14);
    said.forEach(([t, color], i) => write(g, t, x2, base - 12 - (said.length - 1 - i) * 22, { size: 17, color, align: right ? "right" : "left", halo: SHEET }));
  }

  function draw() { if (W) { g.clearRect(0, 0, W, H); if (p.plan) plan(); else plot(); } }
  if (!p.plan) {
    canvas.addEventListener("pointermove", e => { const b = canvas.getBoundingClientRect(); hover = [e.clientX - b.left, e.clientY - b.top]; draw(); });
    canvas.addEventListener("pointerleave", () => { hover = null; draw(); });
  }
  new ResizeObserver(() => { [W, H] = sharpen(canvas, g); draw(); }).observe(canvas);
  document.fonts?.load("18px Gidole").then(draw);
  root.scene = { draw };
}

for (const root of document.querySelectorAll("[data-plot]")) near(root, () => mount(root));
