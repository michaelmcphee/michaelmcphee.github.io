/* Sheet 1: the drawing of the drone, and the drone itself. It takes off from its own top view and follows the visitor.
   The project's flight controller (flight.js) flies it, 500 steps per second. The flat views lean the way it leans. */

import { SHEET, INK, SOFT, MARK, NUMBER, CENTRE, PHANTOM, line, trace, circle, write, arrowhead, level, upright, leader, balloon, target as crosshair } from "./drawing.js";
import { Drone, DT, euler } from "./flight.js";
import { Course } from "./chase.js";
import { loadDrone, Craft, CORNERS, ARM, PROP, PROP_TOP, LEG } from "./craft.js";
import { Board, dress, light } from "./model.js";
import { stage, sharpen, calm, TICK } from "./stage.js";

const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), smooth = t => t * t * (3 - 2 * t);
const EYE = 1, FLY = 0.132, REST = 0.012;                  // m above the paper: the camera, the drone in flight, and the drone on its legs
const SPAN = ARM + PROP;                                   // mm, half of the width over the propellers
const FRAME = 23;                                          // px, the numbered border

/* ---------- Flight: positions in metres on the paper ---------- */

const BODY = 0.085, EDGE = 0.08, KEEP = 0.099;            // m of room: around the body, to the edge of the sheet, and to the visitor
const SPEED = 0.9, ACCEL = 3, BRAKE = 2.2, TAKEOFF = 1.1;  // m/s, m/s^2, and s. The controller leans up to 20 degrees, and this needs 17.
const SMOOTH = 10, LEAD = 6;                               // steps of 1/60 s: the length of the average, and how much earlier it hears about an acceleration, because it needs time to tilt

const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const span = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
const allowed = gap => Math.min(SPEED, 5 * gap, Math.sqrt(2 * BRAKE * Math.max(gap, 0)));       // the speed from which it can still stop in time

class Pilot {
  constructor([x, y]) {
    this.drone = new Drone([x, y, REST]);
    this.drone.motors = [0, 0, 0, 0];
    this.at = [x, y]; this.vel = [0, 0];                   // the planned path, and its last positions, speeds, and accelerations
    this.path = Array.from({ length: SMOOTH }, () => [x, y, 0, 0, 0, 0]);
    this.told = Array.from({ length: LEAD + 2 }, () => [x, y, 0, 0, 0, 0]);         // the same after smoothing
    this.yaw = this.time = this.steps = this.up = 0;
  }
  /* aim: where the visitor points, or null. home: where to wait. room: {lo, hi, walls} with the text as walls. */
  step(aim, home, room) {
    this.time += TICK;
    this.up = Math.min(1, this.time / TAKEOFF);
    const [x, y] = this.drone.pos;
    let goal = home;
    if (aim) {
      const e = [x - aim[0], y - aim[1]], n = Math.hypot(...e) || 1;
      goal = this.free([aim[0] + e[0] / n * KEEP, aim[1] + e[1] / n * KEEP], room);
      if (this.up > 0.75) this.yaw += clip(wrap(Math.atan2(-e[1], -e[0]) - this.yaw) * 0.08, -2 * TICK, 2 * TICK);
    }
    this.plan(this.up > 0.75 ? goal : this.at, room);
    const { told } = this, then = told[0].slice(0, 4), soon = told[1].slice(0, 4), push = told.slice(-2).map(q => q.slice(4));
    for (; this.steps * DT < this.time; this.steps++) {
      const f = 1 - (this.time - this.steps * DT) / TICK, [u, v, du, dv] = mix(then, soon, f), [ax, ay] = mix(...push, f);
      const t = Math.min(1, this.steps * DT / TAKEOFF), rise = FLY - REST, late = wrap(this.yaw - euler(this.drone.quat)[2]), c = Math.cos(late), s = Math.sin(late);
      this.drone.step({                                    // while it turns, its nose is a little behind, so the push is turned by as much
        pos: [u, v, REST + rise * smooth(t)], vel: [du, dv, rise * 6 * t * (1 - t) / TAKEOFF],
        accel: [c * ax - s * ay, s * ax + c * ay, t < 1 ? rise * (6 - 12 * t) / TAKEOFF ** 2 : 0], yaw: this.yaw,
      });
      if (this.drone.pos[2] < REST) Object.assign(this.drone, { pos: [this.drone.pos[0], this.drone.pos[1], REST], vel: [0, 0, 0] });
    }
  }
  /* The nearest place to p where the body covers no text and stays on the sheet. */
  free(p, { lo, hi, walls }) {
    let q = p.map((v, i) => clip(v, lo[i], hi[i]));
    for (let again = 0; again < 3; again++) for (const [a, b, c, d] of walls) {
      if (q[0] <= a || q[0] >= c || q[1] <= b || q[1] >= d) continue;
      const out = [[a, q[1]], [c, q[1]], [q[0], b], [q[0], d]].filter(o => o.every((v, i) => v >= lo[i] - 1e-9 && v <= hi[i] + 1e-9)).sort((u, v) => Math.hypot(u[0] - q[0], u[1] - q[1]) - Math.hypot(v[0] - q[0], v[1] - q[1]))[0];
      if (out) q = out;
    }
    return q;
  }
  /* The next point of the path. It slows down in front of text, slides along it, and never goes in. */
  plan(goal, room) {
    const { course, corner } = room, inside = p => p.map((v, i) => v - corner[i]), from = inside(this.at), to = inside(goal), via = course.route(from, to, BODY - 1e-6, EDGE - 1e-6) || to;       // the shortest way around the text
    const n = Math.max(span(from, via), 1e-9), want = [0, 1].map(i => (via[i] - from[i]) / n * allowed(0.7 * (n + span(via, to))));
    for (const [a, b, c, d] of room.walls) {
      const gaps = [Math.max(a - this.at[0], this.at[0] - c), Math.max(b - this.at[1], this.at[1] - d)], i = gaps[0] > gaps[1] ? 0 : 1, toward = this.at[i] <= [a, b][i] + 1e-6 ? 1 : -1, most = allowed(gaps[i]);
      if (want[i] * toward > most) want[i] = most * toward;
    }
    const was = [...this.vel], turn = [want[0] - was[0], want[1] - was[1]], k = Math.min(1, ACCEL * TICK / Math.max(Math.hypot(...turn), 1e-9));
    const next = [0, 1].map(i => this.at[i] + (was[i] + turn[i] * k) * TICK), at = this.free(next, room);
    this.vel = [0, 1].map(i => at[i] === next[i] ? was[i] + turn[i] * k : 0);
    this.at = at;
    this.path.shift(); this.path.push([...at, ...this.vel, ...this.vel.map((v, i) => (v - was[i]) / TICK)]);
    this.told.shift(); this.told.push(this.path[0].map((_, i) => this.path.reduce((sum, q) => sum + q[i], 0) / SMOOTH));
  }
}

/* ---------- The sheet ---------- */

function opening(root) {
  const find = s => root.querySelector(s), field = find(".field"), [under, solid, over] = field.querySelectorAll("canvas"), g = under.getContext("2d"), h = over.getContext("2d");
  let W = 0, H = 0, wide = true, S = 1.9, at = {}, room = null, home = [0, 0], windows = [], blocks = [];
  let art = null, pilot = null, pointer = null, held = 0, clock = 0;
  const picture = new Image();                              // the four views, for the moment before the 3D part has loaded
  const stroll = { from: null, to: null, start: 0, time: 1, spot: null };

  /* Paper and page: the camera looks straight down on the middle of the sheet. */
  const page = (x, y, z = 0) => { const k = S * 1000 * EYE / (EYE - z); return [W / 2 + x * k, H / 2 - y * k]; };
  const paper = (px, py, z = FLY) => { const k = S * 1000 * EYE / (EYE - z); return [(px - W / 2) / k, (H / 2 - py) / k]; };

  /* ----- Where everything goes ----- */

  const box = (...elements) => {
    const o = field.getBoundingClientRect(), r = elements.map(e => e.getBoundingClientRect());
    return [Math.min(...r.map(e => e.left)) - o.left, Math.min(...r.map(e => e.top)) - o.top, Math.max(...r.map(e => e.right)) - o.left, Math.max(...r.map(e => e.bottom)) - o.top];
  };

  /* Scale and centre of each view: as large as the text, the notes, and the card allow. */
  function arrange() {
    if (!wide && W < 860) {                                // phone: top view with room to fly, and the section under it
      const S = Math.min(1.45, W / 285), y = 50 + SPAN * S;
      return { S, top: [W / 2, y], cut: [W / 2, H - 126], low: true };
    }
    const F = wide ? FRAME + 13 : 8, [name, words, notes, card] = blocks, most = 1.9 * (wide ? clip(Math.min(W / 1360, H / 760), 1, 1.2) : 1);
    for (const front of wide ? [true, false] : [true]) for (let S = most; S > (front && wide ? 1.35 : 0.9); S -= 0.02) {
      const half = SPAN * S, low = PROP_TOP * S, legs = LEG * S, first = F + 44 + half, spare = H - 2 * F - (44 + 2 * half + 56 + low + legs + 58);
      if (spare < 0) continue;
      const rim = Math.max(half + 8, 146), cx = W - F - 10 - rim, reach = half + 74 + low;                  // the section in the corner, and how far away the front view is
      for (const y of wide ? [first + Math.min(60, spare * 0.35), front ? card[1] - half - 12 : first + Math.max(0, name[3] + 14 - F), first + spare * 0.6] : [first + Math.min(60, spare * 0.35)]) {
        if (y < first || y > first + spare) continue;
        const rest = spare - (y - first), side = y + half + 56 + Math.min(46, rest * 0.4) + low;
        const left = wide ? Math.max(y - half - 44 < name[3] + 10 ? name[2] + half + 34 : 0, words[2] + half + 56) : F + half + 54;
        const right = Math.min(wide ? card[0] - half - 40 : Infinity, cx - rim - 30 - (front ? reach + legs : half + 60), wide && front && y + half + 10 > card[1] ? card[0] - reach - legs - 34 : Infinity);
        if (left > right) continue;
        const x = left + (right - left) * 0.4, cy = wide ? F + 100 + Math.max(0, (card[1] - 132 - F - 100) * 0.35) : H / 2 - 20;
        return { S, top: [x, y], side: [x, side], front: front ? [x + reach, y] : null, cut: !wide || card[1] - 132 >= F + 92 ? [cx, cy] : null };
      }
    }
    return { S: 1, top: [W / 2, H / 2] };
  }

  function layout(w, t) {
    W = w; H = t;
    wide = getComputedStyle(field).position === "absolute";
    blocks = wide ? [box(find("h1")), box(find(".words p")), box(find(".notes")), box(find(".card"))] : [];
    at = arrange();
    S = at.S;
    const lo = paper(FRAME, H - FRAME), hi = paper(W - FRAME, FRAME), text = blocks.map(([a, b, c, d]) => [...paper(a, d), ...paper(c, b)]);
    room = {
      lo: lo.map(v => v + EDGE), hi: hi.map(v => v - EDGE), corner: lo,
      walls: text.map(([a, b, c, d]) => [a - BODY, b - BODY, c + BODY, d + BODY]),
      course: new Course({ size: [hi[0] - lo[0], hi[1] - lo[1]], boxes: text.map(([a, b, c, d]) => [a - lo[0], b - lo[1], c - a, d - b]) }),
    };
    home = paper(...at.top, REST);
    windows = wide ? [[FRAME, FRAME, blocks[3][0], H - FRAME], [blocks[3][0], FRAME, W - FRAME, blocks[3][1]]] : [[0, 0, W, H]];     // the shadow never falls on the card
    sharpen(under, g, W, H); sharpen(over, h, W, H);
    if (art) art.board.resize(W, H);
    if (!pilot || !pilot.time) pilot = new Pilot(home);
    stroll.to = null;
    still();
  }

  /* ----- Lines that never move ----- */

  function still() {
    g.clearRect(0, 0, W, H);
    const { top: [x, y], side, front, cut, low } = at, half = SPAN * S, m = ARM * S, r = PROP * S, soft = { color: SOFT, width: 0.9, dash: CENTRE };
    for (const [u, v] of CORNERS) circle(g, [x + u * S, y - v * S], r, { color: SOFT, width: 0.9, dash: PHANTOM });
    for (const j of [-1, 1]) {                             // centre lines run on from one view to the next
      line(g, [[x - half - 14, y + j * m], [front ? front[0] + LEG * S + 20 : x + half + 14, y + j * m]], soft);
      line(g, [[x + j * m, y - half - 14], [x + j * m, side ? side[1] + LEG * S + 14 : y + half + 14]], soft);
    }
    level(g, [x - m, y - m - r - 2], [x + m, y - m - r - 2], y - half - 32, "80");
    if (low) level(g, [x - half, y + m], [x + half, y + m], y + half + 34, "155");
    if (side) {
      const [, v] = side;
      upright(g, [x - half, v - PROP_TOP * S], [x - half, v + LEG * S], x - half - 36, "33");
      level(g, [x - half, v - PROP_TOP * S + 14], [x + half, v - PROP_TOP * S + 14], v + LEG * S + 46, "155");
      const q = Math.SQRT1_2 * r, p = [x + m + q, y - m - q], hole = [x - 21.1 * S - 2, y + 21.1 * S + 4], shelf = y + half + 26;
      leader(g, p, [p[0] + 16, y - half - 12], "4 × Ø75");
      leader(g, hole, [hole[0] - (shelf - hole[1]) * 0.5, shelf], "4 × M3");
    }

    if (!art && picture.naturalWidth) {
      const q = picture.naturalWidth / 228, parts = { top: [0, 0, 168, 168], front: [168, 0, 60, 168], side: [0, 168, 168, 60], cut: [0, 228, 168, 60] };      // mm
      for (const [name, [u, v, w, t]] of Object.entries(parts)) if (at[name]) g.drawImage(picture, u * q, v * q, w * q, t * q, at[name][0] - w * S / 2, at[name][1] - t * S / 2, w * S, t * S);
    }
    if (cut) {
      const out = x + half + 26, [cx, cy] = cut;            // where the section is, and which way it looks
      line(g, [[x - half - 26, y], [out, y]], soft);
      for (const j of [-1, 1]) {
        const a = x + j * (half + 26);
        line(g, [[a - j * 16, y], [a, y], [a, y - 24]], { width: 2 });
        arrowhead(g, [a, y], [a, y - 36], 14);
        write(g, "A", a + j * 13, y, { size: 20, align: "center", middle: true });
      }
      line(g, [[cx, cy - 34 * S], [cx, cy + 22 * S]], soft);
      write(g, "Section A-A", cx, cy + 118, { size: 19, align: "center" });
      const part = (n, dx, dy, u, v) => balloon(g, n, [cx + dx, cy + dy], [cx + u * S, cy - v * S]), k = low ? 0.92 : 1;
      part(1, -122 * k, -82, -54, 21); part(2, 10 * k, -86, 4, 19); part(3, 62 * k, -86, 21.3, 8); part(5, 114 * k, -82, 23.5, 4.6);
      part(4, -122 * k, 70, -40, 6); part(9, -62 * k, 70, -19, -6); part(8, -4, 70, 3, -5); part(7, 58 * k, 70, 31.3, -6); part(6, 118 * k, 70, 42, -9);
    }
  }

  /* ----- The 3D part ----- */

  function build(model) {
    const { T } = model, craft = new Craft(model), flat = dress(model, { flat: true, edge: 0.16 }), cut = dress(model, { flat: true, edge: 0.16, knife: new T.Plane(new T.Vector3(0, 1, 0), 0) });
    const scenes = { flat: new T.Scene().add(flat), cut: new T.Scene().add(cut), air: light(T, new T.Scene().add(craft.group), 0.95, 0.35), dark: new T.Scene() };
    const cast = new T.Group();                             // the same shapes pressed onto the paper, hatched
    const shade = pitch => new T.ShaderMaterial({
      uniforms: { pitch: { value: pitch } },
      vertexShader: "void main() { vec4 w = modelMatrix * vec4(position, 1.); w.xy += vec2(.34, -.42) * max(w.z, 0.); w.z = .2; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: "uniform float pitch; void main() { if (abs(mod(gl_FragCoord.x + gl_FragCoord.y, pitch) - pitch * .5) > 1.35) discard; gl_FragColor = vec4(.016, .075, .125, 1.); }",
    });
    for (const [name, p] of Object.entries(model.parts)) if (!name.startsWith("prop")) cast.add(new T.Mesh(p.solid, shade(9)));
    for (const [x, y] of CORNERS) { const d = new T.Mesh(new T.CircleGeometry(PROP, 48), shade(18)); d.position.set(x, y, PROP_TOP); cast.add(d); }
    scenes.dark.add(cast);
    const board = new Board(T, solid), camera = new T.PerspectiveCamera(50, 1, 50, 2000);
    camera.position.set(0, 0, EYE * 1000);
    board.resize(W, H);
    return { T, board, craft, flat, cast, scenes, camera };
  }

  const views = {                                           // looking at the drone: from above, from its right, and from the front
    top: { eye: [0, 0, 1], up: [0, 1, 0], size: [168, 168] },
    side: { eye: [0, -1, 0], up: [0, 0, 1], size: [168, 60] },
    front: { eye: [1, 0, 0], up: [0, 1, 0], size: [60, 168] },
    cut: { eye: [0, -1, 0], up: [0, 0, 1], size: [168, 60] },
  };

  function draw() {
    if (!art) return;
    const { T, board, craft, flat, cast, scenes, camera } = art, { drone, up, time } = pilot, [w, i, j, k] = drone.quat, [, pitch, yaw] = euler(drone.quat), mm = drone.pos.map(v => v * 1000);
    craft.place(mm, drone.quat, Math.min(1, time * 3));
    cast.position.copy(craft.group.position); cast.quaternion.copy(craft.group.quaternion);
    flat.quaternion.set(i, j, k, w).premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -yaw));
    board.clear();
    for (const name in views) if (at[name]) board.view(name === "cut" ? scenes.cut : scenes.flat, { ...views[name], at: at[name], scale: S, box: views[name].size.map(v => v * S) });
    Object.assign(camera, { fov: 2 * Math.atan(H / 2 / S / 1000 / EYE) * 180 / Math.PI, aspect: W / H });
    camera.updateProjectionMatrix();
    if (time) for (const q of windows) { board.window(q); board.whole(scenes.dark, camera); }
    board.window(null);
    board.whole(scenes.air, camera);

    h.clearRect(0, 0, W, H);
    const spot = calm ? null : pointer || stroll.spot;
    if (spot && time) {
      crosshair(h, spot);
      const c = page(...drone.pos), D = Math.hypot(spot[0] - c[0], spot[1] - c[1]), u = [(spot[0] - c[0]) / D, (spot[1] - c[1]) / D], a = 33 * S, b = D - 30;
      if (up === 1 && b - a > 46) {                          // how far away the visitor is
        const p = [c[0] + u[0] * a, c[1] + u[1] * a], q = [c[0] + u[0] * b, c[1] + u[1] * b], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], text = String(Math.round(D / S));
        line(h, [p, q], { color: MARK, width: 1.2 }); arrowhead(h, q, p, 11, MARK); arrowhead(h, p, q, 11, MARK);
        h.fillStyle = SHEET; h.fillRect(m[0] - 19, m[1] - 11, 38, 22);
        write(h, text, ...m, { color: NUMBER, align: "center", middle: true });
      }
    }
    if (at.side && Math.abs(pitch) > 0.02) {                 // how far it leans, on the side view
      const x = at.side[0] + 30, y = at.side[1] - 4, r = 79 * S, s = Math.sin(pitch), c = Math.cos(pitch), a = 65 * S;
      line(h, [[x + a, y], [x + r + 10, y]], { width: 0.9 }); line(h, [[x + a * c, y + a * s], [x + (r + 10) * c, y + (r + 10) * s]], { width: 0.9 });
      h.beginPath(); h.arc(x, y, r, Math.min(0, pitch), Math.max(0, pitch)); h.strokeStyle = INK; h.lineWidth = 0.9; h.stroke();
      write(h, `${Math.abs(pitch * 180 / Math.PI).toFixed(0)}°`, x + r + 16, y + (r + 10) * s / 2, { middle: true });
    }
  }

  /* ----- One step of 1/60 s ----- */

  /* When nobody points at the sheet, the target wanders over the empty parts of it. */
  function wander() {
    if (!stroll.to || clock > stroll.start + stroll.time + 0.7) {
      const from = stroll.spot || pointer || [W * 0.5, H * 0.5], inside = ([x, y]) => blocks.some(([a, b, c, d]) => x > a - 34 && x < c + 34 && y > b - 34 && y < d + 34);
      let to = null;
      for (let i = 0; i < 40; i++) { const q = [50 + Math.random() * (W - 100), 50 + Math.random() * (H - 100)]; if (!inside(q) && Math.hypot(q[0] - from[0], q[1] - from[1]) > Math.min(W, H) * 0.35) { to = q; break; } }
      Object.assign(stroll, { from, to: to || from, start: clock });
      stroll.time = 0.5 + Math.hypot(stroll.to[0] - from[0], stroll.to[1] - from[1]) / 300;
    }
    const k = smooth(clip((clock - stroll.start) / stroll.time, 0, 1));
    stroll.spot = [0, 1].map(i => stroll.from[i] + (stroll.to[i] - stroll.from[i]) * k);
  }
  function step() {
    if (!art) return;
    clock += TICK;
    if (pointer && held && clock > held) { stroll.spot = pointer; stroll.to = null; pointer = null; held = 0; }
    if (pointer) { stroll.spot = pointer; stroll.to = null; } else if (pilot.up === 1) wander();
    const spot = pointer || (pilot.up === 1 ? stroll.spot : null);
    pilot.step(spot && paper(...spot), home, room);
    art.craft.spin(pilot.drone.motors);
  }

  /* ----- The visitor ----- */

  function follow(e) {
    const o = field.getBoundingClientRect(), x = e.clientX - o.left, y = e.clientY - o.top;
    if (e.target.closest?.("a, button, .card") || y < 0 || y > H) { pointer = null; return; }
    pointer = [clip(x, 34, W - 34), clip(y, 34, H - 34)];
    held = e.pointerType === "mouse" ? 0 : clock + 4;        // a finger is remembered for a few seconds
  }
  root.addEventListener("pointermove", follow);
  root.addEventListener("pointerdown", follow);
  root.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") pointer = null; });
  field.addEventListener("keydown", e => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!move) return;
    e.preventDefault();
    const from = pointer || stroll.spot || at.top;
    pointer = [clip(from[0] + move[0] * 60, 34, W - 34), clip(from[1] + move[1] * 60, 34, H - 34)];
    held = 0;
  });
  field.addEventListener("blur", () => { pointer = null; });

  picture.onload = () => { if (W) still(); };
  picture.src = field.dataset.views;
  const show = stage(root, { box: field, layout, step, draw });
  loadDrone(field.dataset.model).then(model => {
    art = build(model);
    still();
    if (calm) { pointer = [at.top[0] + 150 * S, at.top[1] + 60 * S]; for (let i = 0; i < 90; i++) step(); }    // no motion: one picture of it in the air
    root.classList.add("ready");
    show.redraw();
  }).catch(error => console.warn("The 3D model did not load, the picture stays.", error));
  root.scene = { step, draw, get pilot() { return pilot; }, get at() { return at; }, get blocks() { return blocks; }, get size() { return [W, H]; }, point(p) { pointer = p; }, page };
}

document.querySelectorAll("[data-opening]").forEach(opening);
