/* The real ball and beam rig on video, with its own sensor data drawn under it like a chart recorder.
   The horizontal scale of the plot is the beam itself, so the trace hangs straight below the ball. */

import { line, shape, write as label, arrowhead, INK, MARK, GREY } from "./drawing.js";
import { sharpen, calm } from "./stage.js";

const UNITS = 1364, PER_MM = 2.852, ZERO = 202.04;       // video pixels, and where a position in mm sits on them
const TARGETS = [100, 250], BAND = { 100: 6, 250: 10 };  // mm, with the allowed error at rest
const LIMITS = [100 - 67.5, 250 + 67.5];                 // 45% of a 150 mm step past each target
const WINDOW = 8, LOOP = 20;                             // seconds on the chart, and in the video

export async function mountBeam(root) {
  const video = root.querySelector("video"), canvas = root.querySelector("canvas"), button = root.parentElement.querySelector("[data-pause]"), g = canvas.getContext("2d");
  const run = await (await fetch(root.dataset.beam)).json(), n = run.tenths.length;
  let W = 0, H = 0, now = 95 / 30, hover = null, wanted = !calm, near = false;

  const wrap = t => ((t % LOOP) + LOOP) % LOOP;
  const position = t => { const i = wrap(t) * run.rate, a = Math.floor(i) % n; return (run.tenths[a] + (run.tenths[(a + 1) % n] - run.tenths[a]) * (i % 1)) / 10; };
  const target = t => { t = wrap(t); let v = run.target.at(-1)[1]; for (const [at, mm] of run.target) if (t >= at) v = mm; return v; };

  /* How far the ball goes past each target, and when. */
  const peaks = run.target.map(([at, mm]) => {
    const out = mm === 250 ? 1 : -1;
    let best = { past: -Infinity };
    for (let t = 0.8; t < 4.5; t += 1 / run.rate) { const past = (position(at + t) - mm) * out; if (past > best.past) best = { time: at + t, past, mm }; }
    return best;
  });

  function layout() {
    [W, H] = sharpen(canvas, g);
    draw();
  }

  const write = (text, x, y, { size = small() ? 15 : 17, halo, ...rest } = {}) => label(g, text, x, y, { size, halo: halo && "#FFFFFF", ...rest });
  const small = () => W < 640;
  /* Thin line with a zigzag, the drafting sign for a part that is cut off. */
  const cut = (a, b) => {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], v = [-u[1], u[0]], z = small() ? 4 : 7, p = (s, o) => [a[0] + u[0] * s + v[0] * o, a[1] + u[1] * s + v[1] * o];
    line(g, [a, p(d / 2 - z, 0), p(d / 2 - z / 2, -z), p(d / 2 + z / 2, z), p(d / 2 + z, 0), b], { width: 1 });
  };

  function draw() {
    if (!W) return;
    const k = W / UNITS, strip = video.offsetTop, X = mm => (ZERO + PER_MM * mm) * k, Y = v => strip + v * k;
    const top = Y(236) + 6, rate = (H - top - 6) / WINDOW, right = 1062 * k, left = X(small() ? 4 : -8);
    const at = position(now);
    g.clearRect(0, 0, W, H);

    // Gauge above the beam: both targets, and the overshoot limits as hatched stops
    const y = strip - (small() ? 12 : 20), stop = small() ? 9 : 13;
    line(g, [[X(12), y], [X(338), y]], { width: 1 });
    [[X(12), X(LIMITS[0])], [X(LIMITS[1]), X(338)]].forEach(([a, b]) => {
      g.save(); g.beginPath(); g.rect(a, y - stop, b - a, stop); g.clip(); g.beginPath();
      for (let x = a - stop; x < b; x += 5) { g.moveTo(x, y); g.lineTo(x + stop, y - stop); }
      g.strokeStyle = INK; g.lineWidth = 1; g.stroke(); g.restore();
      g.strokeStyle = INK; g.lineWidth = 1; g.strokeRect(a, y - stop, b - a, stop);
    });
    const limit = small() ? "45%" : W < 1150 ? "45% limit" : "Overshoot limit, 45%";
    write(limit, X(338), y - stop - 9, { align: "right" });
    write(limit, X(12), y - stop - 9);
    for (const mm of TARGETS) {
      line(g, [[X(mm), y - stop], [X(mm), y]], { width: 1.4 });
      write((mm / 1000).toFixed(2) + " m", X(mm), y - stop - 9, { align: "center" });
    }
    const aim = X(target(now));
    line(g, [[aim, y - stop], [aim, y]], { width: 4 });
    shape(g, [[X(at), y + 1], [X(at) - 6, y + 11], [X(at) + 6, y + 11]], MARK, 0);

    // Where the photo was cut
    cut([72 * k, Y(217)], [204 * k, Y(217)]);
    cut([976 * k, Y(217)], [1082 * k, Y(217)]);
    cut([1082 * k, Y(217)], [1082 * k, Y(597)]);

    // Time grid, newest at the top
    for (let s = 2; s <= WINDOW; s += 2) {
      const v = top + s * rate;
      if (v > H - 3) continue;
      line(g, [[left, v], [right, v]], { width: 1, color: "#DEE5E4" });
      write(`${s} s ago`, left, v - 6, { color: GREY, size: small() ? 14 : 15 });
    }
    g.save();
    g.beginPath(); g.rect(0, top, right + 12, H - top); g.clip();
    const steps = [];                                       // the target over the window, as [seconds ago, mm] corners
    let last = target(now);
    steps.push([0, last]);
    for (let s = 0; s <= WINDOW; s += 0.02) { const v = target(now - s); if (v !== last) { steps.push([s, last], [s, v]); last = v; } }
    steps.push([WINDOW, last]);
    shape(g, [...steps.map(([s, mm]) => [X(mm - BAND[mm]), top + s * rate]), ...[...steps].reverse().map(([s, mm]) => [X(mm + BAND[mm]), top + s * rate])], "#E4EAE9", 0);
    line(g, steps.map(([s, mm]) => [X(mm), top + s * rate]), { width: 1.2 });
    const trace = [];
    for (let s = 0; s <= WINDOW; s += 1 / run.rate) trace.push([X(position(now - s)), top + s * rate]);
    g.lineJoin = "round";
    line(g, trace, { color: MARK, width: small() ? 2 : 2.75 });
    for (const p of peaks) {                                // label each overshoot as it scrolls past
      const age = wrap(now - p.time);
      if (age < 0.35 || age > WINDOW - 0.3) continue;
      const v = top + age * rate, inner = p.mm === 250 ? -1 : 1, x = X(p.mm) + inner * (small() ? 9 : 34);
      if (!small()) { line(g, [[X(p.mm) + inner * 5, v], [x - inner * 6, v]], { width: 0.9 }); arrowhead(g, [x, v], [X(p.mm) + inner * 5, v], 8); }
      write(`${p.past.toFixed(1)} mm past${small() ? "" : " the target"}`, x, v + (small() ? -5 : 5), { align: inner < 0 ? "right" : "left", halo: true });
    }
    g.restore();

    line(g, [[X(at), Y(176)], [X(at), top]], { color: MARK, width: 1 });
    if (hover !== null && hover > top && hover < H) {
      const s = (hover - top) / rate, v = position(now - s), x = X(v);
      line(g, [[left, hover], [right, hover]], { width: 0.8, color: GREY });
      g.beginPath(); g.arc(x, hover, 5, 0, 7); g.fillStyle = MARK; g.fill(); g.lineWidth = 2; g.strokeStyle = "#FFFFFF"; g.stroke();
      write(`${(v / 1000).toFixed(3)} m`, x + 14, hover - 9, { halo: true, size: 19 });
    }
  }

  /* Draw in step with the video, one plot for each video frame when the browser can tell us about them. */
  const frame = (t, info) => { now = info ? info.mediaTime : video.currentTime; draw(); next(); };
  const next = () => { if (!video.paused) video.requestVideoFrameCallback ? video.requestVideoFrameCallback(frame) : requestAnimationFrame(t => frame(t)); };
  video.addEventListener("play", next);
  function update() {
    if (near && !video.src) video.src = video.dataset.src;
    if (near && wanted) video.play().catch(() => { wanted = false; button.textContent = "Play"; }); else video.pause();
    button.textContent = wanted ? "Pause" : "Play";
  }
  button.addEventListener("click", () => { wanted = !wanted; update(); });
  canvas.addEventListener("pointermove", e => { hover = e.clientY - canvas.getBoundingClientRect().top; if (video.paused) draw(); });
  canvas.addEventListener("pointerleave", () => { hover = null; if (video.paused) draw(); });
  new IntersectionObserver(([e]) => { near = e.isIntersecting; update(); }, { rootMargin: "200px" }).observe(root);
  new ResizeObserver(layout).observe(canvas);
  document.fonts?.load("18px Gidole").then(draw);
  layout();
}

document.querySelectorAll("[data-beam]").forEach(mountBeam);
