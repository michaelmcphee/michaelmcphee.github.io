/* Sheet 2: the visitor hides between buildings, and the drone keeps them in view or goes looking for them.
   chase.js decides where everything goes. This file draws it: a city from straight above, with hatching over what the drone can't see. */

import { SHEET, INK, SOFT, MARK, WALL, SEEN, HATCH, DEEP, line, write, circle, level, arrowhead, widthOf } from "./drawing.js";
import { Chase, COURSES } from "./chase.js";
import { loadDrone, Craft } from "./craft.js";
import { Board, light, sharpness } from "./model.js";
import { stage, sharpen, calm, near } from "./stage.js";

const EYE = 2300;                                            // mm, height of the camera
const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function search(root, model) {
  const { T } = model, field = root.querySelector(".field"), [solid, over] = field.querySelectorAll("canvas"), g = over.getContext("2d");
  const board = new Board(T, solid), camera = new T.PerspectiveCamera(50, 1, 50, 5000), show = { hidden: root.querySelector("[data-hidden]"), best: root.querySelector("[data-best]") };
  camera.position.set(0, 0, EYE);
  let W = 0, H = 0, k = 1, city = null, chase = null, best = 0, trail = [], held = 0;

  const color = c => new T.Color(c), glsl = c => { const q = color(c); return `vec4(${q.r.toFixed(4)}, ${q.g.toFixed(4)}, ${q.b.toFixed(4)}, 1.)`; };
  const pen = c => new T.LineBasicMaterial({ color: c }), behind = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
  const strokes = (points, c = INK) => new T.LineSegments(new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(points, 3)), pen(c));

  /* A box on the floor or on a roof: dark sides, a roof in the colour of the paper, white edges. */
  function block(w, d, h, x, y, z) {
    const shape = new T.BoxGeometry(w, d, h), wall = new T.MeshBasicMaterial({ color: WALL, ...behind }), roof = new T.MeshBasicMaterial({ color: SHEET, ...behind }), all = new T.Group();
    shape.translate(x, y, z + h / 2);
    all.add(new T.Mesh(shape, [wall, wall, wall, wall, roof, wall]), new T.LineSegments(new T.EdgesGeometry(shape), pen(INK)));
    return all;
  }

  /* Building n: windows on all four sides, a parapet, a stairwell, and fans on the roof. */
  function building([x, y, w, d, h], n, X, Y) {
    [w, d, h] = [w * 1000, d * 1000, h * 1000];
    const all = new T.Group(), windows = [], roof = [], flip = n % 2 ? -1 : 1;
    const frame = (at, list) => { const q = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)]; for (let i = 0; i < 4; i++) list.push(...q[i], ...q[(i + 1) % 4]); };
    all.position.set(X(x) + w / 2, Y(y) + d / 2, 0);
    all.add(block(w, d, h, 0, 0, 0));
    const nx = Math.round(w / 52), ny = Math.round(d / 52), floors = Math.max(2, Math.round(h / 80));
    for (let f = 0; f < floors; f++) {
      const z = (f + 0.25) * h / floors, tall = 0.55 * h / floors;
      for (const s of [-1, 1]) {
        for (let i = 0; i < nx; i++) frame((u, v) => [-w / 2 + (i + 0.2 + u * 0.6) * w / nx, s * (d / 2 + 1), z + v * tall], windows);
        for (let i = 0; i < ny; i++) frame((u, v) => [s * (w / 2 + 1), -d / 2 + (i + 0.2 + u * 0.6) * d / ny, z + v * tall], windows);
      }
    }
    frame((u, v) => [(u * 2 - 1) * (w / 2 - 10), (v * 2 - 1) * (d / 2 - 10), h + 1], roof);
    all.add(block(w * 0.26, d * 0.26, 34, -w * 0.2 * flip, d * 0.16, h));
    for (let i = 0; i < (n % 2 ? 2 : 3); i++) {
      const fx = w * 0.2 * flip + (n % 2 ? 0 : 42 * i - 60), fy = -d * 0.2 + (n % 2 ? 42 * i : 0);
      all.add(block(30, 30, 16, fx, fy, h));
      for (let q = 0; q < 20; q++) for (const o of [q, q + 1]) roof.push(fx + 10 * Math.cos(o * Math.PI / 10), fy + 10 * Math.sin(o * Math.PI / 10), h + 17);
    }
    all.add(strokes(windows, "#6F8DA3"), strokes(roof, SOFT));
    return all;
  }

  function build(name) {
    const course = COURSES[name], [cw, ch] = course.size, X = x => (x - cw / 2) * 1000, Y = y => (y - ch / 2) * 1000, scene = new T.Scene(), pitch = 8 * sharpness();
    const lamp = new T.HemisphereLight(0xffffff, 0x8f9c9b, 1);
    lamp.position.set(0, 0, 1);
    scene.add(lamp);
    const floor = new T.Mesh(new T.PlaneGeometry(cw * 1000, ch * 1000), new T.ShaderMaterial({
      vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: `void main() { gl_FragColor = abs(mod(gl_FragCoord.x + gl_FragCoord.y, ${pitch.toFixed(1)}) - ${(pitch / 2).toFixed(1)}) < 1. ? ${glsl(HATCH)} : ${glsl(SHEET)}; }`,
    }));
    floor.position.z = -2;
    const seen = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: SEEN, side: T.DoubleSide })), rim = new T.LineLoop(new T.BufferGeometry(), pen(MARK));
    seen.frustumCulled = rim.frustumCulled = false;
    const [a, b, c, d] = [X(0), X(cw), Y(0), Y(ch)];
    scene.add(floor, seen, rim, strokes([a, c, 0, b, c, 0, b, c, 0, b, d, 0, b, d, 0, a, d, 0, a, d, 0, a, c, 0]));
    course.boxes.forEach((box, n) => scene.add(building(box, n, X, Y)));
    const craft = new Craft(model, { edge: 1.5, small: true }), dots = new T.InstancedMesh(new T.CircleGeometry(8.5, 14), new T.MeshBasicMaterial({ color: MARK }), 140);
    dots.frustumCulled = false;
    scene.add(craft.group, dots);
    return { name, course, cw, ch, X, Y, scene, seen, rim, craft, dots };
  }

  const page = (x, y, z = 0) => { const q = k * EYE / (EYE - z * 1000); return [W / 2 + city.X(x) * q, H / 2 - city.Y(y) * q]; };     // m to pixels
  const floorAt = (px, py) => [(px - W / 2) / k / 1000 + city.cw / 2, (H / 2 - py) / k / 1000 + city.ch / 2];

  function layout(w, h) {
    W = w; H = h;
    const name = H > W ? "tall" : "wide";
    if (city?.name !== name) { city = build(name); chase = new Chase(city.course); trail = []; for (let i = 0; i < (calm ? 260 : 90); i++) step(); }
    k = Math.min((W - 26) / city.cw, (H - 60) / city.ch) / 1000;
    board.resize(W, H);
    Object.assign(camera, { fov: 2 * Math.atan(H / 2 / k / EYE) * 180 / Math.PI, aspect: W / H });
    camera.updateProjectionMatrix();
    sharpen(over, g, W, H);
  }

  function step() {
    if (chase.pointer && held && chase.time > held) { chase.pointer = null; held = 0; }
    chase.step();
    trail.push([...chase.drone.pos]);
    if (trail.length > 140) trail.shift();
    if (!chase.seen && chase.pointer) best = Math.max(best, chase.hidden);
  }

  const label = (text, x, y) => { const half = widthOf(g, text, 18) / 2 + 6; write(g, text, clip(x, half, W - half), y, { size: 18, align: "center", halo: SHEET }); };

  function draw() {
    const { X, Y, cw, ch, scene, seen, rim, craft, dots } = city, { drone, target, guesses } = chase, [x, y, z] = drone.pos;
    const view = chase.course.view(drone.pos).map(q => [clip(X(q[0]), X(0), X(cw)), clip(Y(q[1]), Y(0), Y(ch))]);
    const fan = view.flatMap((q, i) => [X(x), Y(y), 0, ...q, 0, ...view[(i + 1) % view.length], 0]), m = new T.Matrix4();
    seen.geometry.setAttribute("position", new T.Float32BufferAttribute(fan, 3));
    rim.geometry.setAttribute("position", new T.Float32BufferAttribute(view.flatMap(q => [...q, 1]), 3));
    craft.place([X(x), Y(y), z * 1000], drone.quat);
    guesses.forEach((q, i) => dots.setMatrixAt(i, m.makeTranslation(X(q.x), Y(q.y), 2)));
    dots.instanceMatrix.needsUpdate = true;
    dots.visible = !chase.seen;
    board.clear();
    board.whole(scene, camera);

    g.clearRect(0, 0, W, H);
    const you = page(...target), it = page(x, y, z), far = Math.hypot(you[0] - it[0], you[1] - it[1]), scale = clip(k / 0.352, 0.8, 1);
    line(g, trail.map(q => page(q[0], q[1], 0.15)), { dash: [2, 4] });
    circle(g, you, 13 * scale, { color: MARK, width: 2, dash: chase.seen ? [] : [4, 4] });
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) line(g, [[you[0] + u * 5 * scale, you[1] + v * 5 * scale], [you[0] + u * 21 * scale, you[1] + v * 21 * scale]], { color: MARK, width: 1.2 });
    if (chase.seen && far > 74) {
      const u = [(you[0] - it[0]) / far, (you[1] - it[1]) / far], a = [it[0] + u[0] * 34, it[1] + u[1] * 34], b = [you[0] - u[0] * 24, you[1] - u[1] * 24];
      line(g, [a, b], { color: MARK, width: 1.2 });
      arrowhead(g, a, b, 9, MARK);
    }
    if (chase.pointer) label("You", you[0], you[1] < 44 ? you[1] + 40 : you[1] - 25);
    if (!chase.seen) label(`Lost ${chase.pointer ? "you" : "it"} ${chase.hidden.toFixed(1)} s ago`, it[0], it[1] < 62 ? it[1] + 54 : it[1] - 42);
    const [left, top] = page(0, ch), [right] = page(cw, 0);
    level(g, [left, top], [right, top], top - 19, String(cw * 1000), { size: 18 });
    show.hidden.textContent = (chase.seen ? 0 : chase.hidden).toFixed(1) + " s";
    show.best.textContent = best ? best.toFixed(1) + " s" : "–";
  }

  function follow(e) {
    const o = field.getBoundingClientRect();
    chase.pointer = floorAt(e.clientX - o.left, e.clientY - o.top);
    held = e.pointerType === "mouse" ? 0 : chase.time + 4;
  }
  field.addEventListener("pointermove", follow);
  field.addEventListener("pointerdown", follow);
  field.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") chase.pointer = null; });
  field.addEventListener("keydown", e => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!move) return;
    e.preventDefault();
    const from = chase.pointer || chase.target;
    chase.pointer = [clip(from[0] + move[0] * 0.12, 0, city.cw), clip(from[1] + move[1] * 0.12, 0, city.ch)];
    held = 0;
  });
  field.addEventListener("blur", () => { chase.pointer = null; });
  stage(root, { box: field, layout, step, draw });
  root.scene = { step, draw, get chase() { return chase; }, get city() { return city; }, page };
}

for (const root of document.querySelectorAll("[data-search]")) near(root, () => loadDrone(root.querySelector(".field").dataset.model).then(model => search(root, model)).catch(error => console.warn("The 3D scene did not load.", error)));
