/* Silent videos: they load when they come near the screen, play while they are on it, and stay still for people who prefer less motion.
   A click pauses them. Each one also gets a small button, in place of the browser's own controls. */

import { calm, inView, clickable } from "./stage.js";

for (const video of document.querySelectorAll("video[controls]")) {
  let near = false, stopped = calm;
  const button = document.createElement("button");
  button.type = "button"; button.className = "button";
  const name = clickable([video], button, () => { stopped = !stopped; name(!stopped); if (stopped) video.pause(); else video.play().catch(() => {}); });
  video.controls = false;
  video.parentElement.append(button);
  name(!stopped);
  inView(video, e => {
    near = e.isIntersecting;
    if (near && !video.src) video.src = video.dataset.src;
    if (!near) video.pause(); else if (!stopped) video.play().catch(() => {});
  }, { rootMargin: "120px" });
}
