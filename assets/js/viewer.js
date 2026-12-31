/* The 3D model on a project page. Drag it to turn it, take it apart, cut through it, or look at it flat with its sizes.
   Its numbers match the parts list. Pointing at a row lights up the part. */

import { SOFT, CENTRE, PHANTOM, line, level, upright, balloon } from "./drawing.js";
import { Board, dress, spotlight, light, loadModel, angles, projector } from "./model.js";
import { sharpen, calm, near } from "./stage.js";

const clip = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v)), smooth = t => t * t * (3 - 2 * t), mix = (a, b, k) => a + (b - a) * k;

function mount(root, model) {
  const { T, view, parts } = model, field = root.querySelector(".field"), [solid, over] = field.querySelectorAll("canvas"), g = over.getContext("2d"), board = new Board(T, solid);
  const card = root.querySelector(".card"), apart = root.querySelector("[data-apart]"), cutter = root.querySelector("[data-cut]"), plans = [...root.querySelectorAll("[data-plan]")];
  const rows = [...root.querySelectorAll("[data-parts]")].map(row => ({ row, number: row.cells[0].textContent, names: row.dataset.parts.split(" ") }));
  const knife = new T.Plane(new T.Vector3(0, 1, 0), 0), whole = dress(model), scene = light(T, new T.Scene().add(whole));
  const now = { open: 0, cut: 0, turn: 0, tip: 0, top: 0, side: 0 }, goal = { ...now };
  let cut = null, W = 0, H = 0, free = null, homes = null, lit = [], drag = null, busy = false, visible = false;

  function layout() {
    ({ width: W, height: H } = field.getBoundingClientRect());
    if (!W || !H) return;
    const beside = getComputedStyle(card).position === "absolute";         // the card lies on the drawing, so the model stays left of it
    free = beside ? { w: W - card.offsetWidth, h: H - 78 } : { w: W, h: H };
    board.resize(W, H);
    sharpen(over, g, W, H);
    homes = [0, 1, 2].map(home);
    draw();
  }

  /* How large the model can be drawn when it is closed (0), taken apart (1), or cut (2), and how far to shift it so that it sits in the middle. */
  function home(k) {
    const page = projector({ at: [0, 0], ...angles(view.azimuth[k], view.elevation[k]), scale: 1, centre: view.centre }), low = [Infinity, Infinity], high = [-Infinity, -Infinity], room = k === 1 ? 74 : 0;
    for (const { points, move } of Object.values(parts)) for (let j = 0; j < points.length; j += 3) {
      const p = page([0, 1, 2].map(i => points[j + i] + (k === 1 ? move[i] : 0)));
      for (const i of [0, 1]) { low[i] = Math.min(low[i], p[i]); high[i] = Math.max(high[i], p[i]); }
    }
    const edge = free.w < 500 ? 12 : 34, scale = Math.min((free.w - 2 * edge - room) / (high[0] - low[0]), (free.h - 2 * edge) / (high[1] - low[1]));
    return { scale, x: -(low[0] + high[0]) / 2 * scale - room / 2, y: -(low[1] + high[1]) / 2 * scale };
  }

  /* The model with the front cut away, made when it is first needed. */
  const sliced = () => {
    if (!cut) { const group = dress(model, { knife }); cut = { group, scene: light(T, new T.Scene().add(group)) }; }
    return cut;
  };

  function draw() {
    const open = smooth(now.open), part = smooth(clip(now.cut * 6)), at = v => v[0] + (v[1] - v[0]) * open + (v[2] - v[0]) * part;        // [closed, open, cut]
    let azimuth = at(view.azimuth) + now.turn, elevation = clip(at(view.elevation) + now.tip, 0.05, 1.5), scale = at(homes.map(h => h.scale)), shift = [at(homes.map(h => h.x)), at(homes.map(h => h.y))];
    for (const name of ["top", "side"]) {
      const plan = view.plans[name], k = smooth(clip(now[name]));
      if (!k) continue;
      azimuth = mix(azimuth, plan.azimuth, k); elevation = mix(elevation, plan.elevation, k); scale = mix(scale, Math.min(free.w / plan.fit[0], free.h / plan.fit[1]), k); shift = shift.map(v => v * (1 - k));
    }
    const through = now.cut > 0.005, shown = through ? sliced() : { group: whole, scene };
    if (through) knife.constant = -mix(...view.cut, now.cut);
    for (const [name, p] of Object.entries(shown.group.parts)) p.group.position.set(...parts[name].move.map(v => v * open));
    spotlight(shown.group, lit);
    const main = { at: [free.w / 2 + shift[0], free.h / 2 + shift[1]], box: [2 * free.w, 2 * free.h], ...angles(azimuth, Math.min(elevation, 1.5704)), scale, centre: view.centre };
    board.clear();
    board.view(shown.scene, main);

    g.clearRect(0, 0, W, H);
    const page = projector(main);
    balloons(page, open, clip((now.open - 0.55) * 4));
    for (const name of ["top", "side"]) sizes(page, view.plans[name], clip((now[name] - 0.9) * 10));
    g.globalAlpha = 1;
  }

  /* Sizes on the flat views. Each size line runs through its point `at`. */
  function sizes(page, { sizes, circles = [] }, alpha) {
    if (alpha <= 0) return;
    g.globalAlpha = alpha;
    for (const [x, y, z, r] of circles) {
      const [u, v] = page([x, y, z]), ring = Array.from({ length: 73 }, (_, i) => page([x + r * Math.cos(i * Math.PI / 36), y + r * Math.sin(i * Math.PI / 36), z])), d = Math.abs(ring[0][0] - u) * 0.2 + Math.abs(ring[0][1] - v) * 0.2;
      line(g, ring, { color: SOFT, width: 0.9, dash: PHANTOM });
      line(g, [[u - d, v], [u + d, v]], { color: SOFT, width: 0.9 }); line(g, [[u, v - d], [u, v + d]], { color: SOFT, width: 0.9 });
    }
    for (const s of sizes) {
      const a = page(s.a), b = page(s.b), at = page(s.at);
      if (Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1])) level(g, a, b, at[1], s.text, { size: 19 }); else upright(g, a, b, at[0], s.text, { size: 19 });
    }
  }

  /* Part numbers down the right side, each with a line to the corner of its part that is furthest right. */
  function balloons(page, open, alpha) {
    if (alpha <= 0) return;
    g.globalAlpha = alpha;
    const right = free.w - 30, space = Math.min(38, (free.h - 40) / rows.length);
    const list = rows.map(({ number, names }) => {
      const { points, move } = parts[names[0]];
      let best = [-Infinity];
      for (let j = 0; j < points.length; j += 3) { const p = page([points[j] + move[0] * open, points[j + 1] + move[1] * open, points[j + 2] + move[2] * open]); if (p[0] > best[0]) best = p; }
      return { number, names, tip: best };
    }).sort((a, b) => a.tip[1] - b.tip[1]);
    list.forEach((q, i) => { q.y = Math.max(q.tip[1] - 10, i ? list[i - 1].y + space : 22); });
    for (let i = list.length - 1, limit = free.h - 20; i >= 0; i--, limit -= space) list[i].y = Math.min(list[i].y, limit);
    for (const { number, names, tip, y } of list) balloon(g, number, [Math.min(right, Math.max(...list.map(q => q.tip[0])) + 56), y], tip, { lit: names.some(n => lit.includes(n)) });
  }

  /* ----- Moving: it glides to where the controls want it, and nothing runs once it is there ----- */

  function move() {
    let far = 0;
    for (const k in now) { const d = goal[k] - now[k]; now[k] += calm ? d : d * 0.16; far = Math.max(far, Math.abs(d)); }
    draw();
    busy = far > 0.0005 && visible;
    if (busy) requestAnimationFrame(move);
  }
  const wake = () => { if (visible && !busy) { busy = true; requestAnimationFrame(move); } };
  const plan = name => {
    goal.top = +(name === "top"); goal.side = +(name === "side");
    if (name) goal.turn = goal.tip = goal.open = goal.cut = apart.value = cutter.value = 0;
    for (const b of plans) b.setAttribute("aria-pressed", b.dataset.plan === name);
    wake();
  };
  for (const b of plans) b.addEventListener("click", () => plan(b.dataset.plan));
  apart.addEventListener("input", () => { goal.open = apart.value / 100; goal.cut = cutter.value = 0; plan(""); });           // one at a time: closed before it is cut
  cutter.addEventListener("input", () => { goal.cut = cutter.value / 100; goal.open = apart.value = 0; plan(""); });

  solid.addEventListener("pointerdown", e => { drag = [e.clientX, e.clientY]; solid.setPointerCapture(e.pointerId); });
  solid.addEventListener("pointermove", e => {
    if (!drag) return;
    goal.turn += (e.clientX - drag[0]) * 0.009;
    if (e.pointerType === "mouse") goal.tip = clip(goal.tip + (e.clientY - drag[1]) * 0.006, -0.5, 1.1);
    drag = [e.clientX, e.clientY];
    plan("");
  });
  for (const end of ["pointerup", "pointercancel"]) solid.addEventListener(end, () => { drag = null; });
  for (const { row, names } of rows) {
    row.addEventListener("pointerenter", () => { lit = names; draw(); });
    row.addEventListener("pointerleave", () => { lit = []; draw(); });
  }

  layout();
  root.classList.add("ready");
  new ResizeObserver(layout).observe(field);
  document.fonts?.load("18px Gidole").then(draw);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(field);
  root.scene = { now, goal, draw, layout, light(names) { lit = names; draw(); } };
}

for (const root of document.querySelectorAll("[data-viewer]")) near(root, () => loadModel(root.dataset.viewer).then(model => mount(root, model)).catch(error => console.warn("The 3D model did not load, the picture stays.", error)));
