/* The drone in 3D, for every scene where it flies. Its frame is the file that goes to the printer. Sizes in mm. */

import { loadModel, dress } from "./model.js";
import { INK, DEEP } from "./drawing.js";
import { HOVER } from "./flight.js";

export const ARM = 40, PROP = 37.5, PROP_TOP = 21, LEG = 12;                // motors from the middle, propeller radius, height of the propellers, and of the legs
export const CORNERS = [[ARM, -ARM], [-ARM, -ARM], [-ARM, ARM], [ARM, ARM]];  // in the order of the motors in flight.js

/* One part for each propeller, centred on its motor so that it can turn. */
function separate({ propF, propB, ...parts }) {
  CORNERS.forEach(([x, y], i) => {
    const { points, faces, ...rest } = x > 0 ? propF : propB, keep = [];
    for (let t = 0; t < faces.length; t += 3) if (points[faces[t] * 3] * x > 0 && points[faces[t] * 3 + 1] * y > 0) keep.push(faces[t], faces[t + 1], faces[t + 2]);
    parts["prop" + i] = { ...rest, points: points.map((v, k) => v - [x, y, 0][k % 3]), faces: Uint16Array.from(keep), at: [x, y, 0] };
  });
  return parts;
}
let model = null;
export const loadDrone = url => model ||= loadModel(url, separate);

const ring = (T, r) => new T.BufferGeometry().setFromPoints(Array.from({ length: 73 }, (_, k) => new T.Vector3(r * Math.cos(k * Math.PI / 36), r * Math.sin(k * Math.PI / 36), 0)));

/* The drone in its own colours, with see-through discs where the propellers spin. small: for scenes where it is only a few centimetres wide. */
export class Craft {
  constructor(model, { edge = 0.2, small = false } = {}) {
    const { T } = model;
    this.group = dress(model, { edge, rim: DEEP, lines: !small });
    this.angles = [0, 0, 0, 0];
    this.blades = CORNERS.map((_, i) => this.group.parts["prop" + i]);
    for (const b of this.blades) { for (const m of b.materials) m.transparent = true; b.group.visible = !small; }
    this.discs = CORNERS.map(([x, y]) => {
      const disc = new T.Group();
      disc.position.set(x, y, PROP_TOP);
      disc.add(new T.Mesh(new T.CircleGeometry(PROP, 64), new T.MeshBasicMaterial({ color: INK, transparent: true, opacity: small ? 0.3 : 0.16, depthWrite: false, side: T.DoubleSide })), new T.Line(ring(T, PROP), new T.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.8 })));
      this.group.add(disc);
      return disc;
    });
  }
  /* Turns the propellers by one step of 1/60 s, at a speed that goes with the thrust of each motor. */
  spin(motors) { motors.forEach((f, i) => { this.angles[i] += (i % 2 ? -1 : 1) * 0.62 * Math.sqrt(Math.max(f, 0) / HOVER); }); }
  /* pos in mm. going: 0 with the propellers still, 1 at full speed. */
  place([x, y, z], [w, i, j, k], going = 1) {
    this.group.position.set(x, y, z);
    this.group.quaternion.set(i, j, k, w);
    this.blades.forEach((b, n) => { b.group.rotation.z = this.angles[n]; for (const m of b.materials) m.opacity = 1 - 0.72 * going; });
    for (const d of this.discs) d.visible = going > 0.3;
  }
}
