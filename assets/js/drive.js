/* Sheet 5: real runs of the TurtleBot, the harder one first, replayed from its log on a floor plan.
   The walls are traced from the map the robot made of the room. */

import { Camera, SHEET, INK, SOFT, FAINT, MARK, CENTRE, line, write, circle, target, level, upright, hatchFill } from "./drawing.js";
import { stage, sharpen, calm, near, TICK } from "./stage.js";

const SPEED = 4, PLAN = 1, HOLD = 2.6, FADE = 0.5, RADIUS = 0.17;      // times the real speed, seconds, and metres
const TURN = 18.4 * Math.PI / 180;                                     // the robot started at an angle to the walls
const THICK = 0.075;                                                   // m, walls

/* In metres, with the walls square to the sheet. */
const WALLS = [
  [[5.8, 3.42], [0.25, 3.42], [0.25, 1.1], [0.58, 0.79]], [[0.13, -0.38], [5.62, -0.38], [5.64, 0.4], [5.74, 1.3], [5.75, 2.29]],
  [[3.96, 3.42], [4.02, 2.6], [4.12, 2.3], [4.27, 2.08], [4.6, 1.87]], [[2, -0.38], [2.1, 0], [2.2, 0.55], [2.34, 0.88], [2.5, 1.04], [2.73, 1.22]], [[3.78, -0.38], [3.8, 0.6]],
];
const BOX = [[1.49, 2.06], [1.76, 1.71], [1.36, 1.66]], CONES = [[2.68, 2.43], [4.57, 1.12]];
const ROOM = [[-0.2, -0.42], [5.8, 3.46]];

const pairs = (flat, unit) => Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i] / unit, flat[2 * i + 1] / unit]);
const clip = v => Math.min(1, Math.max(0, v));

async function mountDrive(root) {
  const data = await (await fetch(root.dataset.drive)).json(), canvas = root.querySelector("canvas"), g = canvas.getContext("2d"), under = document.createElement("canvas"), u = under.getContext("2d");
  const plan = new Camera(), log = new Camera();                       // for the floor plan, and for the robot's own coordinates
  const runs = data.runs.map(r => ({ plan: pairs(r.plan, 100), driven: pairs(r.driven, 1000), turn: r.turn, rate: r.rate, time: (r.turn.length - 1) / r.rate / SPEED }));
  let W = 0, H = 0, now = 0, t = calm ? PLAN + runs[0].time : 0;

  function layout(w, h) {
    W = w; H = h;
    const tall = H > W, [[x0, y0], [x1, y1]] = ROOM;
    plan.turn(tall ? Math.PI / 2 : 0, Math.PI / 2).fit([[x0, y0], [x1, y1], [x0, y1], [x1, y0]], tall ? [16, 40, W - 20, H - 78] : [4, 14, W - 62, H - 74]);
    log.turn(plan.azimuth - TURN, Math.PI / 2);
    Object.assign(log, { scale: plan.scale, ox: plan.ox, oy: plan.oy });
    sharpen(under, u, W, H);
    sharpen(canvas, g, W, H);
    room(tall);
  }

  /* Everything that stays where it is. */
  function room(tall) {
    const m = plan.scale, at = p => plan.at(...p), wall = m * THICK, legend = H - (tall ? 12 : 16);
    u.clearRect(0, 0, W, H);
    for (let x = 1; x < 6; x++) for (let y = 0; y < 4; y++) {          // a cross every metre
      const [a, b] = at([x, y]);
      line(u, [[a - 4, b], [a + 4, b]], { color: FAINT }); line(u, [[a, b - 4], [a, b + 4]], { color: FAINT });
    }
    u.lineJoin = "miter"; u.lineCap = "butt";
    for (const [width, color] of [[wall + 1.6, INK], [wall - 1.4, hatchFill(u, { step: 5 })]]) for (const w of WALLS) {
      const ends = w.map(at), a = ends[0], b = ends.at(-1), grow = width > wall ? 0 : -1.5;              // the ink closes the ends
      const pull = (p, q) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); return [p[0] + (p[0] - q[0]) / d * grow, p[1] + (p[1] - q[1]) / d * grow]; };
      line(u, [pull(a, ends[1]), ...ends.slice(1, -1), pull(b, ends.at(-2))], { width, color });
    }
    line(u, BOX.map(at), { close: true, width: 1.2 });
    for (const c of CONES) { circle(u, at(c), 0.11 * m, { width: 1.2 }); circle(u, at(c), 0.045 * m, { width: 1 }); }
    const size = { size: 17 }, low = [at([0.25, -0.42]), at([5.62, -0.42])], side = [at([5.8, 3.42]), at([5.8, -0.38])];
    if (tall) level(u, side[1], side[0], side[0][1] + 30, "3.8 m", size);
    else { level(u, low[0], low[1], low[0][1] + 32, "5.4 m", size); upright(u, side[0], side[1], side[0][0] + 34, "3.8 m", size); }
    const x = tall ? 16 : low[0][0];
    line(u, [[x, legend - 5], [x + 44, legend - 5]], { width: 1.5, dash: CENTRE }); write(u, "Planned", x + 53, legend, { size: 16 });
    line(u, [[x + 126, legend - 5], [x + 164, legend - 5]], { width: 3, color: MARK }); write(u, "Driven", x + 173, legend, { size: 16 });
    write(u, tall ? `${SPEED}× speed` : `${SPEED}× real speed`, tall ? W - 14 : low[1][0], legend, { size: 16, color: SOFT, align: "right" });
  }

  function step() {
    t += TICK;
    if (t > PLAN + runs[now].time + HOLD + FADE) { now = (now + 1) % runs.length; t = 0; }
  }

  function draw(k) {
    const { plan: path, driven, turn, rate, time } = runs[now], q = t + (k - 1) * TICK, s = Math.max(0, q - PLAN), m = log.scale, at = p => log.at(...p);
    g.clearRect(0, 0, W, H);
    g.drawImage(under, 0, 0, W, H);
    g.globalAlpha = 1 - clip((s - time - HOLD) / FADE);
    g.lineJoin = "round";
    const goal = at(path.at(-1)), start = at([0, 0]);
    line(g, path.slice(0, Math.max(2, Math.ceil(clip(q / PLAN) * path.length))).map(at), { width: 1.5, dash: CENTRE });
    target(g, goal, { r: m * 0.1, width: 1.8 });
    if (H > W || goal[1] + m * 0.1 + 34 > H) write(g, "Goal", goal[0] - m * 0.1 - 14, goal[1] + 6, { align: "right", halo: SHEET }); else write(g, "Goal", goal[0], goal[1] + m * 0.1 + 26, { align: "center", halo: SHEET });     // off the planned path and on the map
    if (H > W) write(g, "Start", start[0], start[1] - m * 0.2 - 6, { align: "center", halo: SHEET }); else write(g, "Start", start[0], start[1] + m * 0.2 + 16, { align: "center", halo: SHEET });

    const f = Math.min(s * SPEED * rate, driven.length - 1), i = Math.min(Math.floor(f), driven.length - 2), mix = (a, b) => a + (b - a) * (f - i);
    const x = mix(driven[i][0], driven[i + 1][0]), y = mix(driven[i][1], driven[i + 1][1]), way = mix(turn[i], turn[i + 1]), here = at([x, y]), R = RADIUS * m;
    line(g, [...driven.slice(0, i + 1).map(at), here], { color: MARK, width: 3 });
    if (s > 0.2) circle(g, start, 3.5, { fill: INK, width: 0 });

    g.save();                                                          // the robot from above, with its lidar at the back
    g.translate(...here); g.rotate(log.azimuth - way);
    circle(g, [0, 0], R, { fill: SHEET, width: 1.6 });
    g.beginPath(); g.arc(0, 0, R * 0.78, -0.95, 0.95); g.lineWidth = Math.max(2, R * 0.14); g.strokeStyle = MARK; g.stroke();
    circle(g, [-R * 0.2, 0], R * 0.32, { fill: INK, width: 0 });
    g.restore();
    g.globalAlpha = 1;
  }
  const away = () => { if (!calm) now = t = 0; };                    // it starts over with the harder run
  stage(root, { share: 0.5, layout, step, draw, away, replay: true });
  root.scene = { step, draw };
}

for (const root of document.querySelectorAll("[data-drive]")) near(root, () => mountDrive(root));
