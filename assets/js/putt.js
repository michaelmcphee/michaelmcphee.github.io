/* 90 real putts and the model fitted to them. Every ball starts at the left edge, at the height of its launch speed, and rolls until the model stops it. */

import { line, write, circle, SHEET, INK, SOFT, FAINT, MARK, NUMBER } from "./drawing.js";
import { stage, sharpen, calm, TICK } from "./stage.js";

const SLOW = 1.85, FAST = 3.15, FAR = 6, REST = 1.6;                   // m/s, m, and seconds between putts

async function mountPutts(root) {
  const { mu, rho, putts } = await (await fetch(root.dataset.putt)).json(), canvas = root.querySelector("canvas"), g = canvas.getContext("2d"), result = root.querySelector("[data-result]");
  const slowing = v => 5 / 7 * 9.81 * (mu + rho * v);
  const roll = v => { let x = 0; for (const h = 1 / 240; v > 0; v -= slowing(v) * h) x += v * h; return x; };
  const curve = Array.from({ length: 40 }, (_, i) => { const v = SLOW + (FAST - SLOW) * i / 39; return [roll(v), v]; });
  let W = 0, H = 0, small = false, X, Y, ball = null, count = 0;

  function putt(launch, real = null) {
    ball = { launch, real, x: 0, v: launch, rest: 0, end: roll(launch) };
    result.textContent = "";
    if (calm) { ball.x = ball.end; ball.v = 0; tell(); }
  }
  function tell() {
    const { launch, end, real } = ball;
    result.textContent = real ? `${launch.toFixed(2)} m/s: predicted ${end.toFixed(2)} m, measured ${real.toFixed(2)} m` : `${launch.toFixed(2)} m/s: predicted ${end.toFixed(2)} m`;
  }
  function next() { const [v, d] = putts[(count += 37) % putts.length]; putt(v, d); }     // jumps between the three groups

  function layout(w, h) {
    W = w; H = h; small = w < 560;
    sharpen(canvas, g, W, H);
    const x0 = small ? 44 : 76, x1 = w - (small ? 16 : 34), y0 = small ? 56 : 74, y1 = h - 50;
    X = d => x0 + d / FAR * (x1 - x0);
    Y = v => y1 - (v - SLOW) / (FAST - SLOW) * (y1 - y0);
  }
  function step() {
    if (ball.v > 0) {
      ball.x += ball.v * TICK;
      ball.v = Math.max(0, ball.v - slowing(ball.v) * TICK);
      if (!ball.v) { ball.x = ball.end; tell(); }
    } else if ((ball.rest += TICK) > REST) next();
  }
  function draw() {
    g.clearRect(0, 0, W, H);
    write(g, small ? "Launch speed, m/s" : "Launch speed in m/s", small ? 14 : 28, small ? 30 : 38, { size: small ? 17 : 19 });
    for (let v = 2; v <= 3.01; v += 0.2) {
      line(g, [[X(0), Y(v)], [X(FAR), Y(v)]], { color: FAINT });
      write(g, v.toFixed(1), X(0) - 9, Y(v) + 5, { size: 15, align: "right", color: SOFT });
    }
    line(g, [[X(0), Y(FAST)], [X(0), Y(SLOW)], [X(FAR), Y(SLOW)]], { width: 1.4 });
    for (let d = 0; d <= FAR; d++) {
      line(g, [[X(d), Y(SLOW)], [X(d), Y(SLOW) + 6]], { width: 1.2 });
      write(g, d === FAR ? (small ? "6 m" : "6 m rolled") : `${d}`, X(d), Y(SLOW) + 26, { size: 15, align: d === FAR ? "right" : "center", color: SOFT });
    }
    for (const [v, d] of putts) circle(g, [X(d), Y(v)], small ? 2.4 : 3.2, { color: INK, width: 1.1 });
    line(g, curve.map(([d, v]) => [X(d), Y(v)]), { color: MARK, width: 2.4 });
    const end = X(curve[39][0]); write(g, "Model", end + (W - end < 70 ? -14 : 10), Y(FAST) + 12, { color: NUMBER, align: W - end < 70 ? "right" : "left" });

    const y = Y(ball.launch), x = X(ball.x), r = small ? 7 : 9;
    line(g, [[X(0), y], [x, y]], { width: 1.2 });
    if (ball.real) circle(g, [X(ball.real), y], r - 1, { color: MARK, width: 2 });
    circle(g, [x, y], r, { fill: INK, width: 0 });
    g.beginPath(); g.arc(x, y, r * 0.55, ball.x / 0.0427, ball.x / 0.0427 + 2); g.lineWidth = 1.6; g.strokeStyle = SHEET; g.stroke();          // it rolls as far as a real ball would
  }
  next();
  const loop = stage(root, { layout, step, draw });
  canvas.addEventListener("click", e => {
    const v = SLOW + (Y(SLOW) - (e.clientY - canvas.getBoundingClientRect().top)) / (Y(SLOW) - Y(FAST)) * (FAST - SLOW);
    if (v < SLOW || v > FAST) return;
    putt(v);
    if (calm) draw(); else loop.play();
  });
}

document.querySelectorAll("[data-putt]").forEach(mountPutts);
