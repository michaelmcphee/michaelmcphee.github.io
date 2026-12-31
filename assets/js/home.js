/* Sheet 1: the visitor hides between buildings, and the drone keeps them in view or goes looking for them. Next to the city, the same drone enlarged.
   chase.js decides where everything goes, and the project's flight controller (flight.js) flies the drone, 500 steps per second.
   Until the 3D part has loaded, and in browsers without it, the city is drawn with plain lines. */

import { SHEET, INK, SOFT, MARK, WALL, SEEN, HATCH, CENTRE, PHANTOM, line, shape, circle, write, level, upright, leader, arrowhead, target, widthOf, hatchFill } from "./drawing.js";
import { Chase, courseFor, SPEEDS } from "./chase.js";
import { euler } from "./flight.js";
import { loadDrone, Craft, CORNERS, ARM, PROP, PROP_TOP, LEG } from "./craft.js";
import { Board, dress, light } from "./model.js";
import { buildCity, EYE } from "./city.js";
import { stage, sharpen, calm } from "./stage.js";

const SPAN = ARM + PROP;                                     // mm, half of the width over the propellers
const AROUND = 1.07;                                         // the picture is this much wider than the course, so a drone in the air at the edge still fits
const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ---------- The enlarged drone: from above in colour, and from its side in lines. Both lean the way it leans. ---------- */

function enlarged(box) {
  const [under, solid, over] = box.querySelectorAll("canvas"), g = under.getContext("2d"), h = over.getContext("2d"), picture = new Image();
  const views = { top: { eye: [0, 0, 1], up: [0, 1, 0], size: [168, 168], from: [0, 0] }, side: { eye: [0, -1, 0], up: [0, 0, 1], size: [168, 60], from: [0, 168] } };
  let W = 0, H = 0, S = 1, x = 0, y = 0, v = 0, art = null;  // pixels per mm, middle of the view from above, and height of the side view

  function layout() {
    [W, H] = sharpen(under, g);
    sharpen(over, h);
    S = Math.min((W - 156) / (2 * SPAN), (H - 200) / (2 * SPAN + PROP_TOP + LEG), 2.5);
    const half = SPAN * S, spare = H - 200 - 2 * half - (PROP_TOP + LEG) * S;
    x = 74 + half + Math.max(0, W - 156 - 2 * half) * 0.35;
    y = 46 + spare * 0.35 + half;
    v = y + half + 48 + spare * 0.25 + PROP_TOP * S;
    art?.board.resize(W, H);
    lines();
  }

  /* What never moves: centre lines, sizes, and labels. */
  function lines() {
    const half = SPAN * S, m = ARM * S, r = PROP * S, soft = { color: SOFT, width: 0.9, dash: CENTRE }, low = v + LEG * S;
    g.clearRect(0, 0, W, H);
    for (const [a, b] of CORNERS) circle(g, [x + a * S, y - b * S], r, { color: SOFT, width: 0.9, dash: PHANTOM });
    for (const j of [-1, 1]) {
      line(g, [[x - half - 14, y + j * m], [x + half + 14, y + j * m]], soft);
      line(g, [[x + j * m, y - half - 14], [x + j * m, low + 14]], soft);
    }
    if (!art && picture.naturalWidth) {
      const q = picture.naturalWidth / 168;
      for (const { size: [w, t], from: [a, b], at } of [{ ...views.top, at: [x, y] }, { ...views.side, at: [x, v] }]) g.drawImage(picture, a * q, b * q, w * q, t * q, at[0] - w * S / 2, at[1] - t * S / 2, w * S, t * S);
    }
    level(g, [x - m, y - m - r - 2], [x + m, y - m - r - 2], y - half - 32, "80");
    const q = Math.SQRT1_2 * r, p = [x + m + q, y - m - q], hole = [x - 21.1 * S - 2, y + 21.1 * S + 4], shelf = y + half + 24;
    leader(g, p, [p[0] + 14, y - half - 10], "4 × Ø75");
    leader(g, hole, [hole[0] - (shelf - hole[1]) * 0.45, shelf], "4 × M3");
    upright(g, [x - half, v - PROP_TOP * S], [x - half, low], x - half - 34, "33");
    level(g, [x - half, v - PROP_TOP * S + 14], [x + half, v - PROP_TOP * S + 14], low + 44, "155");
    write(g, "Detail A", x, low + 84, { size: 19, align: "center" });
  }

  function build(model) {
    const { T } = model, craft = new Craft(model), flat = dress(model, { flat: true, edge: 0.16 });
    art = { board: new Board(T, solid), craft, flat, air: light(T, new T.Scene().add(craft.group), 0.95, 0.35), paper: new T.Scene().add(flat) };
    layout();
  }

  function draw({ quat, motors }, going) {
    h.clearRect(0, 0, W, H);
    if (art) {
      art.craft.place([0, 0, 0], quat, going);
      art.flat.quaternion.copy(art.craft.group.quaternion);
      art.board.clear();
      for (const [scene, view, at] of [[art.air, views.top, [x, y]], [art.paper, views.side, [x, v]]]) art.board.view(scene, { ...view, at, scale: S, box: view.size.map(n => n * S) });
    }
    const pitch = euler(quat)[1];
    if (Math.abs(pitch) < 0.02) return;                      // how far it leans
    const px = x + 30, py = v - 4, r = 79 * S, s = Math.sin(pitch), c = Math.cos(pitch), a = 65 * S;
    line(h, [[px + a, py], [px + r + 10, py]], { width: 0.9 }); line(h, [[px + a * c, py + a * s], [px + (r + 10) * c, py + (r + 10) * s]], { width: 0.9 });
    h.beginPath(); h.arc(px, py, r, Math.min(0, pitch), Math.max(0, pitch)); h.strokeStyle = INK; h.lineWidth = 0.9; h.stroke();
    write(h, `${Math.abs(pitch * 180 / Math.PI).toFixed(0)}°`, px + r + 15, py + (r + 10) * s / 2, { middle: true });
  }

  picture.onload = () => { if (W) lines(); };
  picture.src = box.dataset.views;
  new ResizeObserver(layout).observe(box);
  document.fonts?.load("18px Gidole").then(() => { if (W) lines(); });
  return { build, draw, spin(motors) { art?.craft.spin(motors); } };
}

/* ---------- The city ---------- */

function opening(root) {
  const field = root.querySelector(".field"), [solid, over] = field.querySelectorAll("canvas"), g = over.getContext("2d"), button = root.querySelector("[data-pause]"), detail = enlarged(root.querySelector(".detail"));
  const show = { hidden: root.querySelector("[data-hidden]"), best: root.querySelector("[data-best]") };
  let W = 0, H = 0, k = 0.4, chase = null, course = null, art = null, hatch = null, trail = [], best = 0, held = 0;
  let cursor = null, finger = false, grip = 0;               // where the visitor's cursor is on the page, and how far the target has opened up around it (0 to 1)

  const mm = ([x, y]) => [(x - course.size[0] / 2) * 1000, (y - course.size[1] / 2) * 1000];
  const page = (x, y, z = 0) => { const [u, v] = mm([x, y]), q = k * EYE / (EYE - z * 1000); return [W / 2 + u * q, H / 2 - v * q]; };        // m to pixels: the camera looks straight down
  const floor = (px, py) => [(px - W / 2) / k / 1000 + course.size[0] / 2, (H / 2 - py) / k / 1000 + course.size[1] / 2];

  function layout(w, h) {
    [W, H] = [w, h];
    if (!course || Math.abs(W / H - course.size[0] / course.size[1]) > 0.004) {
      course = courseFor(W / H);
      const m = AROUND * course.size[0] / W, corner = course.size.map(v => (1 - AROUND) / 2 * v);
      chase = new Chase({ ...course, boxes: [...course.boxes, [...corner, button.offsetWidth * m, button.offsetHeight * m, 0]] });       // nothing goes under the button
      trail = [];
      for (let i = 0; calm && i < 260; i++) step();          // no motion: one picture of it in the air
      if (art) art.city = buildCity(art.model, course);
    }
    k = W / AROUND / course.size[0] / 1000;
    sharpen(over, g, W, H);
    hatch = hatchFill(g, { step: 8, color: HATCH, width: 0.7 });
    if (!art) return;
    art.board.resize(W, H);
    Object.assign(art.camera, { fov: 2 * Math.atan(H / 2 / k / EYE) * 180 / Math.PI, aspect: W / H });
    art.camera.updateProjectionMatrix();
  }

  function step() {
    if (chase.pointer && held && chase.time > held) { chase.pointer = null; held = 0; }
    chase.step();
    grip = clip(grip + (chase.caught ? 0.09 : -0.09), 0, 1);
    detail.spin(chase.drone.motors);
    trail.push([...chase.drone.pos]);
    if (trail.length > 140) trail.shift();
    if (!chase.seen && chase.pointer) best = Math.max(best, chase.hidden);
  }

  /* The same city without 3D. */
  function plain(view, { pos }) {
    g.fillStyle = hatch;
    g.fillRect(0, 0, W, H);
    shape(g, view.map(q => page(...q)), SEEN, 1, MARK);
    if (!chase.seen) for (const q of chase.guesses) circle(g, page(q.x, q.y), 8.5 * k, { fill: MARK, width: 0 });
    for (const [x, y, w, d, h] of course.boxes) {
      const ring = z => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]].map(q => page(...q, z)), low = ring(0), high = ring(h);
      low.forEach((q, i) => shape(g, [q, low[(i + 1) % 4], high[(i + 1) % 4], high[i]], WALL));
      shape(g, high, SHEET);
    }
    for (const [u, v] of CORNERS) circle(g, page(pos[0] + u / 1000, pos[1] + v / 1000, pos[2]), PROP * k * 1.07, { fill: "#E9F1F64D" });
  }

  const label = (text, x, y, pen) => { const half = widthOf(g, text, 18) / 2 + 8; write(g, text, clip(x, half, W - half), y, { size: 18, align: "center", halo: SHEET, ...pen }); };

  function draw() {
    const { drone, mark: you, guesses, seen } = chase, [x, y, z] = drone.pos, view = chase.course.view(drone.pos).map(q => q.map((v, i) => clip(v, -0.05 * course.size[i], 1.05 * course.size[i])));
    g.clearRect(0, 0, W, H);
    if (art) {
      art.city.update({ pos: [...mm([x, y]), z * 1000], quat: drone.quat, view: view.map(mm), guesses: seen ? null : guesses.map(q => mm([q.x, q.y])) });
      art.board.clear();
      art.board.whole(art.city.scene, art.camera);
    } else plain(view, drone);
    detail.draw(drone, Math.min(1, chase.time * 3));

    const spot = page(...you), it = page(x, y, z), far = Math.hypot(spot[0] - it[0], spot[1] - it[1]), size = clip(k / 0.352, 0.8, 1.15), r = 112 * k;
    const open = grip * grip * (3 - 2 * grip), ring = 13 * size + ((finger ? 36 : 25) - 13 * size) * open;             // a ring around the visitor's cursor or finger
    line(g, trail.map(q => page(q[0], q[1], 0.15)), { dash: [2, 4] });
    circle(g, it, r, { width: 1.1 });
    const beside = far < r + ring + 40 && spot[0] > it[0], side = it[0] + r > W - 20 || beside && it[0] - r > 20 ? -1 : 1, up = it[1] - r > 12;          // the letter stays inside the drawing, and off the target
    write(g, "A", it[0] + side * (r * 0.78 + 9), it[1] + (up ? 1 - r * 0.78 : r * 0.78 + 12), { size: 19, align: "center", halo: SHEET });
    if (cursor && chase.caught) {                            // over a roof, a line ties the target at the wall to the cursor
      const d = Math.hypot(cursor[0] - spot[0], cursor[1] - spot[1]);
      if (d > ring) line(g, [cursor, spot.map((v, i) => v + (cursor[i] - v) * ring / d)], { color: MARK, width: 1.4 });
    }
    target(g, spot, { r: ring, width: 2 + 0.6 * open, dash: seen ? [] : [4 + 3 * open, 4 + open], halo: seen ? null : SHEET, open });
    if (seen && far > r + ring + 33) {
      const u = [(spot[0] - it[0]) / far, (spot[1] - it[1]) / far], a = [it[0] + u[0] * r, it[1] + u[1] * r], b = [spot[0] - u[0] * (ring + 11), spot[1] - u[1] * (ring + 11)];
      line(g, [a, b], { color: MARK, width: 1.2 });
      arrowhead(g, a, b, 9, MARK);
    }
    if (chase.pointer) label("You", spot[0], spot[1] < ring + 34 ? spot[1] + ring + 27 : spot[1] - ring - 13, { size: 20, color: MARK });
    if (!seen && chase.hidden > 0.25) label(`Lost ${chase.pointer ? "you" : "it"} ${chase.hidden.toFixed(1)} s ago`, it[0], it[1] < r + 34 ? it[1] + r + 24 : it[1] - r - 12);
    show.hidden.textContent = (seen ? 0 : chase.hidden).toFixed(1) + " s";
    show.best.textContent = best ? best.toFixed(1) + " s" : "–";
  }

  /* ----- The visitor ----- */

  function follow(e) {
    const o = field.getBoundingClientRect();
    cursor = [e.clientX - o.left, e.clientY - o.top];
    chase.pointer = floor(...cursor);
    chase.pace = SPEEDS.run;
    finger = e.pointerType !== "mouse";
    held = finger ? chase.time + 4 : 0;                       // a finger is remembered for a few seconds
  }
  field.addEventListener("pointermove", follow);
  field.addEventListener("pointerdown", follow);
  field.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") chase.pointer = null; });
  field.addEventListener("keydown", e => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!move) return;
    e.preventDefault();
    chase.pointer = (chase.pointer || chase.target).map((v, i) => clip(v + move[i] * 0.12, 0, course.size[i]));
    chase.pace = 1.2;
    cursor = null; finger = false; held = 0;
  });
  field.addEventListener("blur", () => { chase.pointer = null; });

  const loop = stage(root, { box: field, watch: root, layout, step, draw });
  loadDrone(root.dataset.opening).then(model => {
    const { T } = model, camera = new T.PerspectiveCamera(50, 1, 50, 5000);
    camera.position.set(0, 0, EYE);
    art = { model, camera, board: new Board(T, solid), city: buildCity(model, course) };
    detail.build(model);
    loop.resize();
  }).catch(error => console.warn("The 3D part did not load, the plain drawing stays.", error));
  root.scene = { step, draw, page, get chase() { return chase; }, get solid() { return !!art; } };
}

document.querySelectorAll("[data-opening]").forEach(opening);
