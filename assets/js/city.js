/* The city on sheet 1 in 3D, from straight above: buildings with windows and roofs, a floor with hatching over what the drone can't see,
   the drone, and its guesses. Sizes in mm, with the middle of the city at 0, 0. */

import { SHEET, INK, SOFT, MARK, WALL, SEEN, HATCH } from "./drawing.js";
import { Craft } from "./craft.js";
import { sharpness } from "./model.js";

export const EYE = 2300;                                     // height of the camera

export function buildCity(model, { size: [cw, ch], boxes }) {
  const { T } = model, color = c => new T.Color(c), glsl = c => { const q = color(c); return `vec4(${q.r.toFixed(4)}, ${q.g.toFixed(4)}, ${q.b.toFixed(4)}, 1.)`; };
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
  function building([x, y, ...rest], n) {
    const [w, d, h] = rest.map(v => v * 1000), all = new T.Group(), windows = [], roof = [], flip = n % 2 ? -1 : 1;
    const frame = (at, list) => { const q = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)]; for (let i = 0; i < 4; i++) list.push(...q[i], ...q[(i + 1) % 4]); };
    all.position.set((x - cw / 2) * 1000 + w / 2, (y - ch / 2) * 1000 + d / 2, 0);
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

  const scene = new T.Scene(), pitch = 8 * sharpness(), lamp = new T.HemisphereLight(0xffffff, 0x8f9c9b, 1);
  const floor = new T.Mesh(new T.PlaneGeometry(9000, 9000), new T.ShaderMaterial({
    vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `void main() { gl_FragColor = abs(mod(gl_FragCoord.x - gl_FragCoord.y, ${pitch.toFixed(1)}) - ${(pitch / 2).toFixed(1)}) < 1. ? ${glsl(HATCH)} : ${glsl(SHEET)}; }`,
  }));
  const seen = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: SEEN, side: T.DoubleSide })), rim = new T.LineLoop(new T.BufferGeometry(), pen(MARK));
  const craft = new Craft(model, { edge: 1.5, small: true }), dots = new T.InstancedMesh(new T.CircleGeometry(8.5, 14), new T.MeshBasicMaterial({ color: MARK }), 140);
  lamp.position.set(0, 0, 1);
  floor.position.z = -2;
  seen.frustumCulled = rim.frustumCulled = dots.frustumCulled = false;
  scene.add(lamp, floor, seen, rim, dots, craft.group, ...boxes.map(building));

  /* Moves everything that moves. view: the outline of what the drone sees. guesses: null while the target is in view. All in mm. */
  function update({ pos, quat, view, guesses }) {
    const place = new T.Matrix4();
    seen.geometry.setAttribute("position", new T.Float32BufferAttribute(view.flatMap((q, i) => [pos[0], pos[1], 0, ...q, 0, ...view[(i + 1) % view.length], 0]), 3));
    rim.geometry.setAttribute("position", new T.Float32BufferAttribute(view.flatMap(q => [...q, 1]), 3));
    craft.place(pos, quat);
    dots.visible = !!guesses;
    guesses?.forEach(([x, y], i) => dots.setMatrixAt(i, place.makeTranslation(x, y, 2)));
    dots.instanceMatrix.needsUpdate = true;
  }
  return { scene, update };
}
