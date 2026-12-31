/* The drone on a figure eight in gusty wind, with sensor noise, delay, and uneven motors. Visitors can push it. */

import { Camera, SHEET, INK, SOFT, FAINT, MARK, CENTRE, line, write, circle, arrowhead } from "./drawing.js";
import { RealisticDrone, Wind, figureEight, EIGHT, DT } from "./flight.js";
import { loadDrone, Craft } from "./craft.js";
import { Board, light, angles } from "./model.js";
import { stage, sharpen, calm, near, TICK } from "./stage.js";

const RAD = Math.PI / 180, BASE = 0.7;
const PUSH = 0.35, PUSH_TIME = 0.1;                      // N and s: the push in the project's benchmark
const SHOWN = 10, TOP = 0.15, BACK = 0.05;               // seconds and metres on the plot, and "back on the path"
const LAP = Array.from({ length: 241 }, (_, i) => EIGHT.centre.map((c, j) => c + EIGHT.size[j] * Math.sin(EIGHT.cycles[j] * i / 120 * Math.PI)));

function mount(root, model) {
  const { T } = model, field = root.querySelector(".field"), [under, solid, over] = field.querySelectorAll("canvas"), g = under.getContext("2d"), h = over.getContext("2d");
  const button = root.querySelector("[data-push]"), result = root.querySelector("[data-result]"), board = new Board(T, solid), craft = new Craft(model, { edge: 0.35 }), scene = light(T, new T.Scene().add(craft.group), 0.95, 0.35);
  const body = new RealisticDrone(EIGHT.centre), wind = new Wind();
  let W = 0, H = 0, small = false, cam, plot, lens, clock = 0, air = [0, 0, 0], before = null, reading = 0, ticks = 0, hover = null;
  let push = null;                                       // {at, dir, peak, back}
  const trail = [], errors = [];

  const off = () => { const { pos } = figureEight(clock); return Math.hypot(...pos.map((v, i) => v - body.pos[i])); };

  function step() {
    before = { pos: body.pos.slice(), quat: body.quat.slice(), target: figureEight(clock).pos };
    for (let left = TICK; left > DT / 2; left -= DT) {
      const pushed = push && clock - push.at < PUSH_TIME ? push.dir.map(v => v * PUSH) : undefined;
      air = wind.step();
      body.step(figureEight(clock), air, pushed);
      clock += DT;
    }
    const e = off();
    errors.push(e);
    if (errors.length > SHOWN / TICK + 1) errors.shift();
    trail.push(body.pos.slice());
    if (trail.length > 90) trail.shift();
    craft.spin(body.motors);
    if (++ticks % 12 === 0) reading = e;
    if (push && !push.done) {
      const since = clock - push.at;
      push.peak = Math.max(push.peak, e);
      if (e > BACK) push.back = since;
      if (since > 2.5) {
        push.done = true;
        result.textContent = `Your push moved it ${(push.peak * 100).toFixed(0)} cm off its path. ${push.back ? `It was back within 5 cm after ${push.back.toFixed(1)} s.` : ""}`;
      }
    }
  }

  function shove(dir) {
    if (push && clock - push.at < 0.4) return;
    push = { at: clock, dir, peak: 0, back: 0, done: false };
    result.textContent = "";
    loop.play();
  }
  button.addEventListener("click", () => { const a = Math.random() * 2 * Math.PI; shove([Math.cos(a), Math.sin(a), 0]); });
  field.addEventListener("click", e => {                 // away from the pointer, level with the floor
    const box = field.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    if (y > plot.y0 - 30) return;
    const a = cam.floor(x, y), b = cam.floor(...cam.at(...body.pos)), d = [b[0] - a[0], b[1] - a[1]], n = Math.hypot(...d) || 1;
    shove([d[0] / n, d[1] / n, 0]);
  });
  field.addEventListener("pointermove", e => { hover = e.clientX - field.getBoundingClientRect().left; });
  field.addEventListener("pointerleave", () => { hover = null; });

  function layout(w, t) {
    W = w; H = t; small = W < 620;
    plot = { x0: 52, x1: W - (small ? 64 : 84), y0: H - (small ? 104 : 124), y1: H - 22 };
    const azimuth = (small ? -48 : -24) * RAD, r = small ? 60 : Math.min(118, W * 0.12), edge = small ? 14 : 26;
    cam = new Camera(azimuth, (small ? 40 : 34) * RAD).fit([...LAP, ...LAP.map(p => [p[0], p[1], BASE])], [W * (small ? 0.07 : 0.17), small ? 54 : 40, W * (small ? 0.94 : 0.95), plot.y0 - (small ? 56 : 62)]);
    lens = { r, x: r + edge, y: r + edge, scale: 2 * r * 0.66 / 155 };
    board.resize(W, H);
    sharpen(under, g, W, H); sharpen(over, h, W, H);
  }

  function draw(k) {
    const mixed = (a, b) => a.map((v, i) => v + (b[i] - v) * k), now = before ? { pos: mixed(before.pos, body.pos), quat: mixed(before.quat, body.quat) } : body;
    const target = before ? mixed(before.target, figureEight(clock).pos) : figureEight(clock).pos;

    // Behind the drone: the path, held up over its own footprint, and where the drone has been
    g.clearRect(0, 0, W, H);
    line(g, LAP.map(p => cam.at(p[0], p[1], BASE)), { color: FAINT });
    g.beginPath();
    for (let i = 0; i < 240; i += 4) { g.moveTo(...cam.at(LAP[i][0], LAP[i][1], BASE)); g.lineTo(...cam.at(...LAP[i])); }
    g.strokeStyle = FAINT; g.lineWidth = 0.7; g.stroke();
    line(g, LAP.map(p => cam.at(...p)), { width: 1.2, dash: CENTRE });
    const tail = trail.map(p => cam.at(...p)), n = tail.length / 3;
    [0.2, 0.5, 0.9].forEach((alpha, i) => { g.globalAlpha = alpha; line(g, tail.slice(Math.floor(i * n), Math.ceil((i + 1) * n) + 1), { color: MARK, width: 1.8 }); });
    g.globalAlpha = 1;

    // The drone, once on its path and once close up
    const mm = now.pos.map(v => v * 1000), at = cam.at(...now.pos), look = angles(cam.azimuth, cam.elevation), size = 230 * cam.scale / 1000, { x, y, r } = lens;
    craft.place(mm, now.quat);
    board.clear();
    board.view(scene, { at, box: [size, size], ...look, scale: cam.scale / 1000, centre: mm });
    board.view(scene, { at: [x, y], box: [2 * r, 2 * r], ...angles(cam.azimuth, 30 * RAD), scale: lens.scale, centre: [mm[0], mm[1], mm[2] + 4] });

    h.clearRect(0, 0, W, H);
    circle(h, cam.at(...target), 4.5, { fill: MARK, color: SHEET, width: 1.5 });
    if (push && clock - push.at < 0.7) {
      const away = d => cam.at(...now.pos.map((v, i) => v - push.dir[i] * d)), a = away(0.34), b = away(0.1);
      line(h, [a, b], { color: MARK, width: 4 });
      arrowhead(h, a, b, 20, MARK);
      if (!small) write(h, "0.035 N s", at[0], at[1] - cam.scale * 0.13, { align: "center", halo: SHEET });
    }

    // Detail A: it leans into the wind
    h.beginPath(); h.rect(x - r - 1, y - r - 1, 2 * r + 2, 2 * r + 2); h.arc(x, y, r, 0, 2 * Math.PI, true); h.fillStyle = SHEET; h.fill();
    circle(h, [x, y], r, { width: 1.5 });
    const d = Math.hypot(at[0] - x, at[1] - y), u = [(at[0] - x) / d, (at[1] - y) / d], ring = 100 * cam.scale / 1000;
    if (d > r + ring + 20) line(h, [[x + u[0] * r, y + u[1] * r], [at[0] - u[0] * ring, at[1] - u[1] * ring]], { width: 0.9 });
    circle(h, at, ring, { width: 0.9 });
    const speed = Math.hypot(...air), o = cam.at(0, 0), w = cam.at(air[0], air[1]), gust = Math.hypot(w[0] - o[0], w[1] - o[1]) || 1, v = [(w[0] - o[0]) / gust, (w[1] - o[1]) / gust];
    const tip = [x - v[0] * r * 0.7, y - v[1] * r * 0.7], back = [tip[0] - v[0] * (12 + r * 0.24 * speed), tip[1] - v[1] * (12 + r * 0.24 * speed)];
    line(h, [back, tip], { width: 2 });
    arrowhead(h, back, tip, small ? 11 : 15);
    write(h, `Wind ${speed.toFixed(1)} m/s`, x, y + r + 22, { size: small ? 16 : 18, align: "center" });

    // How far off it is, over the last seconds
    const { x0, x1, y0, y1 } = plot, X = i => x1 - (errors.length - 1 - i) * TICK / SHOWN * (x1 - x0), Y = e => y1 - Math.min(e, TOP) / TOP * (y1 - y0);
    write(h, small ? "Distance from the target, cm" : "Distance from the target in cm, last 10 seconds", x0 - 26, y0 - 18, { size: small ? 16 : 18 });
    for (const cm of [0, 5, 10, 15]) {
      line(h, [[x0, Y(cm / 100)], [x1, Y(cm / 100)]], { color: cm ? FAINT : INK });
      write(h, String(cm), x0 - 9, Y(cm / 100), { size: 15, align: "right", color: SOFT, middle: true });
    }
    line(h, errors.map((e, i) => [X(i), Y(e)]), { color: MARK, width: 2.2 });
    const i = hover === null || hover < x0 || hover > x1 ? null : Math.round(errors.length - 1 - (x1 - hover) / (x1 - x0) * SHOWN / TICK), pick = i !== null && errors[i] !== undefined;
    const j = pick ? i : errors.length - 1, p = [X(j), Y(errors[j])];
    if (pick) line(h, [[p[0], y0], [p[0], y1]], { color: SOFT, width: 0.8 });
    circle(h, p, 5, { fill: MARK, color: SHEET, width: 2 });
    const value = `${(100 * (pick ? errors[j] : reading)).toFixed(1)} cm`;
    if (pick && p[0] < x1 - 60) write(h, value, p[0] + 10, Math.max(y0 + 14, p[1] - 9), { halo: SHEET });
    else write(h, value, x1 + 10, Math.min(y1 - 4, p[1]), { size: small ? 16 : 18, middle: true });
  }

  while (clock < EIGHT.hold + EIGHT.ramp + EIGHT.lap * (calm ? 0.62 : 0.9)) step();   // already on its way when it comes into view
  const loop = stage(root, { box: field, layout, step, draw });
  root.scene = { step, draw, body, shove, get clock() { return clock; } };
}

for (const root of document.querySelectorAll("[data-eight]")) near(root, () => loadDrone(root.dataset.eight).then(model => mount(root, model)).catch(error => console.warn("The 3D model did not load.", error)));
