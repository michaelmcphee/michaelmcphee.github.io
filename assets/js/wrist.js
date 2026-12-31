/* Sheet 5: the wrist monitor. It opens up when it comes into view, with numbers that match the parts list, and two flat views with sizes. */

import { level, upright, balloon } from "./drawing.js";
import { Board, dress, spotlight, light, loadModel, angles, projector } from "./model.js";
import { sharpen, calm, near } from "./stage.js";

const ITEMS = ["lens mask", "display ribbon stiff foam", "battery", "body tray", "buttonR buttonL", "board chip switch j6 metal ppg", "back window", "screw insert", "cradle"].map(s => s.split(" "));
const mix = (a, b, k) => a + (b - a) * k, smooth = t => t * t * (3 - 2 * t);

function drawWrist(root, model) {
  const { T, view, parts } = model, field = root.querySelector(".field"), [solid, over] = field.querySelectorAll("canvas"), g = over.getContext("2d"), board = new Board(T, solid);
  const open = dress(model), flat = dress(model, { flat: true, skip: ["cradle"] }), scenes = { open: light(T, new T.Scene().add(open)), flat: new T.Scene().add(flat) };
  const rows = [...root.querySelectorAll(".parts tbody tr")];
  let W = 0, H = 0, at = {}, apart = calm ? 1 : 0, lit = -1, moving = false;

  function layout() {
    ({ width: W, height: H } = field.getBoundingClientRect());
    if (!W || !H) return;
    board.resize(W, H);
    sharpen(over, g, W, H);
    if (getComputedStyle(field).position === "absolute") {
      const o = field.getBoundingClientRect(), card = root.querySelector(".card").getBoundingClientRect(), words = root.querySelector(".words").getBoundingClientRect();
      const left = words.right - o.left, right = card.left - o.left, scale = Math.min((H - 76) / view.tall[1], (right - left - 86) / 76), top = card.top - o.top;
      at = { open: { at: [left + 14 + 38 * scale, H / 2 - 2], scale, box: [116 * scale, H - 50], numbers: right - 28 }, flat: { x: (right + W - 23) / 2 - 22, y: 82, scale: Math.min(4.7, (top - 150) / 55.4) } };
    } else if (W < 660) {
      const scale = Math.min(3.7, (W - 72) / 76), tall = view.tall[1] * scale;
      at = { open: { at: [18 + 38 * scale, 14 + tall / 2], scale, box: [116 * scale, tall + 20], numbers: W - 20 }, flat: { x: W / 2 - 24, y: tall + 74, scale: Math.min(4, (H - tall - 74 - 74) / 55.4) } };
    } else {
      const scale = Math.min((H - 24) / view.tall[1], W * 0.46 / 76);
      at = { open: { at: [22 + 38 * scale, H / 2], scale, box: [116 * scale, H], numbers: 22 + 76 * scale + 44 }, flat: { x: (22 + 76 * scale + 60 + W) / 2 - 20, y: 96, scale: Math.min(4.7, (H - 200) / 55.4) } };
    }
    draw();
  }

  function draw() {
    const k = smooth(apart), turn = angles(mix(view.azimuth[0], view.azimuth[1], k), mix(view.elevation[0], view.elevation[1], k));
    for (const [name, p] of Object.entries(open.parts)) p.group.position.set(...parts[name].move.map(v => v * k));
    spotlight(open, ITEMS[lit] || []);
    board.clear();
    const main = { ...at.open, ...turn, centre: view.centre, scale: at.open.scale * mix(1.3, 1, k) };
    board.view(scenes.open, main);

    // Flat views: from above, and from the side that faces the hand
    const { x, y, scale: s } = at.flat, plan = { at: [x, y + 21.4 * s], scale: s, box: [58 * s, 50 * s], eye: [0, 0, 1], up: [0, 1, 0], centre: [0, -2.1, 6] }, side = { ...plan, at: [x, y + 42.8 * s + 34 + 6.3 * s], box: [58 * s, 17 * s], eye: [0, -1, 0], up: [0, 0, 1], centre: [0, -2.1, 6.3] };
    const P = board.view(scenes.flat, plan), Q = board.view(scenes.flat, side), line = x + 24.4 * s + 34;
    g.clearRect(0, 0, W, H);
    level(g, P([-24.4, 19.3, 6]), P([24.4, 19.3, 6]), y - 32, "48.8");
    upright(g, P([24.4, 19.3, 6]), P([24.4, -23.5, 6]), line, "42.8");
    upright(g, Q([24.4, 0, 12.6]), Q([24.4, 0, 0]), line, "12.6");

    const shown = Math.min(1, Math.max(0, (apart - 0.75) * 4));
    if (!shown) return;
    g.globalAlpha = shown;
    const page = projector(main), right = main.numbers;
    const list = ITEMS.map(([name], i) => {                   // the corner of each part that is furthest to the right
      const { points, move } = parts[name];
      let best = [-Infinity];
      for (let j = 0; j < points.length; j += 3) { const p = page([points[j] + move[0] * k, points[j + 1] + move[1] * k, points[j + 2] + move[2] * k]); if (p[0] > best[0]) best = p; }
      return { i, tip: best };
    }).sort((a, b) => a.tip[1] - b.tip[1]);
    const space = Math.min(38, (H - 60) / 9);
    list.forEach((q, j) => { q.y = Math.max(q.tip[1] - 14, j ? list[j - 1].y + space : 30); });
    for (const { i, tip, y } of list) balloon(g, i + 1, [right, y], tip, { lit: i === lit });
    g.globalAlpha = 1;
  }

  function unfold() {
    if (moving || apart === 1) return;
    moving = true;
    let last = performance.now();
    requestAnimationFrame(function frame(now) {
      apart = Math.min(1, apart + Math.min(now - last, 50) / 1500);
      last = now;
      draw();
      if (apart < 1) requestAnimationFrame(frame); else moving = false;
    });
  }

  for (const row of rows) {                                   // pointing at a part in the list shows where it is
    const i = row.cells[0].textContent - 1;
    row.addEventListener("pointerenter", () => { lit = i; draw(); });
    row.addEventListener("pointerleave", () => { lit = -1; draw(); });
  }
  layout();
  new ResizeObserver(layout).observe(field);
  document.fonts?.load("18px Gidole").then(draw);
  new IntersectionObserver(([e], me) => { if (e.isIntersecting) { me.disconnect(); unfold(); } }, { threshold: 0.35 }).observe(field);
  root.scene = { get at() { return at; }, set apart(v) { apart = v; draw(); } };
}

for (const root of document.querySelectorAll("[data-wrist]")) near(root, () => loadModel(root.dataset.wrist).then(model => drawWrist(root, model)).catch(error => console.warn("The 3D model did not load.", error)));
