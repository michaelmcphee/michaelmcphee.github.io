/* The drone's flight controller, and the physics to fly it in a browser.
   Ported from control/params.py, control/mixer.py, control/pid.py, control/path.py and sim/wind.py
   in the flight controller project. SI units and radians. x forward, y left, z up. */

export const G = 9.81;
export const RATE = 500;          // controller steps per second
export const DT = 1 / RATE;

/* The drone as designed. Most values are estimates until the real one is measured. */
export const DRONE = {
  mass: 0.071,
  J: [61e-6, 60e-6, 111e-6],      // inertia: roll, pitch, yaw
  arm: 0.0566,                    // centre to rotor, along the diagonal
  thrustMax: 0.29,                // N per motor
  torquePerThrust: 0.0112,        // m
  tau: 0.072,                     // s, motor lag
  drag: [0.0140, 0.0140, 0.0157], // N per m/s of air speed
};
const D = DRONE.arm / Math.SQRT2;
export const ROTORS = [[D, -D], [-D, -D], [-D, D], [D, D]];   // front right, back right, back left, front left
const YAW_SIGN = [-1, 1, -1, 1];
export const HOVER = DRONE.mass * G / 4;                      // N per motor

const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const NONE = [0, 0, 0];

/* ---------- Mixer: total thrust and torques to four motors ----------
   When a motor reaches its limit, yaw gives way first, then thrust. Roll and pitch come last. */

const INV = ROTORS.map(([x, y], i) => [y / (4 * D * D), -x / (4 * D * D), YAW_SIGN[i] / (4 * DRONE.torquePerThrust)]);

export function wrenchOf(m) {
  let T = 0, x = 0, y = 0, z = 0;
  for (let i = 0; i < 4; i++) {
    T += m[i];
    x += ROTORS[i][1] * m[i];
    y -= ROTORS[i][0] * m[i];
    z += DRONE.torquePerThrust * YAW_SIGN[i] * m[i];
  }
  return [T, x, y, z];
}

export function mix(thrust, torque) {
  const max = DRONE.thrustMax;
  let tilt = INV.map(k => k[0] * torque[0] + k[1] * torque[1]);
  const yaw = INV.map(k => k[2] * torque[2]);
  const spread = Math.max(...tilt) - Math.min(...tilt);
  if (spread > max) tilt = tilt.map(v => v * (max / spread));

  let fraction = 1;               // largest share of yaw that keeps every motor in range
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const dy = yaw[i] - yaw[j];
    if (dy > 0) fraction = Math.min(fraction, (max - (tilt[i] - tilt[j])) / dy);
  }
  const offset = tilt.map((v, i) => v + Math.max(fraction, 0) * yaw[i]);
  const base = clip(thrust / 4, -Math.min(...offset), max - Math.max(...offset));
  return offset.map(v => clip(base + v, 0, max));
}

/* ---------- Gains by pole placement ---------- */

/* Match tau s^3 + (1 + kd) s^2 + kp s + kp ka to tau (s + p)(s^2 + 2 zeta wn s + wn^2). */
function attitudeGains(tau, p, wn, zeta) {
  const kd = tau * (p + 2 * zeta * wn) - 1;
  const kp = tau * (wn * wn + 2 * zeta * wn * p);
  return [tau * p * wn * wn / kp, kp, kd];
}
/* Match s^2 + kv s + kv kx to s^2 + 2 zeta wn s + wn^2. */
function positionGains(wn, zeta) {
  const kv = 2 * zeta * wn;
  return [wn * wn / kv, kv];
}
const TILT = attitudeGains(DRONE.tau, 26, 26, 0.8), YAW = attitudeGains(DRONE.tau, 8, 8, 0.8);
const XY = positionGains(2.2, 1), Z = positionGains(3, 1);
const KA = [TILT[0], TILT[0], YAW[0]], KP = [TILT[1], TILT[1], YAW[1]], KD = [TILT[2], TILT[2], YAW[2]];
const KX = [XY[0], XY[0], Z[0]], KV = [XY[1], XY[1], Z[1]];
const LEARN = [1, 1, 2];          // how fast the integral learns a steady push, rad/s
const RATE_INTEGRAL = 1, D_CUTOFF = 250, TILT_MAX = 20 * Math.PI / 180, SPEED_MAX = 1;

/* Roll, pitch and yaw from the quaternion [w, x, y, z]. */
export function euler([w, x, y, z]) {
  return [
    Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)),
    Math.asin(clip(2 * (w * y - z * x), -1, 1)),
    Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)),
  ];
}

/* ---------- Cascaded PID ----------
   position 50 Hz:  P on position, PI on velocity. Output: tilt and total thrust.
   attitude 250 Hz: P on angle. Output: body rates.
   rate     500 Hz: PID on body rate. Output: torques. */

export class CascadedPID {
  constructor() {
    this.tick = 0;
    this.velIntegral = [0, 0, 0];
    this.rateIntegral = [0, 0, 0];
    this.lastOmega = null;
    this.omegaDot = [0, 0, 0];
    this.accelRef = [0, 0, 0];
    this.angleRef = [0, 0, 0];
    this.rateRef = [0, 0, 0];
    this.lacking = [0, 0, 0, 0];  // sign of the thrust and torques the motors could not deliver
  }

  /* s: {pos, vel, quat, omega}. ref: {pos, vel, accel, yaw}. Returns four motor thrusts in N. */
  update(s, ref) {
    const angles = euler(s.quat);
    if (this.tick % 10 === 0) this.position(s, ref, 10 * DT);
    if (this.tick % 2 === 0) {
      const e = this.angleRef.map((a, i) => a - angles[i]);
      e[2] = ((e[2] + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      this.rateRef = e.map((v, i) => KA[i] * v);
    }
    this.tick++;
    return this.rate(s, angles);
  }

  position(s, ref, dt) {
    const accel = [0, 0, 0], error = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const speed = clip(ref.vel[i] + KX[i] * (ref.pos[i] - s.pos[i]), -SPEED_MAX, SPEED_MAX);
      error[i] = speed - s.vel[i];
      accel[i] = ref.accel[i] + KV[i] * error[i] - LEARN[i] * (s.vel[i] - ref.vel[i]) + this.velIntegral[i];
    }
    const most = G * Math.tan(TILT_MAX), size = Math.hypot(accel[0], accel[1]), limited = size > most;
    if (limited) { accel[0] *= most / size; accel[1] *= most / size; }

    // Hold an integrator while anything after it is at its limit.
    const hold = [limited, limited, this.lacking[0] * error[2] > 0];
    for (let i = 0; i < 3; i++) if (!hold[i]) this.velIntegral[i] += LEARN[i] * KV[i] * error[i] * dt;

    this.accelRef = accel;
    const yaw = ref.yaw || 0, c = Math.cos(yaw), n = Math.sin(yaw);
    const forward = c * accel[0] + n * accel[1], left = -n * accel[0] + c * accel[1];
    const pitch = Math.atan2(forward, G), roll = Math.atan2(-left * Math.cos(pitch), G);
    this.angleRef = [clip(roll, -TILT_MAX, TILT_MAX), clip(pitch, -TILT_MAX, TILT_MAX), yaw];
  }

  rate(s, angles) {
    if (this.lastOmega) {
      const a = 1 - Math.exp(-D_CUTOFF * DT);
      for (let i = 0; i < 3; i++) this.omegaDot[i] += a * ((s.omega[i] - this.lastOmega[i]) / DT - this.omegaDot[i]);
    }
    this.lastOmega = s.omega.slice();
    const error = this.rateRef.map((r, i) => r - s.omega[i]);
    const torque = error.map((e, i) => DRONE.J[i] * (KP[i] * e + this.rateIntegral[i] - KD[i] * this.omegaDot[i]));
    const vertical = Math.max(Math.cos(angles[0]) * Math.cos(angles[1]), 0.5);
    const thrust = DRONE.mass * Math.max(G + this.accelRef[2], 0) / vertical;

    const motors = mix(thrust, torque), got = wrenchOf(motors), want = [thrust, ...torque];
    this.lacking = want.map((w, i) => Math.abs(w - got[i]) > 1e-9 ? Math.sign(w - got[i]) : 0);
    for (let i = 0; i < 3; i++) if (!(this.lacking[i + 1] * error[i] > 0)) this.rateIntegral[i] += RATE_INTEGRAL * KP[i] * error[i] * DT;
    return motors;
  }
}

/* ---------- Physics: a rigid body with four lagging motors, gravity and drag ---------- */

/* Rows of the matrix that turns body axes into world axes. */
export function rotation([w, x, y, z]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}

export class Drone {
  constructor(pos = [0, 0, 0]) {
    this.pos = pos.slice();
    this.vel = [0, 0, 0];
    this.quat = [1, 0, 0, 0];
    this.omega = [0, 0, 0];
    this.motors = [HOVER, HOVER, HOVER, HOVER];
    this.pid = new CascadedPID();
    this.waiting = [];            // motor commands on their way: one entry for each step of delay
  }

  /* What the controller is told. */
  measured() { return this; }

  /* One controller step of 2 ms. wind: air velocity. gain: thrust error of each motor. push: force in N. */
  step(ref, wind = NONE, gain = null, push = NONE) {
    this.waiting.push(this.pid.update(this.measured(), ref));
    const command = this.waiting.shift(), keep = Math.exp(-DT / DRONE.tau), { mass, J, drag } = DRONE;
    for (let i = 0; i < 4; i++) this.motors[i] = command[i] + (this.motors[i] - command[i]) * keep;
    const [T, ...M] = wrenchOf(gain ? this.motors.map((m, i) => m * gain[i]) : this.motors);
    const R = rotation(this.quat), o = this.omega;
    const Jo = [J[0] * o[0], J[1] * o[1], J[2] * o[2]];
    const spin = [o[1] * Jo[2] - o[2] * Jo[1], o[2] * Jo[0] - o[0] * Jo[2], o[0] * Jo[1] - o[1] * Jo[0]];
    for (let i = 0; i < 3; i++) o[i] += DT * (M[i] - spin[i]) / J[i];

    const air = [0, 1, 2].map(i => wind[i] - this.vel[i]);
    const inBody = [0, 1, 2].map(j => drag[j] * (R[0][j] * air[0] + R[1][j] * air[1] + R[2][j] * air[2]));
    for (let i = 0; i < 3; i++) {
      const pull = R[i][0] * inBody[0] + R[i][1] * inBody[1] + R[i][2] * inBody[2];
      this.vel[i] += DT * ((R[i][2] * T + pull + push[i]) / mass - (i === 2 ? G : 0));
    }
    for (let i = 0; i < 3; i++) this.pos[i] += DT * this.vel[i];

    const [w, x, y, z] = this.quat, h = 0.5 * DT;
    const q = [
      w + h * (-x * o[0] - y * o[1] - z * o[2]),
      x + h * (w * o[0] + y * o[2] - z * o[1]),
      y + h * (w * o[1] - x * o[2] + z * o[0]),
      z + h * (w * o[2] + x * o[1] - y * o[0]),
    ];
    const n = Math.hypot(...q);
    this.quat = q.map(v => v / n);
  }

  /* Angle between the drone's own up and true up, in degrees. */
  get tilt() {
    return Math.acos(Math.min(1, rotation(this.quat)[2][2])) * 180 / Math.PI;
  }
}

/* The same drone with sensor noise, 4 ms of delay and uneven motors, as in the project's benchmarks. */
const MOTORS = [0.95, 1.05, 1, 1];
export class RealisticDrone extends Drone {
  constructor(pos, random = Math.random) {
    super(pos);
    this.random = random;
    this.waiting = [this.motors.slice(), this.motors.slice()];
  }
  measured() {
    const off = (v, spread) => v.map(x => x + spread * normal(this.random)), [a, b, c] = off(NONE, 0.0025), [w, x, y, z] = this.quat;
    return {
      pos: off(this.pos, 0.005), vel: off(this.vel, 0.02), omega: off(this.omega, 0.05),
      quat: [w - x * a - y * b - z * c, x + w * a + y * c - z * b, y + w * b - x * c + z * a, z + w * c + x * b - y * a],
    };
  }
  step(ref, wind, push) { super.step(ref, wind, MOTORS, push); }
}

const normal = random => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

/* ---------- Wind: a steady part plus gusts (white noise through a first-order lag) ---------- */

export class Wind {
  constructor(mean = [1, 0.5, 0], gust = [0.5, 0.5, 0.25], random = Math.random, gustTime = 1) {
    Object.assign(this, { mean, gust, random, keep: Math.exp(-DT / gustTime) });
    this.x = mean.map(() => normal(random));
  }
  step() {
    const fresh = Math.sqrt(1 - this.keep * this.keep);
    return this.x.map((v, i) => this.mean[i] + this.gust[i] * (this.x[i] = this.keep * v + fresh * normal(this.random)));
  }
}

/* ---------- Figure eight that starts from rest ---------- */

export const EIGHT = { lap: 8, size: [1, 0.5, 0.2], centre: [0, 0, 1], hold: 4, ramp: 2, cycles: [1, 2, 1] };

export function figureEight(t) {
  const { lap, size, centre, hold, ramp, cycles } = EIGHT, w = 2 * Math.PI / lap, u = clip((t - hold) / ramp, 0, 1);
  const phase = w * ramp * (u ** 3 - u ** 4 / 2) + w * Math.max(t - hold - ramp, 0);
  const rate = w * (3 * u * u - 2 * u ** 3), change = w * 6 * u * (1 - u) / ramp;
  const pos = [], vel = [], accel = [];
  for (let i = 0; i < 3; i++) {
    const angle = cycles[i] * phase, slope = size[i] * cycles[i] * Math.cos(angle), curve = -size[i] * cycles[i] ** 2 * Math.sin(angle);
    pos.push(centre[i] + size[i] * Math.sin(angle));
    vel.push(slope * rate);
    accel.push(curve * rate * rate + slope * change);
  }
  return { pos, vel, accel, yaw: 0 };
}
