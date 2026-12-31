/* Sheet 3: the real ball and beam rig on video, with the log of its own sensor drawn where a laptop stood.
   The plot is the timeline of the video: moving along it moves the video. */

import { SHEET, INK, SOFT, FAINT, MARK, NAVY, CENTRE, line, write, circle, hatched, tag, widthOf } from "./drawing.js";
import { sharpen, calm, near } from "./stage.js";

const PICTURE = 1248, ZERO = 145.63, PER_MM = 2.2816;       // pixels: width of the video, and where a position in mm is in it
const LOOP = 20, START = 12.4;                              // s
const LIMITS = [100 - 67.5, 250 + 67.5];                    // mm: 45% of a 150 mm move past each mark
const LOW = 20, HIGH = 330;                                 // mm at the bottom and the top of the plot
const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

async function mountBeam(root) {
  const video = root.querySelector("video"), [above, plot] = root.querySelectorAll("canvas"), button = root.querySelector("[data-pause]"), f = above.getContext("2d"), g = plot.getContext("2d");
  const run = await (await fetch(root.dataset.beam)).json(), n = run.tenths.length;
  let now = START, wanted = !calm, visible = false, resume = 0, next = null, left = 0, right = 1;

  const wrap = t => ((t % LOOP) + LOOP) % LOOP;
  const position = t => { const i = wrap(t) * run.rate, a = Math.floor(i) % n; return (run.tenths[a] + (run.tenths[(a + 1) % n] - run.tenths[a]) * (i % 1)) / 10; };
  const goal = t => run.target.filter(([at]) => at <= wrap(t)).at(-1)?.[1] ?? run.target.at(-1)[1];

  /* ---------- Drawing ---------- */

  /* The two marks, on flags over the beam. The orange one is where the ball should be. */
  function flags() {
    const W = above.clientWidth, H = above.clientHeight, k = video.offsetWidth / PICTURE, size = W < 640 ? 17 : 19, half = size * 0.85;
    f.clearRect(0, 0, W, H);
    for (const mm of [100, 250]) {
      const on = mm === goal(now), x = video.offsetLeft + k * (ZERO + PER_MM * mm), y = 60 * k, w = widthOf(f, mm + " mm", size) + 20;
      line(f, [[x, y + half], [x, 102 * k]], { width: 2, color: on ? MARK : "#FFFFFF" });
      f.fillStyle = on ? MARK : "#FFFFFF";
      f.fillRect(x - w / 2, y - half, w, 2 * half);
      write(f, mm + " mm", x, y, { size, color: NAVY, align: "center", middle: true });
    }
  }

  function chart() {
    const W = plot.clientWidth, H = plot.clientHeight, small = W < 560, size = small ? 16 : 19, top = small ? 66 : 74, bottom = H - (small ? 34 : 44);
    left = small ? 46 : 84; right = W - (small ? 18 : 30);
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
    for (const mm of [100, 250]) write(g, String(mm), left - (small ? 7 : 12), Y(mm), { size, align: "right", middle: true });

    const all = run.tenths.map((v, i) => [X(i / run.rate), Y(v / 10)]), here = [X(now), Y(position(now))];
    line(g, all, { width: 1.6, color: FAINT });
    line(g, [...all.slice(0, Math.floor(now * run.rate) + 1), here], { width: small ? 2.6 : 3.2, color: MARK });
    circle(g, here, small ? 6 : 7, { fill: MARK, width: 0 });
    const text = position(now).toFixed(0) + " mm", over = here[0] + 16 + widthOf(g, text, size) + 18 > right;
    tag(g, text, here[0] + (over ? -16 : 16), here[1], { size, left: over });
  }

  function draw() {
    if (!plot.clientWidth) return;
    flags();
    chart();
    plot.setAttribute("aria-valuenow", now.toFixed(1));
    plot.setAttribute("aria-valuetext", `${now.toFixed(1)} seconds, ball at ${position(now).toFixed(0)} millimetres`);
  }
  function layout() { sharpen(above, f, above.clientWidth, above.clientHeight); sharpen(plot, g, plot.clientWidth, plot.clientHeight); draw(); }

  /* ---------- Playing ---------- */

  /* One plot for each frame of the video. */
  function frame(t, info) {
    if (video.paused) return;
    now = wrap(info ? info.mediaTime : video.currentTime);
    draw();
    follow();
  }
  const follow = () => video.requestVideoFrameCallback ? video.requestVideoFrameCallback(frame) : requestAnimationFrame(t => frame(t));
  video.addEventListener("play", follow);

  /* The whole clip goes into memory first, so that it can jump to any moment at once. */
  let loading = false;
  async function load() {
    if (loading) return;
    loading = true;
    const direct = video.dataset.src;
    video.addEventListener("loadedmetadata", () => { video.currentTime = now; update(); });
    try { video.src = URL.createObjectURL(await (await fetch(direct)).blob()); } catch { video.src = direct; }
    video.addEventListener("error", () => { if (video.src.startsWith("blob:")) video.src = direct; });
  }
  function update() {
    if (visible) load();
    if (visible && wanted && !resume && video.readyState) video.play().catch(() => {}); else video.pause();
    button.textContent = wanted ? "Pause" : "Play";
  }
  button.addEventListener("click", () => { wanted = !wanted; clearTimeout(resume); resume = 0; update(); });

  /* Moving along the plot. The video goes on by itself shortly after the last move. */
  function seek(t) {
    now = clip(t, 0, LOOP - 0.04);
    load();
    video.pause();
    if (video.seeking || !video.readyState) next = now; else video.currentTime = now;
    clearTimeout(resume);
    resume = setTimeout(() => { resume = 0; update(); }, 1100);
    draw();
  }
  video.addEventListener("seeked", () => { if (next !== null) { video.currentTime = next; next = null; } });
  const time = e => (e.clientX - plot.getBoundingClientRect().left - left) / (right - left) * LOOP;
  plot.addEventListener("pointermove", e => { if (e.pointerType === "mouse" || e.buttons) seek(time(e)); });
  plot.addEventListener("pointerdown", e => seek(time(e)));
  plot.addEventListener("keydown", e => {
    const by = { ArrowLeft: -0.25, ArrowDown: -0.25, ArrowRight: 0.25, ArrowUp: 0.25, PageDown: -2, PageUp: 2 }[e.key];
    if (!by && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    seek(e.key === "Home" ? 0 : e.key === "End" ? LOOP : now + by);
  });

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); }, { threshold: 0.15 }).observe(root);
  new ResizeObserver(layout).observe(root);
  document.fonts?.load("18px Gidole").then(draw);
  layout();
  update();
  root.scene = { seek, position, get now() { return now; }, video };
}

for (const root of document.querySelectorAll("[data-beam]")) near(root, () => mountBeam(root));
