/* Sheet 2: the real ball and beam rig on video, and the logged ball position drawn in time with it, where a laptop stood.
   The plot also shows the limits of the lab: 45% overshoot, and a band around each setpoint for the steady-state error. */

import { SOFT, MARK, SEEN, CENTRE, line, write, circle, hatched, widthOf } from "./drawing.js";
import { sharpen, calm, near, inView, clickable } from "./stage.js";

const LOOP = 20, START = 12.4;                              // s: length of the video, and the moment in its still picture
const OVER = 67.5;                                          // mm: 45% of a 150 mm step
const BAND = { 100: 6, 250: 10 };                           // mm: allowed steady-state error at each setpoint
const LOW = 6, HIGH = 344;                                  // mm at the bottom and the top of the plot

async function mountBeam(root) {
  const video = root.querySelector("video"), plot = root.querySelector("canvas"), button = root.querySelector("[data-pause]"), g = plot.getContext("2d");
  const run = await (await fetch(root.dataset.beam)).json(), last = run.tenths.length - 1;
  let W = 0, H = 0, now = START, wanted = !calm, visible = false;

  const position = t => { const i = Math.min(t * run.rate, last), a = Math.min(Math.floor(i), last - 1); return (run.tenths[a] + (run.tenths[a + 1] - run.tenths[a]) * (i - a)) / 10; };

  function draw() {
    if (!W) return;
    const small = W < 560, size = small ? 16 : 19, top = small ? 76 : 88, bottom = H - (small ? 34 : 44), left = small ? 46 : 84, right = W - (small ? 18 : 30);
    const X = t => left + (right - left) * t / LOOP, Y = mm => bottom - (bottom - top) * (mm - LOW) / (HIGH - LOW);
    g.clearRect(0, 0, W, H);
    g.lineJoin = g.lineCap = "round";
    const text = small ? 15 : 17, row = small ? 57 : 65, start = small ? 14 : 24;
    write(g, small ? "Ball position (mm)" : "Ball position (mm), from the resistive strip on the beam", start, small ? 32 : 36, { size });
    let x = start;                                            // the legend, below the title
    for (const [name, swatch] of [
      [small ? "Overshoot limit" : "Overshoot limit, 45%", (...box) => { hatched(g, ...box); line(g, [[box[0], box[1] + box[3]], [box[0] + box[2], box[1] + box[3]]], { width: 1.5 }); }],
      [small ? "Steady-state limit" : "Steady-state error limit", (...box) => { g.fillStyle = SEEN; g.fillRect(...box); }],
    ]) {
      swatch(x, row - 13, 22, 14);
      write(g, name, x + 30, row, { size: text, color: SOFT });
      x += 30 + widthOf(g, name, text) + (small ? 18 : 30);
    }

    const steps = run.target.map(([t, mm], i) => ({ t, mm, end: run.target[i + 1]?.[0] ?? LOOP, up: mm > 175 }));
    for (const { t, mm, end, up } of [{ t: 0, mm: 100, end: steps[0].t }, ...steps]) {
      g.fillStyle = SEEN;
      g.fillRect(X(t), Y(mm + BAND[mm]), X(end) - X(t), Y(mm - BAND[mm]) - Y(mm + BAND[mm]));
      if (up === undefined) continue;                         // before the first step there is nothing to overshoot
      const limit = Y(up ? mm + OVER : mm - OVER), edge = Y(up ? HIGH : LOW);
      hatched(g, X(t), Math.min(limit, edge), X(end) - X(t), Math.abs(edge - limit));
      line(g, [[X(t), limit], [X(end), limit]], { width: 1.5 });
    }
    for (let t = 0; t <= LOOP; t += 5) {
      line(g, [[X(t), bottom], [X(t), bottom + 6]]);
      write(g, t ? String(t) : "0 s", X(t), bottom + (small ? 24 : 28), { size: 16, color: SOFT, align: "center" });
    }
    line(g, [[0, 100], ...steps.flatMap(({ t, mm }) => [[t, 350 - mm], [t, mm]]), [LOOP, steps.at(-1).mm]].map(([t, mm]) => [X(t), Y(mm)]), { width: 1.2, dash: CENTRE });
    write(g, "Setpoint", right, Y(steps.at(-1).mm) + (small ? 26 : 29), { size: text, color: SOFT, align: "right" });
    for (const mm of [100, 250]) {
      write(g, String(mm), left - (small ? 7 : 12), Y(mm), { size: 16, color: SOFT, align: "right", middle: true });
      write(g, `±${BAND[mm]}`, left - (small ? 7 : 12), Y(mm) + 18, { size: 15, color: SOFT, align: "right", middle: true });
    }

    const here = [X(now), Y(position(now))];
    line(g, [...run.tenths.slice(0, Math.floor(now * run.rate) + 1).map((v, i) => [X(i / run.rate), Y(v / 10)]), here], { width: small ? 2.6 : 3.2, color: MARK });
    circle(g, here, small ? 6 : 7, { fill: MARK, width: 0 });
  }

  /* One plot for each frame of the video. */
  let waiting = false;
  function follow() {
    if (waiting) return;
    waiting = true;
    const next = (t, info) => {
      waiting = false;
      now = (info ? info.mediaTime : video.currentTime) % LOOP;
      draw();
      if (!video.paused) follow();
    };
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(next); else requestAnimationFrame(t => next(t));
  }
  video.addEventListener("play", follow);
  video.addEventListener("loadedmetadata", () => { video.currentTime = START; }, { once: true });

  function update() {
    if (visible && !video.src) video.src = video.dataset.src;
    if (visible && wanted) video.play().catch(() => {}); else video.pause();
    name(wanted);
  }
  const name = clickable([video, plot], button, () => { wanted = !wanted; update(); });
  inView(root, e => { visible = e.isIntersecting; update(); }, { threshold: 0.15 });
  new ResizeObserver(() => { [W, H] = sharpen(plot, g); draw(); }).observe(plot);
  document.fonts?.load("18px Gidole").then(draw);
  root.scene = { position, get now() { return now; }, video };
}

for (const root of document.querySelectorAll("[data-beam]")) near(root, () => mountBeam(root));
