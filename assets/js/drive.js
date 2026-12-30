/* Two real runs of the TurtleBot through the lab course, replayed from its log on the map it made of the room. */

import { Camera, line, write, INK, MARK, GREY } from "./drawing.js";
import { stage, calm, TICK } from "./stage.js";

const SPEED = 4, PLAN = 1, HOLD = 2.6, FADE = 0.5, RADIUS = 0.17;      // times the real speed, seconds, and metres

const pairs = (flat, unit) => Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i] / unit, flat[2 * i + 1] / unit]);
const clip = v => Math.min(1, Math.max(0, v));

async function mountDrive(root) {
  const data = await (await fetch(root.dataset.drive)).json(), g = root.querySelector("canvas").getContext("2d"), cam = new Camera();
  const runs = data.runs.map(r => ({ plan: pairs(r.plan, 100), driven: pairs(r.driven, 1000), turn: r.turn, rate: r.rate, time: (r.turn.length - 1) / r.rate / SPEED }));
  const walls = Array.from({ length: data.walls.length / 3 }, (_, i) => { const [x, y, n] = data.walls.slice(3 * i, 3 * i + 3); return [data.origin[0] + x * data.cell, data.origin[1] + y * data.cell, n * data.cell]; });
  let W = 0, H = 0, now = 0, t = calm ? PLAN + runs[0].time : 0;

  function layout(w, h) {
    W = w; H = h;
    const inRoom = walls.filter(([x]) => x > -0.5), xs = inRoom.flatMap(([x, , n]) => [x, x + n]), ys = inRoom.map(([, y]) => y), edge = W * 0.045;
    cam.fit([[Math.min(...xs, -RADIUS), Math.min(...ys)], [Math.max(...xs), Math.max(...ys) + data.cell]], [edge, edge, W - edge, H - edge]);
  }

  function step() {
    t += TICK;
    if (t > PLAN + runs[now].time + HOLD + FADE) { now = (now + 1) % runs.length; t = 0; }
  }

  function draw(k) {
    const { plan, driven, turn, rate, time } = runs[now], u = t + (k - 1) * TICK, s = Math.max(0, u - PLAN), m = cam.scale, thin = Math.max(1.4, m * 0.02);
    g.clearRect(0, 0, W, H);
    g.fillStyle = INK;
    for (const [x, y, n] of walls) { const [a, b] = cam.at(x, y + data.cell); g.fillRect(a - 0.3, b - 0.3, n * m + 0.6, data.cell * m + 0.6); }

    const bar = cam.at(0, -2.05);                                     // scale
    line(g, [[bar[0], bar[1] - 5], bar, [bar[0] + m, bar[1]], [bar[0] + m, bar[1] - 5]], { width: 1 });
    write(g, "1 m", bar[0] + m / 2, bar[1] - 8, { align: "center", size: 16 });

    g.globalAlpha = 1 - clip((s - time - HOLD) / FADE);
    const shown = plan.slice(0, Math.max(2, Math.ceil(clip(u / PLAN) * plan.length))).map(p => cam.at(...p)), goal = cam.at(...plan.at(-1)), start = cam.at(0, 0), r = m * 0.13;
    line(g, shown, { width: thin, dash: [m * 0.12, m * 0.05, m * 0.03, m * 0.05] });
    for (const [dx, dy] of [[1, 0], [0, 1]]) line(g, [[goal[0] - dx * r * 1.5, goal[1] - dy * r * 1.5], [goal[0] + dx * r * 1.5, goal[1] + dy * r * 1.5]], { width: 1.2 });
    g.beginPath(); g.arc(...goal, r, 0, 7); g.lineWidth = 1.4; g.strokeStyle = INK; g.stroke();
    write(g, "Goal", goal[0] - r * 1.5, goal[1] + r * 2.4, { align: "right", halo: "#FFFFFF" });

    const f = Math.min(s * SPEED * rate, driven.length - 1), i = Math.min(Math.floor(f), driven.length - 2), mix = (a, b) => a + (b - a) * (f - i);
    const x = mix(driven[i][0], driven[i + 1][0]), y = mix(driven[i][1], driven[i + 1][1]), way = mix(turn[i], turn[i + 1]);
    line(g, [...driven.slice(0, i + 1), [x, y]].map(p => cam.at(...p)), { color: MARK, width: thin * 1.5 });
    if (s > 0.2) { g.beginPath(); g.arc(...start, 3.5, 0, 7); g.fillStyle = INK; g.fill(); }

    const c = cam.at(x, y), R = RADIUS * m;                            // the robot from above
    g.save();
    g.translate(...c); g.rotate(-way);
    g.beginPath(); g.arc(0, 0, R, 0, 7); g.fillStyle = "#FFFFFF"; g.fill(); g.lineWidth = 1.6; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.arc(0, 0, R * 0.76, -0.95, 0.95); g.lineWidth = Math.max(1.6, R * 0.13); g.strokeStyle = MARK; g.stroke();
    g.beginPath(); g.arc(-R * 0.2, 0, R * 0.3, 0, 7); g.fillStyle = INK; g.fill();
    g.restore();
    g.globalAlpha = 1;
  }
  stage(root, { layout, step, draw });
}

document.querySelectorAll("[data-drive]").forEach(mountDrive);
