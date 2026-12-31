/* 3D models drawn like a technical drawing: parallel views, outlines, and hatching where something is cut.
   A model.json holds the parts of one project in mm, made from its CAD files. */

import { SHEET, INK, DEEP } from "./drawing.js";

const LIBRARY = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";
const SUM = "sha512-dLxUelApnYxpLt6K2iomGngnHO83iUvZytA3YjDUCjT0HDOHKXnVYdf3hU4JjM8uEhxf9nD1/ey98U3t2vZ0qQ==";
let library = null;
const three = () => library ||= new Promise((done, failed) => {
  if (window.THREE) return done(window.THREE);
  const s = document.createElement("script");
  Object.assign(s, { src: LIBRARY, integrity: SUM, crossOrigin: "anonymous", onload: () => done(window.THREE), onerror: failed });
  document.head.append(s);
});

export const sharpness = () => window.devicePixelRatio > 2 ? 2.5 : 2;             // canvas pixels per page pixel
const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;

/* Loads the parts and builds their shapes. change can edit the parts first. Returns {T, view, parts}. */
export async function loadModel(url, change = parts => parts) {
  const [data, T] = await Promise.all([fetch(url).then(r => r.json()), three()]), parts = {};
  for (const [name, p] of Object.entries(data.parts)) parts[name] = { ...p, points: Float32Array.from(new Int16Array(decode(p.v)), x => x / data.scale), faces: new (p.wide ? Uint32Array : Uint16Array)(decode(p.f)) };
  const ready = change(parts);
  for (const p of Object.values(ready)) Object.assign(p, build(T, p.points, p.faces));
  return { T, view: data.view, parts: ready };
}

/* Normals are smooth on curves and sharp on edges. "rim" is the average at each corner, so an outline pushed along it stays closed. */
function build(T, v, f) {
  const n = f.length / 3, P = new Float32Array(n * 9), N = new Float32Array(n * 9), O = new Float32Array(n * 9), face = new Float32Array(n * 3), around = new Map();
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
      for (let e = 0; e < 3; e++) { P[i * 9 + j * 3 + e] = v[k * 3 + e]; N[i * 9 + j * 3 + e] = smooth[e] / s; O[i * 9 + j * 3 + e] = all[e] / t; }
    }
  }
  const solid = new T.BufferGeometry();
  solid.setAttribute("position", new T.BufferAttribute(P, 3));
  solid.setAttribute("normal", new T.BufferAttribute(N, 3));
  solid.setAttribute("rim", new T.BufferAttribute(O, 3));
  return { solid, edges: new T.EdgesGeometry(solid, 28) };
}

/* Every surface sits a hair behind the lines drawn on it. */
const BEHIND = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
const rgb = (T, color) => { const c = new T.Color(color); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };

/* The back faces of the part, pushed out by a fraction of a mm: only a rim of them shows. */
function outline(T, mm, color, extra) {
  const m = new T.MeshBasicMaterial({ color, side: T.BackSide, ...BEHIND, ...extra });
  m.onBeforeCompile = s => { s.vertexShader = "attribute vec3 rim;\n" + s.vertexShader.replace("#include <begin_vertex>", `vec3 transformed = position + rim * ${mm.toFixed(3)};`); };
  m.customProgramCacheKey = () => "rim" + mm;
  return m;
}
/* Section hatching, drawn on the inside of a cut part. Neighbouring parts lean opposite ways. */
function hatching(T, lean, extra) {
  const m = new T.MeshBasicMaterial({ side: T.BackSide, ...BEHIND, ...extra }), pitch = 5.5 * sharpness();
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace("#include <dithering_fragment>", `#include <dithering_fragment>
      float d = mod(gl_FragCoord.x ${lean ? "-" : "+"} gl_FragCoord.y, ${pitch.toFixed(2)});
      gl_FragColor = vec4(mix(${rgb(T, INK)}, ${rgb(T, SHEET)}, smoothstep(${(0.11 * pitch).toFixed(2)}, ${(0.2 * pitch).toFixed(2)}, abs(d - ${(pitch / 2).toFixed(2)}))), 1.0);`);
  };
  m.customProgramCacheKey = () => "hatch" + lean;
  return m;
}

/* A copy of the model to draw. flat: filled with the colour of the paper, for the flat views. knife: a plane to cut it with.
   Returns a group with every part in .parts as {group, skin, tone, lines}. */
export function dress({ T, parts }, { flat = false, edge = 0.13, knife = null, lines = true, rim = flat ? INK : DEEP, skip = [] } = {}) {
  const all = new T.Group(), cut = knife ? { clippingPlanes: [knife] } : {};
  all.parts = {};
  Object.entries(parts).forEach(([name, p], index) => {
    if (skip.includes(name)) return;
    const group = new T.Group(), clear = p.clear < 1, tone = new T.Color(p.tone), dark = tone.getHSL({}).l < 0.4;
    const skin = flat ? new T.MeshBasicMaterial({ color: SHEET, ...BEHIND, ...cut }) : new T.MeshLambertMaterial({ color: tone, transparent: clear, opacity: p.clear, depthWrite: !clear, ...BEHIND, ...cut });
    const pen = new T.LineBasicMaterial({ color: flat || clear ? INK : dark ? "#8B9699" : DEEP, ...cut });
    if (p.at) group.position.set(...p.at);
    if (!(flat && clear)) group.add(new T.Mesh(p.solid, skin));
    const inside = knife && !clear ? hatching(T, index % 2, cut) : null, hull = clear ? null : outline(T, edge, rim, cut);
    if (inside) group.add(new T.Mesh(p.solid, inside));
    if (hull) group.add(new T.Mesh(p.solid, hull));
    if (lines && !p.plain) group.add(new T.LineSegments(p.edges, pen));
    if (clear) group.renderOrder = 5;
    all.add(group);
    all.parts[name] = { group, skin, tone, inside, materials: [skin, inside, hull, pen].filter(Boolean) };
  });
  return all;
}

/* Lights up some parts by dimming all others. An empty list lights everything. */
export function spotlight(dressed, names) {
  for (const [name, { skin, tone }] of Object.entries(dressed.parts)) {
    skin.color.copy(tone);
    if (names.length && !names.includes(name)) skin.color.lerp(skin.color.clone().set(SHEET), 0.74);
  }
}

/* ---------- Views ---------- */

/* Looking direction as the two angles of the model files: turn to the side, and height above the horizon. */
export const angles = (azimuth, elevation) => {
  const [a, b, c, d] = [Math.sin(azimuth), Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation)];
  return { eye: [-a * d, -b * d, c], up: [a * c, b * c, d] };
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/* From mm in the model to pixels on the page, for a view whose centre is at `at`. */
export const projector = ({ at, eye, up, scale, centre = [0, 0, 0] }) => {
  const right = cross(up, eye);
  return p => { const d = [p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]]; return [at[0] + scale * dot(d, right), at[1] - scale * dot(d, up)]; };
};

/* A canvas that can hold several views of 3D scenes. */
export class Board {
  constructor(T, canvas) {
    this.T = T;
    this.pen = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.pen.autoClear = false;
    this.pen.localClippingEnabled = true;
    this.pen.setClearColor(0, 0);
    this.lens = new T.OrthographicCamera(-1, 1, 1, -1, 1, 2000);
  }
  resize(W, H, ratio = sharpness()) {
    this.W = W; this.H = H;
    this.pen.setPixelRatio(ratio);
    this.pen.setSize(W, H, false);
  }
  clear() { this.window(null); this.pen.clear(); }
  /* Limits what follows to a rectangle of the page, or to nothing. */
  window(box) {
    this.pen.setScissorTest(!!box);
    if (box) this.pen.setScissor(box[0], this.H - box[3], box[2] - box[0], box[3] - box[1]);
  }
  /* view: {at, box: [w, h] in pixels, eye, up, scale, centre}. Returns its projector. */
  view(scene, view) {
    const { at: [x, y], box: [w, h], eye, up, scale, centre = [0, 0, 0] } = view, { lens, pen } = this;
    pen.setViewport(x - w / 2, this.H - y - h / 2, w, h);
    this.window([x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
    Object.assign(lens, { left: -w / 2 / scale, right: w / 2 / scale, top: h / 2 / scale, bottom: -h / 2 / scale });
    lens.position.set(...eye).multiplyScalar(900).add(new this.T.Vector3(...centre));
    lens.up.set(...up);
    lens.lookAt(...centre);
    lens.updateProjectionMatrix();
    pen.clearDepth();
    pen.render(scene, lens);
    return projector(view);
  }
  /* The whole canvas through any camera. */
  whole(scene, camera) {
    this.pen.setViewport(0, 0, this.W, this.H);
    this.pen.clearDepth();
    this.pen.render(scene, camera);
  }
}

/* Even light, a little stronger from the upper left. */
export function light(T, scene, strength = 0.98, side = 0.18) {
  const lamp = new T.DirectionalLight(0xffffff, side);
  lamp.position.set(-260, 320, 600);
  scene.add(new T.HemisphereLight(0xffffff, 0x8fa0ab, strength), lamp);
  return scene;
}
