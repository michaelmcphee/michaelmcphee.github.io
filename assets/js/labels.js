/* Numbers and sizes drawn over a picture, in the same strokes as every other drawing on the site.
   data-marks is a list, in pixels of the picture file:
     [3, x, y, x, y]                         part number 3: a point on the part, then the middle of the circle
     ["level", x, y, x, y, y, "300"]         a size between two points, on a line at this height
     ["upright", x, y, x, y, x, "163"]       the same, on an upright line
     ["text", x, y, "Original", "center"]    a word
     ["note", x, y, x, y, "Jaw"]             an arrow to a point, from words that start at the second point
     ["axis", x, y, x, y]                    a centre line
     ["turn", x, y, a, b]                    an arrow around an axis: middle and half sizes of its circle seen at a slant
   A circle can also sit below the picture: its height then counts in page pixels from the edge.
   data-small is the list for a narrow drawing. On phones it may also have its own picture (<source> with a width and a height).
   data-track is a file with the same numbers for a video. It says where each part is at every moment, so the numbers stay on the parts when the camera or the machine moves. */

import { SHEET, MARK, CENTRE, line, level, upright, leader, balloon, arrowhead, write } from "./drawing.js";
import { sharpen, near } from "./stage.js";

function mount(root, marks, track) {
  const picture = root.querySelector("img, video"), canvas = root.querySelector("canvas"), g = canvas.getContext("2d"), phone = matchMedia("(max-width: 699px)"), usual = marks;
  const other = root.querySelector("source"), short = root.dataset.small && JSON.parse(root.dataset.small);
  let W = 0, H = 0, wide, tall, lit = null;
  function fit() {
    const file = other && phone.matches ? other : picture;
    [wide, tall] = ["width", "height"].map(k => +file.getAttribute(k));
    marks = short && (other ? phone.matches : W < 480) ? short : usual;
  }
  phone.addEventListener("change", () => { fit(); draw(); });
  const rows = [...(root.closest(".sheet, figure") || document).querySelectorAll(".parts tbody tr")].filter(r => r.closest("figure") === root.closest("figure"));

  function draw(t = picture.currentTime || track?.still || 0) {              // until it plays, the video shows its still picture
    if (!W) return;
    const k = W / wide, r = W < 460 ? 11 : 14, size = W < 460 ? 15 : 18, at = (x, y) => [x * k, y > tall ? tall * k + y - tall : y * k];         // below the picture, in page pixels
    g.clearRect(0, 0, W, H);
    for (const m of marks) {
      if (m[0] === "level") level(g, at(m[1], m[2]), at(m[3], m[4]), m[5] * k, m[6], { size });
      else if (m[0] === "upright") upright(g, at(m[1], m[2]), at(m[3], m[4]), m[5] * k, m[6], { size });
      else if (m[0] === "note") leader(g, at(m[1], m[2]), at(m[3], m[4]), m[5], { size });
      else if (m[0] === "axis") line(g, [at(m[1], m[2]), at(m[3], m[4])], { width: 1, dash: CENTRE });
      else if (m[0] === "turn") {
        const round = Array.from({ length: 41 }, (_, i) => { const t = (-0.18 + i / 40 * 1.36) * Math.PI; return at(m[1] + m[3] * Math.cos(t), m[2] + m[4] * Math.sin(t)); });
        line(g, round, { color: MARK, width: 2.4 });
        arrowhead(g, round[36], round[40], 14, MARK); arrowhead(g, round[4], round[0], 14, MARK);
      }
      else if (m[0] === "text") write(g, m[3], ...at(m[1], m[2]), { size: size + 2, align: m[4] || "left" });
      else balloon(g, m[0], at(m[3], m[4]), at(m[1], m[2]), { r, lit: lit === m[0] });
    }
    if (!track || (track.until && t > track.until)) return;                          // the rest of the video shows something else
    for (const { number, circle, points } of track.parts) {
      const i = Math.min(t * track.rate, points.length / 2 - 1.001), a = Math.floor(i), f = i - a;
      balloon(g, number, at(...circle), at(points[2 * a] * (1 - f) + points[2 * a + 2] * f, points[2 * a + 1] * (1 - f) + points[2 * a + 3] * f), { r, lit: lit === number });
    }
  }

  for (const row of rows) {
    const number = +row.cells[0].textContent;
    row.addEventListener("pointerenter", () => { lit = number; draw(); });
    row.addEventListener("pointerleave", () => { lit = null; draw(); });
  }
  if (track) {                                               // one drawing for each frame of the video
    const next = f => picture.requestVideoFrameCallback ? picture.requestVideoFrameCallback(f) : requestAnimationFrame(() => f());
    const frame = (_, info) => { draw(info?.mediaTime); if (!picture.paused) next(frame); };
    picture.addEventListener("play", () => next(frame));
    picture.addEventListener("seeked", () => draw());
  }
  new ResizeObserver(() => { [W, H] = sharpen(canvas, g); fit(); draw(); }).observe(root);
  document.fonts?.load("18px Gidole").then(() => draw());
  root.scene = { draw, light(n) { lit = n; draw(); } };
}

for (const root of document.querySelectorAll("[data-marks]")) mount(root, JSON.parse(root.dataset.marks));
for (const root of document.querySelectorAll("[data-track]")) near(root, async () => mount(root, [], await (await fetch(root.dataset.track)).json()));
