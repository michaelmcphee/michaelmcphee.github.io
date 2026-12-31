/* Sheet 2: the real ball and beam rig on video, and the log of its own sensor drawn in time with it, where a laptop stood. */

import { SOFT, MARK, CENTRE, line, write, circle, hatched } from "./drawing.js";
import { sharpen, calm, near, inView } from "./stage.js";

const LOOP = 20, START = 12.4;                              // s: length of the video, and the moment in its still picture
const LIMITS = [100 - 67.5, 250 + 67.5];                    // mm: 45% of a 150 mm move past each target
const LOW = 20, HIGH = 330;                                 // mm at the bottom and the top of the plot

async function mountBeam(root) {
  const video = root.querySelector("video"), plot = root.querySelector("canvas"), button = root.querySelector("[data-pause]"), g = plot.getContext("2d");
  const run = await (await fetch(root.dataset.beam)).json(), last = run.tenths.length - 1;
  let W = 0, H = 0, now = START, wanted = !calm, visible = false;

  const position = t => { const i = Math.min(t * run.rate, last), a = Math.min(Math.floor(i), last - 1); return (run.tenths[a] + (run.tenths[a + 1] - run.tenths[a]) * (i - a)) / 10; };

  function draw() {
    if (!W) return;
    const small = W < 560, size = small ? 16 : 19, top = small ? 66 : 74, bottom = H - (small ? 34 : 44), left = small ? 46 : 84, right = W - (small ? 18 : 30);
    const X = t => left + (right - left) * t / LOOP, Y = mm => bottom - (bottom - top) * (mm - LOW) / (HIGH - LOW);
    g.clearRect(0, 0, W, H);
    g.lineJoin = g.lineCap = "round";
    write(g, small ? "Position of the ball, mm" : "Position of the ball in mm, from the rig's own sensor", small ? 14 : 24, small ? 32 : 36, { size });

    hatched(g, left, Y(HIGH), right - left, Y(LIMITS[1]) - Y(HIGH));                     // the limits for overshoot
    hatched(g, left, Y(LIMITS[0]), right - left, Y(LOW) - Y(LIMITS[0]));
    for (const mm of LIMITS) line(g, [[left, Y(mm)], [right, Y(mm)]]);
    write(g, "45% overshoot is the limit", right, Y(LIMITS[1]) + 21, { size: small ? 15 : 17, color: SOFT, align: "right" });
    for (let t = 0; t <= LOOP; t += 5) {
      line(g, [[X(t), bottom], [X(t), bottom + 6]]);
      write(g, t ? String(t) : "0 s", X(t), bottom + (small ? 24 : 28), { size: 16, color: SOFT, align: "center" });
    }
    const steps = [[0, run.target.at(-1)[1]]];
    for (const [t, mm] of run.target) steps.push([t, steps.at(-1)[1]], [t, mm]);
    line(g, [...steps, [LOOP, steps.at(-1)[1]]].map(([t, mm]) => [X(t), Y(mm)]), { width: 1.2, dash: CENTRE });
    write(g, "Target", right, Y(steps.at(-1)[1]) + (small ? 22 : 25), { size: small ? 15 : 17, color: SOFT, align: "right" });
    for (const mm of [100, 250]) write(g, String(mm), left - (small ? 7 : 12), Y(mm), { size: 16, color: SOFT, align: "right", middle: true });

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
    button.textContent = wanted ? "Pause" : "Play";
  }
  button.addEventListener("click", () => { wanted = !wanted; update(); });
  inView(root, e => { visible = e.isIntersecting; update(); }, { threshold: 0.15 });
  new ResizeObserver(() => { [W, H] = sharpen(plot, g); draw(); }).observe(plot);
  document.fonts?.load("18px Gidole").then(draw);
  root.scene = { position, get now() { return now; }, video };
}

for (const root of document.querySelectorAll("[data-beam]")) near(root, () => mountBeam(root));
