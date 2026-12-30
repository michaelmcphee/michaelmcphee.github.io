/* A 3D model drawn like a technical illustration: parallel projection, ink outlines, and hatching where it is cut.
   Used for the capstone wrist module and the drone. Each has a model.json with its parts, the angles to show it from, and its sizes. In mm. */

import { line, write, arrowhead } from "./drawing.js";
import { sharpen, calm } from "./stage.js";

const LIBRARY = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";
const INK = 0x15191C, MARK = 0xE5480D;

const script = url => new Promise((done, failed) => {
  if (window.THREE) return done();
  const s = document.createElement("script");
  s.src = url; s.onload = done; s.onerror = failed;
  document.head.append(s);
});
const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;

/* Returns {view, parts, show(), point(), tip()}. show takes {apart 0 to 1, azimuth, elevation, cut: null or position in mm, lit: list of part names, fit: [w, h] mm, rise: mm} */
export async function loadModule(canvas, url) {
  const [data] = await Promise.all([fetch(url).then(r => r.json()), script(LIBRARY)]);
  const T = window.THREE, renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.localClippingEnabled = true;
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 1200), knife = new T.Plane(new T.Vector3(0, 1, 0), 0);
  camera.up.set(0, 0, 1);
  scene.add(camera, new T.HemisphereLight(0xffffff, 0xa3b0af, 0.98));
  const lamp = new T.DirectionalLight(0xffffff, 0.16);
  lamp.position.set(-90, 40, 60);
  camera.add(lamp);

  /* Every surface sits a hair behind the lines drawn on it. */
  const behind = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };

  /* Section hatching, drawn on the inside of a cut part. Neighbouring parts lean opposite ways. */
  const hatching = lean => {
    const m = new T.MeshBasicMaterial({ side: T.BackSide, ...behind });
    m.onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader.replace("#include <dithering_fragment>", `#include <dithering_fragment>
        float d = mod(gl_FragCoord.x ${lean > 0 ? "-" : "+"} gl_FragCoord.y, 13.0);
        gl_FragColor = vec4(mix(vec3(0.082, 0.098, 0.110), vec3(1.0), smoothstep(0.7, 1.6, abs(d - 6.5))), 1.0);`);
    };
    m.customProgramCacheKey = () => "hatch" + lean;
    return m;
  };

  const parts = {}, materials = [];
  Object.entries(data.parts).forEach(([name, p], index) => {
    const v = Float32Array.from(new Int16Array(bytes(p.v)), x => x / data.scale), f = p.wide ? new Uint32Array(bytes(p.f)) : new Uint16Array(bytes(p.f)), n = f.length / 3;

    // Normals: smooth on curves, sharp on edges. The outline uses the average at each point, so it stays closed.
    const P = new Float32Array(n * 9), N = new Float32Array(n * 9), O = new Float32Array(n * 9), face = new Float32Array(n * 3), around = new Map();
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [0, 1, 2].map(j => f[i * 3 + j] * 3), u = [0, 1, 2].map(k => v[b + k] - v[a + k]), w = [0, 1, 2].map(k => v[c + k] - v[a + k]);
      face.set([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], i * 3);
      for (let j = 0; j < 3; j++) { const k = f[i * 3 + j]; around.has(k) ? around.get(k).push(i) : around.set(k, [i]); }
    }
    for (let i = 0; i < n; i++) {
      const own = face.subarray(i * 3, i * 3 + 3), size = Math.hypot(...own) || 1;
      for (let j = 0; j < 3; j++) {
        const k = f[i * 3 + j], smooth = [0, 0, 0], all = [0, 0, 0];
        for (const m of around.get(k)) {
          const q = face.subarray(m * 3, m * 3 + 3), l = Math.hypot(...q) || 1, near = own[0] * q[0] + own[1] * q[1] + own[2] * q[2] > 0.88 * size * l;
          for (let e = 0; e < 3; e++) { if (near) smooth[e] += q[e]; all[e] += q[e] / l; }
        }
        const s = Math.hypot(...smooth) || 1, t = Math.hypot(...all) || 1;
        for (let e = 0; e < 3; e++) {
          P[i * 9 + j * 3 + e] = v[k * 3 + e];
          N[i * 9 + j * 3 + e] = smooth[e] / s;
          O[i * 9 + j * 3 + e] = v[k * 3 + e] + all[e] / t * 0.13;
        }
      }
    }
    const solid = new T.BufferGeometry(), hull = new T.BufferGeometry(), group = new T.Group();
    solid.setAttribute("position", new T.BufferAttribute(P, 3));
    solid.setAttribute("normal", new T.BufferAttribute(N, 3));
    hull.setAttribute("position", new T.BufferAttribute(O, 3));
    const clear = p.clear < 1, tone = new T.Color(p.tone);
    const skin = new T.MeshLambertMaterial({ color: tone, transparent: clear, opacity: p.clear, depthWrite: !clear, ...behind });
    const inside = clear ? null : hatching(index % 2 ? 1 : -1), outline = new T.MeshBasicMaterial({ color: INK, side: T.BackSide, ...behind }), edge = new T.LineBasicMaterial({ color: tone.getHSL({}).l < 0.4 ? 0x8B9699 : INK });
    group.add(new T.Mesh(solid, skin));
    if (inside) group.add(new T.Mesh(solid, inside));
    if (!clear) group.add(new T.Mesh(hull, outline));
    if (!p.plain) group.add(new T.LineSegments(new T.EdgesGeometry(solid, 28), edge));
    if (clear) group.renderOrder = 5;
    scene.add(group);
    parts[name] = { group, skin, tone, move: p.move, corners: v };
    materials.push(...[skin, inside, outline, edge].filter(Boolean));
  });

  let width = 0, height = 0, wasCut = false;
  const mid = new T.Vector3();

  function show({ apart = 0, azimuth = -0.64, elevation = 0.36, cut = null, lit = [], fit = [70, 60], rise = 0 }) {
    const box = canvas.getBoundingClientRect(), w = Math.round(box.width) || canvas.width, h = Math.round(box.height) || canvas.height;
    if (w !== width || h !== height) {
      width = w; height = h;
      renderer.setPixelRatio(box.width ? Math.min(window.devicePixelRatio || 1, 2) : 1);
      renderer.setSize(w, h, false);
    }
    for (const [name, p] of Object.entries(parts)) {
      p.group.position.set(...p.move.map(v => v * apart));
      p.skin.color.set(lit.includes(name) ? MARK : p.tone);
    }
    if ((cut !== null) !== wasCut) {
      wasCut = cut !== null;
      for (const m of materials) { m.clippingPlanes = wasCut ? [knife] : []; m.needsUpdate = true; }
    }
    if (wasCut) knife.constant = -cut;
    elevation = Math.min(elevation, 1.5704);                // straight down has no "up"
    const perMm = Math.min(w / fit[0], h / fit[1]), c = Math.cos(elevation);
    Object.assign(camera, { left: -w / 2 / perMm, right: w / 2 / perMm, top: h / 2 / perMm, bottom: -h / 2 / perMm });
    mid.set(...data.view.centre).z += rise;
    camera.position.set(-Math.sin(azimuth) * c, -Math.cos(azimuth) * c, Math.sin(elevation)).multiplyScalar(400).add(mid);
    camera.lookAt(mid);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
  }

  /* Where a point in space is on the canvas, in CSS pixels, and the same for the corner of a part that is furthest right on screen. */
  const point = ([x, y, z]) => { const p = new T.Vector3(x, y, z).project(camera); return [(p.x + 1) / 2 * width, (1 - p.y) / 2 * height]; };
  function tip(name) {
    const { corners: v, group: { position: o } } = parts[name], e = camera.matrixWorld.elements;
    let best = -Infinity, at = 0;
    for (let i = 0; i < v.length; i += 3) { const d = v[i] * e[0] + v[i + 1] * e[1] + v[i + 2] * e[2]; if (d > best) { best = d; at = i; } }
    return point([v[at] + o.x, v[at + 1] + o.y, v[at + 2] + o.z]);
  }
  return { view: data.view, parts, show, point, tip };
}

/* ---------- On the page ---------- */

const clip = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v)), smooth = t => t * t * (3 - 2 * t);

const mixed = (a, b, k) => a + (b - a) * k;

/* Opens with the scroll position inside the nearest [data-scroll] element, or with sliders and buttons when the page has them. */
function mountModule(root) {
  const canvas = root.querySelector("canvas"), scroller = root.closest("[data-scroll]"), apart = root.querySelector("[data-apart]"), cutter = root.querySelector("[data-cut]");
  const plans = [...root.querySelectorAll("[data-plan]")];     // buttons for the flat views: "top", "side", or "" for the angled one
  const rows = [...document.querySelectorAll("[data-parts]")], notes = root.querySelector("canvas + canvas"), g = notes?.getContext("2d");
  const now = { open: 0, cut: 0, turn: 0, tip: 0, top: 0, side: 0 }, goal = { ...now };
  let module = null, lit = [], drag = null, busy = false, visible = false;

  function read() {
    if (apart) { goal.open = apart.value / 100; goal.cut = cutter.value / 100; return; }
    const box = scroller.getBoundingClientRect(), stay = box.height - innerHeight;
    goal.open = calm ? 1 : stay > 100 ? clip((-box.top - stay * 0.08) / (stay * 0.8)) : clip((innerHeight * 0.95 - root.getBoundingClientRect().top) / (innerHeight * 0.8) - 0.25);
  }

  function draw() {
    const { view } = module, { width: W, height: H } = canvas.getBoundingClientRect(), open = smooth(now.open), cut = smooth(clip(now.cut * 6));
    const at = v => v[0] + (v[1] - v[0]) * open + (v[2] - v[0]) * cut;                                   // [closed, open, cut]
    let azimuth = at(view.azimuth) + now.turn, elevation = clip(at(view.elevation) + now.tip, 0.05, 1.5), perMm = Math.min(H / at(view.tall), W / view.wide);
    for (const name of ["top", "side"]) {
      const plan = view.plans[name], k = smooth(clip(now[name]));
      if (!k) continue;
      azimuth = mixed(azimuth, plan.azimuth, k); elevation = mixed(elevation, plan.elevation, k); perMm = mixed(perMm, Math.min(W / plan.fit[0], H / plan.fit[1]), k);
    }
    module.show({ apart: open, lit, azimuth, elevation, cut: now.cut > 0.005 ? mixed(...view.cut, now.cut) : null, fit: [W / perMm, H / perMm], rise: at(view.rise || [0, 0, 0]) });
    if (!g) return;
    sharpen(notes, g);
    balloons(clip((now.open - 0.55) * 4));
    for (const name of ["top", "side"]) sizes(view.plans[name], clip((now[name] - 0.9) * 10));
  }

  /* Dimensions on the flat views. Each line runs through the point `at`, along the screen. */
  function sizes({ sizes, circles = [] }, alpha) {
    if (alpha <= 0) return;
    g.globalAlpha = alpha;
    for (const [x, y, z, r] of circles) {
      const ring = Array.from({ length: 73 }, (_, i) => module.point([x + r * Math.cos(i * Math.PI / 36), y + r * Math.sin(i * Math.PI / 36), z])), c = module.point([x, y, z]), d = Math.abs(ring[0][1] - c[1]) * 0.16;
      line(g, ring, { width: 0.9, color: "#5A646B", dash: [14, 4, 3, 4] });
      line(g, [[c[0] - d, c[1]], [c[0] + d, c[1]]], { width: 0.9 });
      line(g, [[c[0], c[1] - d], [c[0], c[1] + d]], { width: 0.9 });
    }
    for (const s of sizes) {
      const a = module.point(s.a), b = module.point(s.b), at = module.point(s.at), flat = Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]), k = flat ? 1 : 0;
      const p = [...a], q = [...b];
      p[k] = q[k] = at[k];
      for (const [from, to] of [[a, p], [b, q]]) { const way = Math.sign(to[k] - from[k]) || 1, u = [...from], v = [...to]; u[k] += 4 * way; v[k] += 6 * way; line(g, [u, v], { width: 0.8, color: "#5A646B" }); }
      line(g, [p, q], { width: 1 });
      arrowhead(g, q, p, 11); arrowhead(g, p, q, 11);
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      g.save();
      g.translate(...m);
      if (!flat) g.rotate(-Math.PI / 2);
      write(g, s.text, 0, -7, { size: 19, align: "center", halo: "#F4F6F5" });
      g.restore();
    }
    g.globalAlpha = 1;
  }

  /* Item numbers, with lines to the parts. Same numbers as the parts list. */
  function balloons(alpha) {
    if (alpha <= 0) return;
    const { width: W, height: H } = notes.getBoundingClientRect(), r = 14;
    const list = rows.map(row => ({ row, spot: module.tip(row.dataset.parts.split(" ")[0]) })).sort((a, b) => a.spot[1] - b.spot[1]);
    const space = Math.min(r * 2 + 8, (H - 2 * r - 8) / list.length);
    list.forEach((q, i) => { q.y = Math.max(q.spot[1], i ? list[i - 1].y + space : r + 4); });
    for (let i = list.length - 1, limit = H - r - 4; i >= 0; i--, limit -= space) list[i].y = Math.min(list[i].y, limit);
    g.globalAlpha = alpha;
    for (const { row, spot, y } of list) {
      const on = row.dataset.parts.split(" ").some(p => lit.includes(p)), color = on ? "#E5480D" : "#15191C";
      line(g, [spot, [W - 2 * r - 4, y]], { width: 0.9, color });
      g.beginPath(); g.arc(...spot, 2.5, 0, 7); g.fillStyle = color; g.fill();
      g.beginPath(); g.arc(W - r - 4, y, r, 0, 7); g.fillStyle = on ? color : "#FFFFFF"; g.fill(); g.strokeStyle = color; g.lineWidth = 1.2; g.stroke();
      write(g, row.dataset.item, W - r - 4, y + 6, { align: "center", color: on ? "#FFFFFF" : "#15191C" });
    }
    g.globalAlpha = 1;
  }

  /* Glide to where the scroll position or the sliders want it. Nothing runs once it is there. */
  function move() {
    let far = 0;
    for (const k in now) { const d = goal[k] - now[k]; now[k] += calm ? d : d * 0.16; far = Math.max(far, Math.abs(d)); }
    draw();
    busy = far > 0.0005 && visible;
    if (busy) requestAnimationFrame(move);
  }
  const wake = () => { if (!module || !visible) return; read(); if (!busy) { busy = true; requestAnimationFrame(move); } };

  const plan = name => {
    goal.top = +(name === "top"); goal.side = +(name === "side");
    if (name) goal.turn = goal.tip = apart.value = cutter.value = 0;
    for (const b of plans) b.setAttribute("aria-pressed", b.dataset.plan === name);
  };
  for (const b of plans) b.addEventListener("click", () => { plan(b.dataset.plan); wake(); });

  canvas.addEventListener("pointerdown", e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", e => {
    if (!drag) return;
    plan("");
    goal.turn += (e.clientX - drag[0]) * 0.009;
    if (e.pointerType === "mouse") goal.tip = clip(goal.tip + (e.clientY - drag[1]) * 0.006, -0.5, 1.1);
    drag = [e.clientX, e.clientY];
    wake();
  });
  for (const end of ["pointerup", "pointercancel"]) canvas.addEventListener(end, () => { drag = null; });

  if (apart) {                                             // one at a time: closed before it is cut, whole before it is opened
    apart.addEventListener("input", () => { cutter.value = 0; plan(""); wake(); });
    cutter.addEventListener("input", () => { apart.value = 0; plan(""); wake(); });
  } else addEventListener("scroll", wake, { passive: true });
  for (const row of rows) {
    const light = on => () => { lit = on ? row.dataset.parts.split(" ") : []; if (module) draw(); };
    row.addEventListener("pointerenter", light(true)); row.addEventListener("pointerleave", light(false));
    row.addEventListener("focusin", light(true)); row.addEventListener("focusout", light(false));
  }
  new ResizeObserver(() => { if (module) draw(); }).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(canvas);
  const early = new IntersectionObserver(async ([e]) => {
    if (!e.isIntersecting) return;
    early.disconnect();
    try {
      const m = await loadModule(canvas, root.dataset.module);
      module = m;
      read();
      Object.assign(now, goal);
      draw();
      root.classList.add("ready");
    } catch (error) { console.warn("The 3D model did not load, the picture stays.", error); }
  }, { rootMargin: "900px" });
  early.observe(root);
}

document.querySelectorAll("[data-module]").forEach(mountModule);
