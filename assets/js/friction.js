/* Ball position around the target before and after the friction fix. Four moves each, from the rig's own log. */

import { line, write, circle, SHEET, INK, SOFT, FAINT, MARK, NUMBER } from "./drawing.js";
import { sharpen } from "./stage.js";

const SPAN = 8, LOW = -40, HIGH = 12;                       // seconds, and mm from the target

async function mountFriction(root) {
  const canvas = root.querySelector("canvas"), g = canvas.getContext("2d"), run = await (await fetch(root.dataset.friction)).json();
  let W = 0, H = 0, hover = null;

  const mean = (moves, i) => moves.reduce((sum, m) => sum + m[i], 0) / moves.length / 10;
  const signed = v => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)} mm`;

  function draw() {
    if (!W) return;
    const small = W < 560, x0 = 42, x1 = W - 6, y0 = 40, y1 = H - 40, X = s => x0 + s / SPAN * (x1 - x0), Y = mm => y1 - (mm - LOW) / (HIGH - LOW) * (y1 - y0);
    g.clearRect(0, 0, W, H);
    write(g, small ? "Distance from the target, mm" : "Distance from the target in mm, above zero is past it", 0, 18, { size: 17 });
    for (let mm = LOW; mm <= HIGH; mm += 10) {
      line(g, [[x0, Y(mm)], [x1, Y(mm)]], { width: mm ? 1 : 1.4, color: mm ? FAINT : INK });
      write(g, `${mm > 0 ? "+" : mm < 0 ? "−" : ""}${Math.abs(mm)}`, x0 - 9, Y(mm) + 5, { size: 15, align: "right", color: SOFT });
    }
    for (let s = 0; s <= SPAN; s += small ? 2 : 1) if (W < 860 || s !== SPAN - 1) write(g, s === 0 ? "0" : s < SPAN ? `${s} s` : W < 860 ? "8 s" : "8 s after the target moves", X(s), y1 + 24, { size: 15, align: s === SPAN ? "right" : "center", color: SOFT });

    g.save();
    g.beginPath(); g.rect(x0, Y(HIGH), x1 - x0, Y(LOW) - Y(HIGH)); g.clip();
    for (const [moves, color, width] of [[run.before, SOFT, 1.6], [run.after, MARK, 2.2]])
      for (const m of moves) line(g, m.slice(0, SPAN * run.rate + 1).map((v, i) => [X(i / run.rate), Y(v / 10)]), { color, width });
    g.restore();
    write(g, small ? "Without the fix" : "Without the fix: sticks 5 to 7 mm past", x1, Y(9), { align: "right", halo: SHEET });
    write(g, small ? "With it" : "With it: stops within 1.1 mm", x1, Y(-3.4), { align: "right", color: NUMBER, halo: SHEET });

    if (hover !== null && hover >= x0 && hover <= x1) {
      const i = Math.round((hover - x0) / (x1 - x0) * SPAN * run.rate), x = X(i / run.rate), values = [[mean(run.before, i), SOFT], [mean(run.after, i), MARK]];
      line(g, [[x, Y(HIGH)], [x, y1]], { width: 0.8, color: SOFT });
      for (const [v, color] of values) if (v > LOW) circle(g, [x, Y(v)], 5, { fill: color, color: SHEET, width: 2 });
      const left = x > W * 0.6, tx = x + (left ? -12 : 12), align = left ? "right" : "left";
      write(g, `${(i / run.rate).toFixed(1)} s, average of four moves`, tx, Y(-20), { align, halo: SHEET });
      write(g, `without ${signed(values[0][0])}`, tx, Y(-20) + 23, { align, color: SOFT, halo: SHEET });
      write(g, `with ${signed(values[1][0])}`, tx, Y(-20) + 46, { align, color: NUMBER, halo: SHEET });
    }
  }
  canvas.addEventListener("pointermove", e => { hover = e.clientX - canvas.getBoundingClientRect().left; draw(); });
  canvas.addEventListener("pointerleave", () => { hover = null; draw(); });
  new ResizeObserver(() => { [W, H] = sharpen(canvas, g); draw(); }).observe(canvas);
  document.fonts?.load("18px Gidole").then(draw);
}

document.querySelectorAll("[data-friction]").forEach(mountFriction);
