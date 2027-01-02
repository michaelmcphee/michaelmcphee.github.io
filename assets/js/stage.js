/* What every moving drawing on the site needs: a sharp canvas, a loop that only runs on screen, and a way to pause it. */

export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const TICK = 1 / 60;

/* Match a canvas to a size on the page. Drawing on it is in page pixels after this. */
export function sharpen(canvas, g, W = canvas.getBoundingClientRect().width, H = canvas.getBoundingClientRect().height) {
  const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [W, H];
}

/* Videos and replays pause with a click. While they play, their button only shows for people who use the keyboard. When they stand still, it says "Play".
   Returns a function that sets the button to playing or not. */
export function clickable(surfaces, button, toggle) {
  button.addEventListener("click", toggle);
  for (const s of surfaces) { s.style.cursor = "pointer"; s.addEventListener("click", toggle); }
  return playing => { button.textContent = playing ? "Pause" : "Play"; button.classList.toggle("quiet", playing); };
}

/* layout(W, H) when the box changes size, step() every 1/60 s, draw(k) every frame, k being how far it is into the next step.
   It runs while at least this share of `watch` is on the screen, or fills that much of it. away() when it has left the screen.
   replay: a click on the drawing pauses it. */
export function stage(root, { box = root.querySelector("canvas"), watch = box, share = 0, layout, step, draw, away, replay = false }) {
  const button = root.querySelector("[data-pause]");
  let running = false, wanted = !calm, visible = false, ready = false, last = 0, owed = 0;

  function frame(now) {
    if (!running) return;
    owed = Math.min(owed + (now - last) / 1000, 0.1);
    last = now;
    while (owed >= TICK) { step(); owed -= TICK; }
    draw(owed / TICK);
    requestAnimationFrame(frame);
  }
  const toggle = () => { wanted = !wanted; update(); };
  const name = !button ? null : replay ? clickable([box], button, toggle) : on => { button.textContent = on ? "Pause" : "Play"; };
  if (button && !replay) button.addEventListener("click", toggle);

  function update() {
    const go = wanted && visible && ready && !document.hidden;
    if (go && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
    if (!go) running = false;
    name?.(wanted);
    root.classList.toggle("paused", !wanted);
  }
  const redraw = () => { if (ready && !running) draw(1); };
  function resize() {
    const { width: W, height: H } = box.getBoundingClientRect();
    if (!W || !H) return;
    layout(W, H);
    ready = true;
    redraw();
    update();
  }

  document.addEventListener("visibilitychange", update);
  document.fonts?.load("18px Gidole").then(() => { if (ready) resize(); });
  resize();
  new ResizeObserver(resize).observe(box);
  inView(watch, e => {
    visible = e.isIntersecting && (e.intersectionRatio >= share || e.intersectionRect.height >= innerHeight * share);
    if (!e.isIntersecting && ready) { away?.(); draw(1); }
    update();
  }, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5].filter(v => v <= share) });
  return { play() { wanted = true; update(); }, redraw, resize, get paused() { return !wanted; } };
}

/* Calls back each time an element comes into view or leaves it. After a busy moment several entries arrive at once, and only the newest is still true. */
export function inView(element, callback, options) {
  new IntersectionObserver((entries, observer) => callback(entries.at(-1), observer), options).observe(element);
}

/* Calls back once, when the element is about to come into view. */
export function near(element, callback, rootMargin = "900px") {
  inView(element, (e, observer) => { if (e.isIntersecting) { observer.disconnect(); callback(); } }, { rootMargin });
}
