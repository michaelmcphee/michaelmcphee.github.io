/* What every moving drawing on the site needs: a sharp canvas, a loop that only runs on screen, and a pause button. */

export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const TICK = 1 / 60;

/* Match the canvas to its size on the page. Returns that size in CSS pixels. */
export function sharpen(canvas, g) {
  const box = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(box.width * dpr);
  canvas.height = Math.round(box.height * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [box.width, box.height];
}

/* layout(W, H) after a change of size, step() every 1/60 s, draw(k) every frame, k being how far it is into the next step. */
export function stage(root, { layout, step, draw }) {
  const canvas = root.querySelector("canvas"), g = canvas.getContext("2d"), button = root.querySelector("[data-pause]");
  let running = false, wanted = !calm, visible = false, ready = false, last = 0, owed = 0;

  function frame(now) {
    if (!running) return;
    owed = Math.min(owed + (now - last) / 1000, 0.1);
    last = now;
    while (owed >= TICK) { step(); owed -= TICK; }
    draw(owed / TICK);
    requestAnimationFrame(frame);
  }
  function update() {
    const go = wanted && visible && ready && !document.hidden;
    if (go && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
    if (!go) running = false;
    button.textContent = wanted ? "Pause" : "Play";
  }
  const redraw = () => { if (ready && !running) draw(1); };
  function resize() {
    const [W, H] = sharpen(canvas, g);
    if (!W || !H) return;
    layout(W, H);
    ready = true;
    redraw();
    update();
  }

  button.addEventListener("click", () => { wanted = !wanted; update(); });
  document.addEventListener("visibilitychange", update);
  document.fonts?.load("18px Gidole").then(redraw);
  resize();
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); }).observe(canvas);
  return { play() { wanted = true; update(); } };
}
