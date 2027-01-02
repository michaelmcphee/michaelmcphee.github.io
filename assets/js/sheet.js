/* The numbered border of every sheet, like on an engineering drawing: numbers along the top and bottom, letters up the sides.
   I and O are left out, because they look like 1 and 0. The border itself is there without this script. */

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

function border(sheet) {
  const strip = document.createElement("div");
  strip.className = "zones";
  strip.setAttribute("aria-hidden", "true");
  sheet.prepend(strip);
  let before = "";
  new ResizeObserver(() => {
    const { width: W, height: H } = sheet.getBoundingClientRect(), across = W < 700 ? 4 : 8, up = W < 700 ? 0 : Math.min(24, Math.max(3, Math.round(H / 170))), key = across + "/" + up;
    if (key === before) return;
    before = key;
    let marks = "";
    for (let i = 0; i < across; i++) for (const side of ["n", "s"]) marks += `<i class="${side}${i ? "" : " first"}" style="left:${100 * i / across}%;width:${100 / across}%">${i + 1}</i>`;
    for (let i = 0; i < up; i++) for (const side of ["w", "e"]) marks += `<i class="${side}${i ? "" : " first"}" style="top:${100 * i / up}%;height:${100 / up}%">${LETTERS[up - 1 - i]}</i>`;
    strip.innerHTML = marks;
  }).observe(sheet);
}

document.querySelectorAll(".sheet").forEach(border);

/* The Home links on the project pages go back to the same place on the home page, not to its top. */
const KEY = "home", sheets = [...document.querySelectorAll(".sheet")];
if (document.querySelector(".opening")) {
  let place = null;
  try { place = JSON.parse(sessionStorage.getItem(KEY)); } catch {}
  if (place?.back) {
    history.scrollRestoration = "manual";
    const go = () => scrollTo({ top: scrollY + sheets[place.sheet].getBoundingClientRect().top + place.off, behavior: "instant" });
    sessionStorage.removeItem(KEY);
    go();
    document.fonts?.ready.then(() => { go(); history.scrollRestoration = "auto"; });
  }
  addEventListener("pagehide", () => {
    const i = Math.max(0, sheets.findLastIndex(s => s.getBoundingClientRect().top <= 60));
    try { sessionStorage.setItem(KEY, JSON.stringify({ sheet: i, off: -sheets[i].getBoundingClientRect().top })); } catch {}
  });
}
for (const a of document.querySelectorAll("[data-home]")) a.addEventListener("click", () => {
  try { const place = JSON.parse(sessionStorage.getItem(KEY)); if (place) sessionStorage.setItem(KEY, JSON.stringify({ ...place, back: true })); } catch {}
});
