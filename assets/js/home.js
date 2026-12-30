/* The opening scene of the home page. A plan view draws itself, tilts up, and the drone takes off after the visitor. */

import { Camera, trace, line, shape, write, arrowhead, dimension, hatch, silhouette, building, drone, INK, MARK, GREY, FAINT } from "./drawing.js";
import { Chase, COURSES } from "./chase.js";
import { Wind, HOVER } from "./flight.js";
import { stage, calm, TICK } from "./stage.js";

const RAD = Math.PI / 180, SLAB = 0.035;

const clip = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = t => { t = clip(t); return t * t * t * (t * (6 * t - 15) + 10); };
const during = (t, from, to) => ease((t - from) / (to - from));
const mixed = (a, b, k) => a + (b - a) * k;

/* When each part of the opening happens, in seconds. */
const OUTLINE = [0, 0.8], FOOTPRINT = 0.25, SIZES = [0.45, 1.05], TILT = [0.95, 2.05], RISE = 1.15, VIEW = [1.9, 2.5], START = 1.9, LENS = [2.0, 2.7], DONE = 3.2;

function openingScene(root) {
  const canvas = root.querySelector("canvas"), g = canvas.getContext("2d"), record = root.querySelector("[data-record]");
  const wind = new Wind([0.3, 0.15, 0], [0.3, 0.3, 0.1]);
  let W = 0, H = 0, tall = false, course = null, chase = null, lines = [], order = [], flat, tilted, lens, time = 0;
  let before = null, trail = [], spin = [0, 1, 2, 3], hiding = 0, best = 0, written = 0, pointer = null, release = 0;

  /* ----- Size and layout ----- */

  function layout(w0, h0) {
    W = w0; H = h0;
    tall = H > W;
    const next = tall ? COURSES.tall : COURSES.wide;
    if (next !== course) {
      course = next;
      chase = new Chase(course);
      trail = [];
      lines = hatch(course.size);
    }
    const [w, h] = course.size, azimuth = (tall ? -13 : -20) * RAD, elevation = 52 * RAD, top = Math.max(...course.boxes.map(b => b[4]));
    const area = tall ? [W * 0.05, 12, W * 0.93, 12 + W * 0.9] : [W * 0.118, 92, W * 0.868, H - 60];
    flat = new Camera(0, 90 * RAD).fit([[0, 0], [w, 0], [w, h], [0, h]], area);
    const fit = () => new Camera(azimuth, elevation).fit([[0, 0, -SLAB], [w, 0], [w, h], [0, h], [0.3 * w, h, top]], area);
    tilted = fit();
    const words = root.querySelector(".open-note"), clear = words.offsetLeft + words.offsetWidth + 24, corner = tilted.at(0, 0, -SLAB)[0];
    if (!tall && corner < clear) {                                     // in narrower windows, the near corner would run through the text beside it
      area[0] += (clear - corner) / (1 - (corner - area[0]) / (area[2] - area[0]));
      tilted = fit();
    }
    tilted.azimuth = azimuth; tilted.elevation = elevation;
    order = [...course.boxes].sort((a, b) => tilted.near(a[0] + a[2] / 2, a[1] + a[3] / 2, 0) - tilted.near(b[0] + b[2] / 2, b[1] + b[3] / 2, 0));
    const r = tall ? Math.min(66, W * 0.165) : clip(Math.min(W * 0.085, H * 0.155), 84, 136);
    lens = { r, x: W - r - (tall ? 8 : 30), y: H - r - (tall ? 32 : 60), camera: new Camera(azimuth, 34 * RAD, 2 * r * 0.7 / 0.155) };
  }

  /* ----- One step of 1/60 s ----- */

  function step() {
    time += TICK;
    if (time < START) return;
    before = { pos: [...chase.drone.pos], quat: [...chase.drone.quat], target: [...chase.target] };
    if (release && time > release) { pointer = null; release = 0; }
    chase.pointer = pointer && tilted.floor(...pointer);
    chase.step(wind);
    chase.drone.motors.forEach((m, i) => { spin[i] += (i % 2 ? -1 : 1) * 0.55 * Math.sqrt(m / HOVER); });
    trail.push([...chase.drone.pos]);
    if (trail.length > 130) trail.shift();
    hiding = pointer && !chase.seen ? hiding + TICK : 0;
    if (hiding > best) best = hiding;
  }

  /* ----- Drawing ----- */

  function draw(k = 1) {
    const t = time, [w, h] = course.size, tip = during(t, ...TILT), cam = new Camera(tilted.azimuth * tip, mixed(90 * RAD, tilted.elevation, tip));
    for (const p of ["scale", "ox", "oy"]) cam[p] = mixed(flat[p], tilted[p], tip);
    const now = before ? { pos: chase.drone.pos.map((v, i) => mixed(before.pos[i], v, k)), quat: chase.drone.quat.map((v, i) => mixed(before.quat[i], v, k)), motors: chase.drone.motors } : chase.drone;
    const target = before ? chase.target.map((v, i) => mixed(before.target[i], v, k)) : chase.target;
    const S = cam.scale, corners = [[0, 0], [w, 0], [w, h], [0, h]].map(p => cam.at(...p)), shown = during(t, ...VIEW);
    g.clearRect(0, 0, W, H);

    // The floor: a thin plate
    if (tip > 0.01) {
      shape(g, [cam.at(0, 0), cam.at(0, h), cam.at(0, h, -SLAB), cam.at(0, 0, -SLAB)], "#DDE4E2", 1.4);
      shape(g, [cam.at(0, 0), cam.at(w, 0), cam.at(w, 0, -SLAB), cam.at(0, 0, -SLAB)], "#FFFFFF", 1.4);
    }
    const outline = during(t, ...OUTLINE), length = 2 * (Math.hypot(corners[1][0] - corners[0][0], corners[1][1] - corners[0][1]) + Math.hypot(corners[2][0] - corners[1][0], corners[2][1] - corners[1][1]));
    if (outline >= 1) shape(g, corners, "#FFFFFF", 1.4);
    else line(g, corners, { close: true, width: 1.4, dash: [length * outline, length] });

    // What the drone cannot see is hatched
    if (shown > 0) {
      const view = chase.course.view(now.pos).map(p => cam.at(...p));
      g.save();
      trace(g, corners, true);
      g.clip();
      g.save();
      g.beginPath();
      g.rect(0, 0, W, H);
      view.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p));
      g.closePath();
      g.clip("evenodd");
      g.beginPath();
      for (const [a, b] of lines) { g.moveTo(...cam.at(...a)); g.lineTo(...cam.at(...b)); }
      g.strokeStyle = FAINT; g.lineWidth = 0.8; g.globalAlpha = shown;
      g.stroke();
      g.restore();
      g.globalAlpha = shown;
      line(g, view, { close: true, color: MARK, width: 1.1 });
      g.restore();
    }

    const grow = during(t, ...SIZES), gap = tall ? 0.1 : 0.12;
    if (grow > 0) {
      const size = tall ? 15 : 19;
      dimension(g, cam, [0, 0], [w, 0], [0, tall ? -0.16 : -gap], String(w * 1000), { size, grow });
      dimension(g, cam, [w, 0], [w, h], [gap, 0], String(h * 1000), { size, grow });
    }

    const flying = t >= START, ground = [now.pos[0], now.pos[1]], front = b => ground[0] < b[0] || ground[1] < b[1];
    const guesses = () => {
      const r = Math.max(1.5, S * 0.0052);
      g.fillStyle = MARK;
      for (const q of chase.guesses) { const p = cam.at(q.x, q.y); g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); }
    };
    const you = hidden => {
      const ring = Array.from({ length: 36 }, (_, i) => cam.at(target[0] + 0.042 * Math.cos(i * 10 * RAD), target[1] + 0.042 * Math.sin(i * 10 * RAD)));
      const dash = hidden ? [3, 3] : [], width = hidden ? 1.2 : 2;
      line(g, ring, { close: true, color: MARK, width, dash });
      line(g, [cam.at(target[0] - 0.066, target[1]), cam.at(target[0] + 0.066, target[1])], { color: MARK, width: 1.1, dash });
      line(g, [cam.at(target[0], target[1] - 0.066), cam.at(target[0], target[1] + 0.066)], { color: MARK, width: 1.1, dash });
    };
    if (flying) {
      if (!chase.seen) { g.globalAlpha = Math.min(1, chase.hidden * 4); guesses(); g.globalAlpha = 1; }
      you(false);
      const d = Math.hypot(target[0] - ground[0], target[1] - ground[1]);
      if (chase.seen && d > 0.12) {                       // live distance between the drone and the target
        const u = [(target[0] - ground[0]) / d, (target[1] - ground[1]) / d], a = cam.at(...ground), b = cam.at(target[0] - u[0] * 0.046, target[1] - u[1] * 0.046);
        line(g, [a, b], { color: INK, width: 0.8 });
        arrowhead(g, b, a, 8); arrowhead(g, a, b, 8);
      }
      const tail = trail.map(p => cam.at(...p));
      [0.12, 0.3, 0.55].forEach((alpha, i) => { const n = tail.length / 3; g.globalAlpha = alpha; line(g, tail.slice(Math.floor(i * n), Math.ceil((i + 1) * n) + 1), { width: 1 }); });
      g.globalAlpha = 1;
      line(g, [cam.at(...ground), cam.at(...now.pos)], { color: GREY, width: 0.8, dash: [2, 3] });
    }

    const height = (b, i) => b[4] * during(t, RISE + i * 0.09, RISE + 0.8 + i * 0.09), drawn = i => during(t, FOOTPRINT + i * 0.1, FOOTPRINT + 0.45 + i * 0.1);
    const put = b => { const i = course.boxes.indexOf(b), a = drawn(i); if (a > 0) { g.globalAlpha = a; building(g, cam, b, height(b, i)); g.globalAlpha = 1; } };
    for (const b of order) if (!flying || !front(b)) put(b);
    if (flying) drone(g, cam, now, { spin });
    if (flying) for (const b of order) if (front(b)) put(b);

    if (flying) {                                         // hidden lines: show what is behind a building with dashes
      const cover = (boxes, paint) => {
        if (!boxes.length) return;
        g.save();
        g.beginPath();
        for (const b of boxes) silhouette(cam, b, b[4]).forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p));
        g.clip();
        paint();
        g.restore();
      };
      cover(order.filter(front), () => drone(g, cam, now, { ghost: true }));
      cover(order, () => { you(true); if (!chase.seen) { g.globalAlpha = 0.35 * Math.min(1, chase.hidden * 4); guesses(); g.globalAlpha = 1; } });
      labels(cam, now, target);
    }
    if (t > LENS[0]) detail(now, during(t, ...LENS), t);
    if (best > written + 0.05 && best > 0.3) { written = best; record.textContent = `Your best: ${best.toFixed(1)} s hidden`; }
  }

  const note = (text, x, y, color, size = tall ? 16 : 18, align = "left") => write(g, text, x, y, { size, color, align, halo: "rgba(255,255,255,.9)" });

  function labels(cam, now, target) {
    const p = cam.at(...target), q = cam.at(...now.pos), r = cam.scale * 0.105;
    const side = Math.hypot(q[0] - p[0], q[1] - p[1]) < r + 60 && q[0] > p[0] ? -1 : 1;   // away from the drone
    note("You", p[0] + 16 * side, p[1] + 20, MARK, undefined, side < 0 ? "right" : "left");
    g.beginPath(); g.arc(q[0], q[1], r, 0, 7); g.strokeStyle = INK; g.lineWidth = 0.9; g.stroke();
    note("A", q[0] + r * 0.72 + 3, q[1] - r * 0.72 - 3, INK);
    if (chase.hidden > 0.25) note(`Lost you ${chase.hidden.toFixed(1)} s ago`, q[0], q[1] - r - 12, INK, tall ? 15 : 17, "center");
  }

  /* Close-up of the drone, tilting for real, with the thrust of each motor */
  function detail(now, open, t) {
    const { r, x, y, camera } = lens;
    camera.ox = 0; camera.oy = 0;
    const c = camera.at(...now.pos);
    camera.ox = x - c[0]; camera.oy = y - c[1] + r * 0.2;
    g.save();
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = "#FFFFFF"; g.globalAlpha = open; g.fill(); g.clip();
    line(g, [[x, y - r], [x, y + r]], { color: GREY, width: 0.8, dash: [12, 3, 2, 3] });
    drone(g, camera, now, { spin, thrust: t > START ? 52 : 0, width: 1.1 });
    g.restore();
    g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * open); g.strokeStyle = INK; g.lineWidth = 1.8; g.stroke();
    if (open === 1) write(g, `Detail A, tilt ${chase.drone.tilt.toFixed(0)}°`, x, y + r + 24, { size: tall ? 16 : 18, align: "center" });
  }

  /* ----- The visitor ----- */

  const place = e => { const b = canvas.getBoundingClientRect(); pointer = [e.clientX - b.left, e.clientY - b.top]; release = 0; };
  canvas.addEventListener("pointermove", place);
  canvas.addEventListener("pointerdown", e => { place(e); if (e.pointerType !== "mouse") release = time + 6; });
  canvas.addEventListener("pointerup", e => { if (e.pointerType !== "mouse") release = time + 5; });
  canvas.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") pointer = null; });
  canvas.addEventListener("keydown", e => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!move) return;
    e.preventDefault();
    const from = pointer || tilted.at(...chase.target), d = tilted.scale * 0.16;
    pointer = [clip(from[0] + move[0] * d, 0, W), clip(from[1] + move[1] * d, 0, H)];
    release = 0;
  });
  canvas.addEventListener("blur", () => { pointer = null; });

  /* The drawing only draws itself once per visit, and never with reduced motion. */
  let seenBefore = false;
  try { seenBefore = sessionStorage.getItem("opened") === "1"; sessionStorage.setItem("opened", "1"); } catch { /* storage is off */ }
  const skip = calm || seenBefore;
  if (skip) time = DONE;
  let settled = !skip;
  stage(root, {
    layout(w, h) { layout(w, h); if (!settled) { settled = true; for (let i = 0; i < (calm ? 230 : 90); i++) step(); } },
    step, draw,
  });
  return { get chase() { return chase; } };
}

const root = document.querySelector("[data-chase]");
if (root) root.scene = openingScene(root);
