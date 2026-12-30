/* The drone on a figure eight in gusty wind, with sensor noise, delay and uneven motors. Visitors can push it. */

import { Camera, line, shape, write, arrowhead, drone, INK, MARK, GREY, FAINT } from "./drawing.js";
import { RealisticDrone, Wind, figureEight, EIGHT, DT, HOVER } from "./flight.js";
import { stage, calm, TICK } from "./stage.js";

const RAD = Math.PI / 180, BASE = 0.7;
const PUSH = 0.35, PUSH_TIME = 0.1;                      // N and s: the push in the project's benchmark
const SHOWN = 10, TOP = 0.15, NEAR = 0.05;               // seconds and metres on the error plot, and "back on the path"

const LAP = Array.from({ length: 241 }, (_, i) => EIGHT.centre.map((c, j) => c + EIGHT.size[j] * Math.sin(EIGHT.cycles[j] * i / 120 * Math.PI)));

export function mountEight(root) {
  const canvas = root.querySelector("canvas"), g = canvas.getContext("2d"), button = root.querySelector("[data-push]"), result = root.querySelector("[data-result]");
  const body = new RealisticDrone(EIGHT.centre), wind = new Wind();
  let W = 0, H = 0, small = false, cam, plot, lens, clock = 0, air = [0, 0, 0], before = null, reading = 0, ticks = 0, hover = null;
  let push = null;                                       // {at, dir, peak, back}
  const spin = [0, 1, 2, 3], trail = [], errors = [];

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
    body.motors.forEach((m, i) => { spin[i] += (i % 2 ? -1 : 1) * 0.55 * Math.sqrt(m / HOVER); });
    if (++ticks % 12 === 0) reading = e;
    if (push && !push.done) {
      const since = clock - push.at;
      push.peak = Math.max(push.peak, e);
      if (e > NEAR) push.back = since;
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
    scene.play();
  }
  button.addEventListener("click", () => { const a = Math.random() * 2 * Math.PI; shove([Math.cos(a), Math.sin(a), 0]); });
  canvas.addEventListener("click", e => {                // away from the pointer, level with the floor
    const box = canvas.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    if (y > plot.y0 - 30) return;
    const a = cam.floor(x, y), b = cam.floor(...cam.at(...body.pos)), d = [b[0] - a[0], b[1] - a[1]], n = Math.hypot(...d) || 1;
    shove([d[0] / n, d[1] / n, 0]);
  });
  canvas.addEventListener("pointermove", e => { hover = e.clientX - canvas.getBoundingClientRect().left; });
  canvas.addEventListener("pointerleave", () => { hover = null; });

  function layout(w, h) {
    W = w; H = h; small = W < 560;
    plot = { x0: 34, x1: W - 62, y0: H - (small ? 96 : 118), y1: H - 8 };
    const azimuth = (small ? -48 : -24) * RAD, r = small ? 56 : Math.min(108, W * 0.13);
    cam = new Camera(azimuth, (small ? 40 : 34) * RAD).fit([...LAP, ...LAP.map(p => [p[0], p[1], BASE])], [W * (small ? 0.05 : 0.09), small ? 44 : 24, W * 0.97, plot.y0 - (small ? 50 : 54)]);
    lens = { r, x: r + 2, y: r + 2, camera: new Camera(azimuth, 30 * RAD, 2 * r * 0.62 / 0.155) };
  }

  function draw(k) {
    const mixed = (a, b) => a.map((v, i) => v + (b[i] - v) * k);
    const now = before ? { pos: mixed(before.pos, body.pos), quat: mixed(before.quat, body.quat), motors: body.motors } : body;
    const target = before ? mixed(before.target, figureEight(clock).pos) : figureEight(clock).pos;
    g.clearRect(0, 0, W, H);

    // The path, held up over its own footprint
    line(g, LAP.map(p => cam.at(p[0], p[1], BASE)), { color: FAINT, width: 1 });
    g.beginPath();
    for (let i = 0; i < 240; i += 4) { g.moveTo(...cam.at(LAP[i][0], LAP[i][1], BASE)); g.lineTo(...cam.at(...LAP[i])); }
    g.strokeStyle = FAINT; g.lineWidth = 0.7; g.stroke();
    line(g, LAP.map(p => cam.at(...p)), { width: 1.1, dash: [16, 4, 3, 4] });

    // Where it has been, where it should be, and the drone
    const tail = trail.map(p => cam.at(...p)), n = tail.length / 3;
    [0.15, 0.4, 0.8].forEach((alpha, i) => { g.globalAlpha = alpha; line(g, tail.slice(Math.floor(i * n), Math.ceil((i + 1) * n) + 1), { color: MARK, width: 1.4 }); });
    g.globalAlpha = 1;
    drone(g, cam, now, { spin, width: small ? 0.8 : 1 });
    const c = cam.at(...target);
    g.beginPath(); g.arc(c[0], c[1], 4, 0, 7); g.fillStyle = MARK; g.fill(); g.lineWidth = 1.5; g.strokeStyle = "#FFFFFF"; g.stroke();
    if (push && clock - push.at < 0.7) {
      const p = cam.at(...now.pos), q = cam.at(...now.pos.map((v, i) => v - push.dir[i] * 0.09)), r = cam.at(...now.pos.map((v, i) => v - push.dir[i] * 0.34));
      line(g, [r, q], { color: MARK, width: 4 });
      arrowhead(g, r, q, 20, MARK);
      if (!small) write(g, "0.035 N s", p[0], p[1] - cam.scale * 0.16, { align: "center", color: INK, halo: "#F4F6F5" });
    }

    // Close-up: it leans into the wind
    const { r, x: lx, y: ly, camera } = lens;
    camera.ox = 0; camera.oy = 0;
    const m = camera.at(...now.pos);
    camera.ox = lx - m[0]; camera.oy = ly - m[1] + r * 0.12;
    g.save();
    g.beginPath(); g.arc(lx, ly, r, 0, 7); g.fillStyle = "#FFFFFF"; g.fill(); g.clip();
    const o = camera.at(0, 0, 0), w = camera.at(air[0], air[1], 0), gust = Math.hypot(w[0] - o[0], w[1] - o[1]) || 1, u = [(w[0] - o[0]) / gust, (w[1] - o[1]) / gust];
    const speed = Math.hypot(...air), tip = [lx - u[0] * r * 0.62, ly - u[1] * r * 0.62], back = [tip[0] - u[0] * r * 0.3 * speed, tip[1] - u[1] * r * 0.3 * speed];
    drone(g, camera, now, { spin, width: small ? 0.9 : 1.1 });
    line(g, [back, tip], { width: 2 });
    arrowhead(g, back, tip, small ? 10 : 14);
    g.restore();
    g.beginPath(); g.arc(lx, ly, r, 0, 7); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
    write(g, `Wind ${speed.toFixed(1)} m/s`, lx, small ? ly + r + 20 : ly + r * 0.8, { size: small ? 15 : 17, align: "center", halo: small ? "#F4F6F5" : "#FFFFFF" });

    // How far off it is, over the last seconds
    const { x0, x1, y0, y1 } = plot, X = i => x1 - (errors.length - 1 - i) * TICK / SHOWN * (x1 - x0), Y = e => y1 - Math.min(e, TOP) / TOP * (y1 - y0);
    write(g, small ? "Distance from the target" : "Distance from the target, last 10 seconds", x0, y0 - 14, { size: small ? 15 : 17 });
    for (const cm of [0, 5, 10, 15]) {
      line(g, [[x0, Y(cm / 100)], [x1, Y(cm / 100)]], { color: cm ? "#D5DDDC" : INK, width: 1 });
      write(g, String(cm), x0 - 8, Y(cm / 100) + 5, { size: 15, align: "right", color: GREY });
    }
    line(g, errors.map((e, i) => [X(i), Y(e)]), { color: MARK, width: 2 });
    const i = hover === null || hover < x0 || hover > x1 ? null : Math.round(errors.length - 1 - (x1 - hover) / (x1 - x0) * SHOWN / TICK);
    const at = i !== null && errors[i] !== undefined ? i : errors.length - 1, x = X(at), y = Y(errors[at]);
    if (at === i) line(g, [[x, y0], [x, y1]], { color: GREY, width: 0.8 });
    g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fillStyle = MARK; g.fill(); g.lineWidth = 2; g.strokeStyle = "#F4F6F5"; g.stroke();
    const value = `${(100 * (at === i ? errors[at] : reading)).toFixed(1)} cm`;
    if (at === i && x < x1 - 60) write(g, value, x + 9, Math.max(y0 + 14, y - 9), { halo: "#F4F6F5" });
    else write(g, value, x1 + 9, Math.min(y1, y + 5), { size: small ? 16 : 17 });
  }

  while (clock < EIGHT.hold + EIGHT.ramp + EIGHT.lap * (calm ? 0.62 : 0.9)) step();   // already on its way when it comes into view
  const scene = stage(root, { layout, step, draw });
}

document.querySelectorAll("[data-eight]").forEach(mountEight);
