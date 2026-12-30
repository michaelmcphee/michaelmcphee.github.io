/* Silent videos: they load when they come near the screen, play while they are on it, and stay still for people who prefer less motion. */

import { calm } from "./stage.js";

for (const video of document.querySelectorAll("video[data-src]:not([aria-hidden])")) {
  let near = false, stopped = calm;
  video.addEventListener("pause", () => { if (near) stopped = true; });
  video.addEventListener("play", () => { stopped = false; });
  new IntersectionObserver(([e]) => {
    near = e.isIntersecting;
    if (near && !video.src) video.src = video.dataset.src;
    if (!near) video.pause(); else if (!stopped) video.play().catch(() => {});
  }, { rootMargin: "120px" }).observe(video);
}
