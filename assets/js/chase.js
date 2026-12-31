/* A target that hides behind buildings, and a drone that keeps it in view or goes looking for it.
   Everything here is seen from above, in metres: x to the right, y away from the viewer. */

import { Drone, DRONE, DT } from "./flight.js";

/* Each building is [x, y, width, depth, height]. */
export const COURSES = {
  wide: {
    size: [2.1, 1.4],
    boxes: [[0.265, 0.50, 0.30, 0.25, 0.30], [0.895, 0.32, 0.22, 0.33, 0.24], [1.515, 0.25, 0.32, 0.22, 0.20],
            [1.395, 0.90, 0.28, 0.20, 0.34], [0.635, 1.04, 0.22, 0.16, 0.26]],
    drone: [0.715, 0.20], target: [1.215, 0.72],
  },
  tall: {
    size: [1.25, 1.80],
    boxes: [[0.28, 0.28, 0.24, 0.22, 0.18], [0.82, 0.36, 0.18, 0.26, 0.24], [0.28, 0.80, 0.22, 0.24, 0.28],
            [0.80, 0.94, 0.20, 0.20, 0.22], [0.50, 1.36, 0.26, 0.18, 0.30]],
    drone: [0.66, 0.16], target: [0.66, 0.74],
  },
};
/* A course with this shape (width / height). The room that is left over goes around the outside. */
export function courseFor(shape) {
  const name = shape < 1 ? "tall" : "wide", { size: [w, h], boxes, drone, target } = COURSES[name], size = [Math.max(w, h * shape), Math.max(h, w / shape)];
  const move = ([x, y, ...rest]) => [x + (size[0] - w) / 2, y + (size[1] - h) / 2, ...rest];
  return { name, size, boxes: boxes.map(move), drone: move(drone), target: move(target) };
}

const ROTOR = 0.0375;                       // propeller radius
const REACH = DRONE.arm + ROTOR;            // centre to the outermost propeller tip
const PAD = REACH + 0.044;                  // distance the route keeps from a building
const FLOOR = REACH + 0.028;                // closer than this, back away first
const EDGE = REACH + 0.005;                 // distance from the edge of the course
export const RANGE = 0.8;                   // how far the drone can see
export const HEIGHT = 0.15;                 // flying height
const GROUND = 0.012, LIFTOFF = 1.2;        // height of its legs, and seconds to climb
const STANDOFF = 0.24;                      // distance it tries to keep from the target
const GUESSES = 140;
const SKIN = 0.015;                         // the target can get this close to a building
const TICK = 1 / 60;

const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/* ---------- Geometry: sight lines and shortest routes around the buildings ---------- */

export class Course {
  constructor({ size, boxes }) {
    this.size = size;
    this.boxes = boxes;
    this.graphs = new Map();
  }

  /* How far along a to b the first building is met, from 0 to 1. Infinity when the line is clear. */
  hit(a, b, pad = 0) {
    let first = Infinity;
    for (const [x, y, w, d] of this.boxes) {
      let near = 0, far = 1, miss = false;
      for (const [o, run, lo, hi] of [[a[0], b[0] - a[0], x - pad, x + w + pad], [a[1], b[1] - a[1], y - pad, y + d + pad]]) {
        if (Math.abs(run) < 1e-9) {
          if (o <= lo || o >= hi) miss = true;
        } else {
          const u = (lo - o) / run, v = (hi - o) / run;
          near = Math.max(near, Math.min(u, v));
          far = Math.min(far, Math.max(u, v));
        }
      }
      if (!miss && near < far) first = Math.min(first, near);
    }
    return first;
  }
  clear(a, b, pad = 0) { return this.hit(a, b, pad) === Infinity; }

  /* Is point q outside every building by pad, and inside the course by margin? */
  free(q, pad, margin) {
    if (q[0] <= margin || q[1] <= margin || q[0] >= this.size[0] - margin || q[1] >= this.size[1] - margin) return false;
    return !this.boxes.some(([x, y, w, d]) => q[0] > x - pad && q[0] < x + w + pad && q[1] > y - pad && q[1] < y + d + pad);
  }

  /* The nearest building to q, and how far outside it q is. */
  nearest(q) {
    let best = null, gap = Infinity;
    for (const b of this.boxes) {
      const g = Math.max(b[0] - q[0], q[0] - b[0] - b[2], b[1] - q[1], q[1] - b[1] - b[3]);
      if (g < gap) { gap = g; best = b; }
    }
    return { box: best, gap };
  }

  /* Move q straight out of its nearest building until it is pad away. */
  pushOut(q, pad) {
    const [x, y, w, d] = this.nearest(q).box;
    const out = [q[0] - x, x + w - q[0], q[1] - y, y + d - q[1]], side = out.indexOf(Math.min(...out)), r = [...q];
    r[side >> 1] = [x - pad, x + w + pad, y - pad, y + d + pad][side];
    return r;
  }

  /* The closest place to q where something with this much room can be. */
  settle(q, pad, margin) {
    const r = [clip(q[0], margin, this.size[0] - margin), clip(q[1], margin, this.size[1] - margin)];
    if (this.free(r, pad, margin * 0.99)) return r;
    let best = r, reach = Infinity;
    for (const [x, y, w, d] of this.boxes) {
      const e = pad + 1e-3;
      for (const p of [[x - e, r[1]], [x + w + e, r[1]], [r[0], y - e], [r[0], y + d + e],
                       [x - e, y - e], [x - e, y + d + e], [x + w + e, y - e], [x + w + e, y + d + e]]) {
        if (dist(p, r) < reach && this.free(p, pad, margin * 0.99)) { reach = dist(p, r); best = p; }
      }
    }
    return best;
  }

  /* Corners a route can bend around, and which of them see each other. Worked out once for each clearance. */
  graph(pad, margin) {
    const key = pad + "," + margin;
    if (!this.graphs.has(key)) {
      const e = pad + 0.008;
      const corners = this.boxes.flatMap(([x, y, w, d]) => [[x - e, y - e], [x - e, y + d + e], [x + w + e, y - e], [x + w + e, y + d + e]])
        .filter(c => this.free(c, pad, margin));
      const links = corners.map(a => corners.map(b => this.clear(a, b, pad) ? dist(a, b) : Infinity));
      this.graphs.set(key, { corners, links });
    }
    return this.graphs.get(key);
  }

  /* First point to head for on the shortest way from a to b (Dijkstra). Null when there is no way.
     near: clearance for the first stretch, smaller when a is already close to a building. */
  route(a, b, pad, margin, near = pad) {
    if (this.clear(a, b, near)) return b;
    const { corners, links } = this.graph(pad, margin), n = corners.length;
    const cost = corners.map(c => this.clear(a, c, near) ? dist(a, c) : Infinity);
    const end = corners.map(c => this.clear(c, b, pad) ? dist(c, b) : Infinity);
    const first = corners.map((_, i) => i), done = new Array(n).fill(false);
    let best = -1, total = Infinity;
    for (;;) {
      let i = -1;
      for (let j = 0; j < n; j++) if (!done[j] && cost[j] < Infinity && (i < 0 || cost[j] < cost[i])) i = j;
      if (i < 0 || cost[i] >= total) break;
      done[i] = true;
      if (cost[i] + end[i] < total) { total = cost[i] + end[i]; best = first[i]; }
      for (let j = 0; j < n; j++) if (cost[i] + links[i][j] < cost[j]) { cost[j] = cost[i] + links[i][j]; first[j] = first[i]; }
    }
    return best < 0 ? null : corners[best];
  }

  sees(a, b) { return dist(a, b) < RANGE && this.clear(a, b); }

  /* Outline of the floor that can be seen from a. Extra rays graze every corner, so shadows stay sharp. */
  view(a) {
    const angles = [];
    for (let i = 0; i < 72; i++) angles.push(i / 72 * 2 * Math.PI - Math.PI);
    for (const [x, y, w, d] of this.boxes) for (const c of [[x, y], [x + w, y], [x, y + d], [x + w, y + d]]) {
      const t = Math.atan2(c[1] - a[1], c[0] - a[0]);
      angles.push(t - 1e-4, t, t + 1e-4);
    }
    return angles.sort((p, q) => p - q).map(t => {
      const end = [a[0] + RANGE * Math.cos(t), a[1] + RANGE * Math.sin(t)], h = Math.min(this.hit(a, end), 1);
      return [a[0] + (end[0] - a[0]) * h, a[1] + (end[1] - a[1]) * h];
    });
  }
}

/* ---------- The chase ---------- */

/* target: its speed when nobody moves it. run: how fast it gets to a visitor who comes in, or around a building.
   lead: the drone needs about 0.1 s to tilt, so it hears about an acceleration this much earlier than
   about the position and speed that go with it. brake: speed allowed toward a building, per metre of room. */
export const SPEEDS = { target: 0.7, run: 6, drone: 0.85, accel: 3, smooth: 12, gain: 2.6, lead: 0.1, brake: 2.6 };

export class Chase {
  constructor(course, random = Math.random, speeds = SPEEDS) {
    this.course = new Course(course);
    this.random = random;
    this.speeds = speeds;
    this.target = [...course.target];
    this.targetVel = [0, 0];
    this.pointer = null;                    // where the visitor points, in metres
    this.pace = speeds.run;                 // how fast the target gets there. Slower for the arrow keys
    this.caught = false;                    // it has reached the pointer, and from then on it is exactly there
    this.stroll = { aim: [...course.target], until: 0 };
    this.time = 0;
    this.steps = 0;

    this.ref = [...course.drone];           // the point the controller is told to fly to, with its speed and acceleration
    this.refVel = [0, 0];
    this.refAcc = [0, 0];
    this.late = [];                         // recent positions and speeds, waiting for the lead time to pass
    this.goal = [...course.drone];
    this.replan = 0;
    this.now = [...course.drone];
    this.drone = new Drone([...course.drone, GROUND]);
    this.drone.motors = [0, 0, 0, 0];

    this.seen = true;
    this.hidden = 0;                        // s since the target was last seen
    this.longest = 0;
    this.last = { at: [...course.target], speed: 0.3 };         // when it was last seen
    this.guesses = Array.from({ length: GUESSES }, () => ({ x: this.target[0], y: this.target[1], heading: 0, speed: 0, pace: this.between(0.5, 1.2) }));
  }

  between(a, b) { return a + (b - a) * this.random(); }
  pick(list) { return list[Math.floor(this.random() * list.length)]; }
  spot(pad, margin) {
    for (;;) {
      const q = [this.between(margin, this.course.size[0] - margin), this.between(margin, this.course.size[1] - margin)];
      if (this.course.free(q, pad, margin * 0.99)) return q;
    }
  }

  /* Advance by one frame of 1/60 s. */
  step(wind = null) {
    this.time += TICK;
    this.moveTarget();
    const here = [this.drone.pos[0], this.drone.pos[1]];
    this.seen = this.course.sees(here, this.target);
    if (this.seen) this.follow(here); else this.search(here);
    if (this.time > LIFTOFF) this.steer();
    for (; this.steps * DT < this.time; this.steps++) {
      for (let i = 0; i < 2; i++) { this.refVel[i] += this.refAcc[i] * DT; this.ref[i] += this.refVel[i] * DT; }
      this.late.push([...this.ref, ...this.refVel]);
      if (this.late.length > 1 + this.speeds.lead / DT) this.late.shift();
      const [x, y, u, v] = this.late[0];
      this.now = [x, y];
      const [z, climb, push] = this.lift(this.steps * DT);
      this.drone.step({ pos: [x, y, z], vel: [u, v, climb], accel: [...this.refAcc, push], yaw: 0 }, wind ? wind.step() : undefined);
      if (this.drone.pos[2] < GROUND) Object.assign(this.drone, { pos: [...this.now, GROUND], vel: [0, 0, 0], quat: [1, 0, 0, 0], omega: [0, 0, 0] });
    }
  }

  /* Smooth climb from the ground: height, speed and acceleration. */
  lift(t) {
    const u = clip(t / LIFTOFF, 0, 1), rise = HEIGHT - GROUND;
    return [GROUND + rise * u * u * (3 - 2 * u), rise * 6 * u * (1 - u) / LIFTOFF, u < 1 ? rise * (6 - 12 * u) / LIFTOFF ** 2 : 0];
  }

  /* The target is exactly where the visitor points, or against the wall when they point at a building.
     With no visitor it picks its own places to hide. */
  moveTarget() {
    const c = this.course, old = this.target;
    if (this.pointer) {
      const aim = this.aim();
      if (this.caught && c.clear(old, aim)) this.target = aim; else this.run(aim, this.pace, SKIN, -1);
      this.caught = this.pace >= this.speeds.run && (this.caught || dist(this.target, aim) < 1e-6);
    } else {
      this.caught = false;
      if (this.time > this.stroll.until) {
        const tries = Array.from({ length: 6 }, () => this.spot(0.05, 0.05)), here = this.drone.pos;
        this.stroll = { aim: tries.find(q => !c.sees(here, q)) || tries[0], until: this.time + this.between(1.4, 3.4) };
      }
      this.run(this.stroll.aim, this.speeds.target, 0.045, 0.04);
    }
    this.targetVel = this.targetVel.map((v, i) => v + ((this.target[i] - old[i]) / TICK - v) * 0.3);
  }

  /* The place for the target that is closest to the pointer. It may be past the edge of the course, because the picture is a little wider. */
  aim() { return this.course.settle(this.pointer, SKIN, -1); }

  /* Where to draw the target at this moment. The pointer can have moved since the last step. */
  get mark() {
    const aim = this.pointer && this.caught && this.aim();
    return aim && this.course.clear(this.target, aim) ? aim : this.target;
  }

  /* One frame on the way to a place, around the buildings. */
  run(aim, pace, pad, margin) {
    const c = this.course;
    for (let left = pace * TICK, i = 0; left > 1e-9 && i < 5; i++) {
      const next = c.route(this.target, aim, pad, margin, Math.min(pad, c.nearest(this.target).gap - 1e-4)) || aim, d = dist(next, this.target), part = d > left ? left / d : 1;
      this.target = this.target.map((v, j) => v + (next[j] - v) * part);
      left -= d;
      if (next === aim) break;
    }
  }

  /* Target in view: hover a short way from it, on the side that is easiest to reach. */
  follow(here) {
    const c = this.course, t = this.target, speed = Math.hypot(...this.targetVel);
    this.hidden = 0;
    this.last = { at: t, speed: clip(speed, 0.15, 0.7) };
    const heading = Math.atan2(this.targetVel[1], this.targetVel[0]);
    for (const g of this.guesses) {
      g.x = t[0] + this.between(-0.012, 0.012);
      g.y = t[1] + this.between(-0.012, 0.012);
      g.heading = heading + this.between(-0.7, 0.7);
      g.speed = speed * g.pace;
    }
    const side = Math.atan2(here[1] - t[1], here[0] - t[0]);
    for (let i = 0; i < 18; i++) {
      const a = side + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.35, q = [t[0] + STANDOFF * Math.cos(a), t[1] + STANDOFF * Math.sin(a)];
      if (c.free(q, PAD + 0.004, EDGE) && c.clear(t, q)) { this.goal = q; return; }
    }
    this.goal = c.settle(t, PAD + 0.004, EDGE);             // no room around it, such as in a corner
  }

  /* A place that the drone can't see. At first close to where the target was last seen, and later anywhere. */
  hideout(here) {
    const c = this.course, reach = 0.12 + 0.3 * this.hidden, around = () => reach * (this.between(-1, 1) + this.between(-1, 1) + this.between(-1, 1));
    for (let i = 0; i < 40; i++) {
      const q = i < 24 ? this.last.at.map(v => v + around()) : this.spot(0.015, 0.05);
      if (c.free(q, 0.015, 0.04) && !c.sees(here, q)) return q;
    }
    return null;
  }

  /* Target hidden: the guesses go on at the speed it had, and slow down. The ones in the drone's view are wrong, so they start again
     at one of the others, or somewhere new, because a visitor can be fast. The drone flies to where it would uncover the most of them. */
  search(here) {
    const c = this.course;
    this.hidden += TICK;
    this.longest = Math.max(this.longest, this.hidden);
    this.replan -= TICK;
    for (const g of this.guesses) {
      g.heading += this.between(-2, 2) * Math.sqrt(TICK);
      g.speed += (this.last.speed * g.pace - g.speed) * TICK / 0.12;
      const q = [g.x + Math.cos(g.heading) * g.speed * TICK, g.y + Math.sin(g.heading) * g.speed * TICK];
      if (c.free(q, 0.015, 0.04)) [g.x, g.y] = q; else g.heading = this.between(0, 2 * Math.PI);
    }
    const wrong = [], possible = [];
    for (const g of this.guesses) (c.sees(here, [g.x, g.y]) ? wrong : possible).push(g);
    for (const g of wrong) {
      const o = possible.length && this.random() < 0.85 ? this.pick(possible) : null, q = o ? [o.x, o.y] : this.hideout(here);
      if (q) { [g.x, g.y] = q; g.heading = this.between(0, 2 * Math.PI); g.speed = Math.min(g.speed, 0.7); }
    }
    if (this.replan > 0 && dist(here, this.goal) > 0.04) return;
    this.replan = 0.35;
    let best = -Infinity;
    for (let i = 0; i < 28; i++) {
      const g = this.pick(this.guesses), a = this.between(0, 2 * Math.PI), r = this.between(0.08, 0.4);
      const q = [g.x + r * Math.cos(a), g.y + r * Math.sin(a)];
      if (!c.free(q, PAD + 0.004, EDGE)) continue;
      const score = this.guesses.reduce((n, o) => n + c.sees(q, [o.x, o.y]), 0) / GUESSES - 0.55 * dist(q, here);
      if (score > best) { best = score; this.goal = q; }
    }
  }

  /* Next point on a route that keeps the propellers clear of the buildings. */
  waypoint() {
    const c = this.course, { gap } = c.nearest(this.ref);
    if (gap < FLOOR) return c.pushOut(this.ref, PAD);
    return c.route(this.ref, this.goal, PAD, EDGE, Math.min(PAD, gap - 0.001)) || c.pushOut(this.ref, PAD);
  }

  /* Smooth reference: limited speed and acceleration, so the controller can follow it closely. */
  steer() {
    const next = this.waypoint(), e = [next[0] - this.ref[0], next[1] - this.ref[1]], m = Math.max(Math.hypot(...e), 1e-9);
    const speed = Math.min(this.speeds.drone, this.speeds.gain * m), want = e.map(v => v / m * speed);
    for (const [x, y, w, d] of this.course.boxes) {
      const gaps = [Math.max(x - this.ref[0], this.ref[0] - x - w), Math.max(y - this.ref[1], this.ref[1] - y - d)];
      const i = gaps[0] > gaps[1] ? 0 : 1, toward = this.ref[i] < [x, y][i] ? 1 : -1;
      const most = this.speeds.brake * (gaps[i] - FLOOR);
      if (want[i] * toward > most) want[i] = most * toward;
    }
    let a = want.map((v, i) => 6 * (v - this.refVel[i]));
    const size = Math.hypot(...a);
    if (size > this.speeds.accel) a = a.map(v => v * this.speeds.accel / size);
    this.refAcc = this.refAcc.map((v, i) => v + (a[i] - v) * Math.min(1, this.speeds.smooth * TICK));
  }
}
