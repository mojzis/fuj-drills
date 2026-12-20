// Drill engine: pure functions, no DOM. Used by the browser player and by the
// node tests (tests/engine.test.mjs). All distances are metres, all times seconds.
//
// Field coordinates: x across the field (0..37), y down the field (0..100), attack
// towards growing y. End zones are y 0..18 and 82..100.

export const FIELD = { width: 37, length: 100, endzone: 18 };

// Realistic limits, used by validate(). A junior sprints at 6-8 m/s; a pass flies
// at 8-20 m/s on average over its flight.
export const LIMITS = {
  maxRunSpeed: 8.5,
  minThrowSpeed: 6,
  maxThrowSpeed: 22,
  catchTolerance: 0.9,
};

// ---------------------------------------------------------------- players

// A track is a list of waypoints [t, x, y] or [t, x, y, "stop"]. "stop" pins the
// velocity to zero there: the player plants a foot (a cut, a change of direction).
// Between waypoints the position is a cubic Hermite curve in time, so players
// accelerate and brake instead of sliding at constant speed. Two waypoints at the
// same spot mean the player stands there: the velocity is zero at both ends, so the
// curve can't drift (without this, a player who stands and then runs off would
// first creep the opposite way, e.g. a thrower sliding past his marker).
function waypoint(w) {
  return { t: w[0], x: w[1], y: w[2], stop: w[3] === "stop" };
}

function samePlace(p, q) {
  return Math.hypot(p.x - q.x, p.y - q.y) < 1e-6;
}

function velocities(pts) {
  return pts.map((p, i) => {
    if (p.stop || i === 0 || i === pts.length - 1) return { x: 0, y: 0 };
    const a = pts[i - 1];
    const b = pts[i + 1];
    if (samePlace(p, a) || samePlace(p, b)) return { x: 0, y: 0 };
    const dt = b.t - a.t;
    return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
  });
}

export function compileTrack(raw) {
  const pts = raw.map(waypoint).sort((a, b) => a.t - b.t);
  return { pts, vel: velocities(pts) };
}

// Position and velocity of a compiled track at time t.
export function trackAt(track, t) {
  const { pts, vel } = track;
  if (t <= pts[0].t) return { x: pts[0].x, y: pts[0].y, vx: 0, vy: 0 };
  const last = pts[pts.length - 1];
  if (t >= last.t) return { x: last.x, y: last.y, vx: 0, vy: 0 };
  let i = 0;
  while (pts[i + 1].t < t) i++;
  const a = pts[i];
  const b = pts[i + 1];
  const h = b.t - a.t;
  const s = (t - a.t) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  const d00 = 6 * s2 - 6 * s;
  const d10 = 3 * s2 - 4 * s + 1;
  const d01 = -6 * s2 + 6 * s;
  const d11 = 3 * s2 - 2 * s;
  const va = vel[i];
  const vb = vel[i + 1];
  return {
    x: h00 * a.x + h10 * h * va.x + h01 * b.x + h11 * h * vb.x,
    y: h00 * a.y + h10 * h * va.y + h01 * b.y + h11 * h * vb.y,
    vx: (d00 * a.x + d10 * h * va.x + d01 * b.x + d11 * h * vb.x) / h,
    vy: (d00 * a.y + d10 * h * va.y + d01 * b.y + d11 * h * vb.y) / h,
  };
}

// ---------------------------------------------------------------- throws

// How a throw flies, seen from above. Curves come from physics, not from taste:
//
// - A plain backhand or forehand flies straight: in ultimate the plain name means a
//   flat throw that doesn't bend, not even at the end (coach, Dec 2026). The two
//   differ in where the disc is released: a right-hander throws a backhand on the
//   left of the marker and a forehand on the right; that's what the pivot is for.
//   A left-hander mirrors both.
// - Curving throws are their own types. A right-hander's backhand spins clockwise
//   (seen from above), so a tilted backhand bends LEFT or, tilted the other way,
//   RIGHT and flattens out as it slows down; a forehand mirrors that.
// - In ultimate, an "around" (outside-in, OI) break is released wide of the marker,
//   flies out away from it and curves back against the fade to the receiver. An
//   "inside-out" (IO) break is released close to the marker, starts inside and
//   curves out towards the fade side. (Confirmed by the coach, Dec 2026.)
//
// fade:   the side this hand's spin bends a disc to: +1 right, -1 left (right-hander)
// turn:   total curve over the flight, radians, positive = towards the fade side,
//         0 = straight
// late:   0..1, how much of the curve happens at the end (1 = all of it late)
// width:  metres the release point sits beside the thrower (pivot + arm)
// side:   +1 release on the thrower's right, -1 on the left (right-hander)
// peak:   metres the disc rises above a straight release-to-catch line
// flip:   true when the disc flies upside down (part of) the flight
export const THROWS = {
  backhand: { name: "Backhand", fade: -1, turn: 0, late: 0, width: 0.7, side: -1, peak: 0.6 },
  forehand: { name: "Forehand", fade: +1, turn: 0, late: 0, width: 0.7, side: +1, peak: 0.5 },
  "backhand-around": {
    name: "Backhand around (OI)", fade: -1, turn: -0.9, late: 0.1, width: 1.4, side: -1, peak: 0.8,
  },
  "forehand-around": {
    name: "Forehand around (OI)", fade: +1, turn: -0.9, late: 0.1, width: 1.4, side: +1, peak: 0.7,
  },
  "backhand-io": {
    name: "Backhand inside-out (IO)", fade: -1, turn: 0.95, late: 0.35, width: 1.0, side: -1, peak: 0.3,
  },
  "forehand-io": {
    name: "Forehand inside-out (IO)", fade: +1, turn: 0.95, late: 0.35, width: 1.0, side: +1, peak: 0.25,
  },
  hammer: {
    name: "Hammer (overhead)", fade: +1, turn: 0.45, late: 0.6, width: 0.3, side: +1, peak: 4.5, flip: true,
  },
  scoober: {
    name: "Scoober", fade: +1, turn: 0.7, late: 0.5, width: 0.2, side: -1, peak: 1.2, flip: true,
  },
  huck: { name: "Dlouhá (huck, backhand)", fade: -1, turn: 0, late: 0, width: 0.8, side: -1, peak: 5 },
};

const SIM_STEPS = 120;

// Simulates the flight in a local frame (start at origin, heading +y), then maps it
// onto release -> catch with a rotation and a uniform scale, which keeps the shape
// of the curve. Returns samples {x, y, h, bank, flipped} for u = k / SIM_STEPS.
export function throwPath(type, from, to, hand = "R") {
  const spec = THROWS[type];
  if (!spec) throw new Error(`unknown throw type: ${type}`);
  const mirror = hand === "L" ? -1 : 1;
  // Turn rate as a function of normalised flight time u: a share spread evenly
  // and a share packed at the end (fade).
  const fadeDir = -spec.fade * mirror; // heading angle grows counter-clockwise = left
  const even = 1 - spec.late;
  let theta = 0;
  let x = 0;
  let y = 0;
  const local = [{ x: 0, y: 0, theta: 0 }];
  for (let k = 1; k <= SIM_STEPS; k++) {
    const u = (k - 0.5) / SIM_STEPS;
    const speed = 1 - 0.45 * u; // the disc slows down
    // even part integrates to `even`, late part 3u^2 integrates to `late`
    const rate = spec.turn * (even + spec.late * 3 * u * u);
    // curving against the fade: flattens towards the end, the natural fade pulls back a little
    const fadeBack = spec.turn < 0 ? 0.25 * 3 * u * u : 0;
    theta += fadeDir * (rate + fadeBack) / SIM_STEPS;
    x += -Math.sin(theta) * speed / SIM_STEPS;
    y += Math.cos(theta) * speed / SIM_STEPS;
    local.push({ x, y, theta });
  }
  // similarity transform: local end point -> (to - from)
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const chord = Math.hypot(dx, dy);
  const localLen = Math.hypot(x, y);
  const scale = chord / localLen;
  const rot = Math.atan2(dy, dx) - Math.atan2(y, x);
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const hStart = 1.2;
  const hEnd = 1.1;
  return local.map((p, k) => {
    const u = k / SIM_STEPS;
    // height: release and catch around chest height, arc on top; longer throws
    // rise more. The hump peaks a bit early, like a real disc.
    const hump = Math.sin(Math.PI * Math.pow(u, 0.85));
    const h = hStart + (hEnd - hStart) * u + spec.peak * (0.5 + chord / 40) * hump;
    const bankStart = Math.sign(spec.turn) * Math.min(1, Math.abs(spec.turn));
    return {
      x: from.x + scale * (cos * p.x - sin * p.y),
      y: from.y + scale * (sin * p.x + cos * p.y),
      h,
      bank: fadeDir * bankStart * (1 - u) * 0.6,
      flipped: Boolean(spec.flip) && u > 0.3,
    };
  });
}

export function samplePath(samples, u) {
  const f = Math.max(0, Math.min(1, u)) * (samples.length - 1);
  const i = Math.min(Math.floor(f), samples.length - 2);
  const r = f - i;
  const a = samples[i];
  const b = samples[i + 1];
  return {
    x: a.x + (b.x - a.x) * r,
    y: a.y + (b.y - a.y) * r,
    h: a.h + (b.h - a.h) * r,
    bank: a.bank + (b.bank - a.bank) * r,
    flipped: r < 0.5 ? a.flipped : b.flipped,
  };
}

// Where the thrower's hand lets go, relative to where the thrower stands.
export function releasePoint(type, thrower, target, hand = "R") {
  const spec = THROWS[type];
  const dx = target.x - thrower.x;
  const dy = target.y - thrower.y;
  const len = Math.hypot(dx, dy) || 1;
  const fx = dx / len;
  const fy = dy / len;
  // right-hand normal of the facing direction
  const rx = fy;
  const ry = -fx;
  const side = spec.side * (hand === "L" ? -1 : 1);
  return {
    x: thrower.x + rx * side * spec.width + fx * 0.3,
    y: thrower.y + ry * side * spec.width + fy * 0.3,
  };
}

// ---------------------------------------------------------------- drill

// Compiles a drill (the JSON format, see content/metodika.md) for fast lookups.
export function compileDrill(drill) {
  const tracks = {};
  for (const [id, raw] of Object.entries(drill.tracks)) tracks[id] = compileTrack(raw);
  const pos = (id, t) => {
    if (!tracks[id]) throw new Error(`no track for actor ${id}`);
    return trackAt(tracks[id], t);
  };
  const events = [...drill.disc].sort((a, b) => a.t - b.t);
  const flights = events
    .filter((e) => e.throw)
    .map((e) => {
      const th = e.throw;
      const hand = drill.actors[th.from]?.hand ?? "R";
      const thrower = pos(th.from, e.t);
      const target = { x: th.to[0], y: th.to[1] };
      const from = releasePoint(th.type, thrower, target, hand);
      return {
        t0: e.t,
        t1: e.t + th.flight,
        from,
        to: target,
        type: th.type,
        hand,
        thrower: th.from,
        catcher: th.catch ?? null,
        samples: throwPath(th.type, from, target, hand),
      };
    });
  const duration = Math.max(...drill.phases.map((p) => p.end));
  return { drill, tracks, pos, events, flights, duration };
}

// The disc at time t: either in someone's hand or in the air.
export function discAt(c, t) {
  let holder = null;
  for (const e of c.events) {
    if (e.t > t) break;
    if (e.hold) holder = e.hold;
  }
  for (const f of c.flights) {
    if (t < f.t0) break;
    if (t < f.t1) {
      const u = (t - f.t0) / (f.t1 - f.t0);
      return { air: true, flight: f, u, ...samplePath(f.samples, u) };
    }
    holder = f.catcher;
  }
  if (!holder) return null;
  const p = c.pos(holder, t);
  const held = { air: false, holder, x: p.x, y: p.y, h: 1.1, bank: 0, flipped: false };
  // Wind-up: the hand (and the disc) travels to the release point just before a throw.
  const next = c.flights.find((f) => f.t0 > t && f.thrower === holder);
  if (next && next.t0 - t < WINDUP) {
    const k = ease(1 - (next.t0 - t) / WINDUP);
    return { ...held, x: p.x + (next.from.x - p.x) * k, y: p.y + (next.from.y - p.y) * k, windup: k };
  }
  // Pump fake: the hand goes to the release point of a throw that never comes.
  for (const e of c.events) {
    if (!e.fake || t < e.t || t > e.t + FAKE) continue;
    const thrower = c.pos(holder, e.t);
    const to = { x: e.fake.to[0], y: e.fake.to[1] };
    const r = releasePoint(e.fake.type, thrower, to, c.drill.actors[holder]?.hand ?? "R");
    const k = Math.sin((Math.PI * (t - e.t)) / FAKE);
    return { ...held, x: p.x + (r.x - p.x) * k, y: p.y + (r.y - p.y) * k, windup: k, fake: true };
  }
  return held;
}

const WINDUP = 0.35;
const FAKE = 0.6;

function ease(k) {
  return k * k * (3 - 2 * k);
}

export function phaseAt(c, t) {
  const phases = c.drill.phases;
  let idx = phases.findIndex((p) => t >= p.start && t < p.end);
  if (idx === -1) idx = t >= c.duration ? phases.length - 1 : 0;
  return idx;
}

// Checks a drill for things that would make the animation lie: superhuman running,
// passes that cannot fly that fast or slow, catches where nobody is.
export function validate(drill) {
  const problems = [];
  let c;
  try {
    c = compileDrill(drill);
  } catch (err) {
    return [String(err.message ?? err)];
  }
  for (const id of Object.keys(drill.tracks)) {
    if (!drill.actors[id]) problems.push(`track ${id} has no actor`);
  }
  for (const id of Object.keys(drill.actors)) {
    if (!drill.tracks[id]) problems.push(`actor ${id} has no track`);
  }
  for (const [id, tr] of Object.entries(c.tracks)) {
    const { pts } = tr;
    for (let t = pts[0].t; t <= pts[pts.length - 1].t; t += 0.05) {
      const p = trackAt(tr, t);
      const v = Math.hypot(p.vx, p.vy);
      if (v > LIMITS.maxRunSpeed) {
        problems.push(`${id} runs ${v.toFixed(1)} m/s at t=${t.toFixed(2)} (max ${LIMITS.maxRunSpeed})`);
        break;
      }
    }
  }
  for (const f of c.flights) {
    const dist = Math.hypot(f.to.x - f.from.x, f.to.y - f.from.y);
    const speed = dist / (f.t1 - f.t0);
    if (speed < LIMITS.minThrowSpeed || speed > LIMITS.maxThrowSpeed) {
      problems.push(`throw at t=${f.t0} flies ${speed.toFixed(1)} m/s on average`);
    }
    if (f.catcher) {
      const p = c.pos(f.catcher, f.t1);
      const miss = Math.hypot(p.x - f.to.x, p.y - f.to.y);
      if (miss > LIMITS.catchTolerance) {
        problems.push(`${f.catcher} is ${miss.toFixed(1)} m from the catch point at t=${f.t1.toFixed(2)}`);
      }
    }
  }
  const phases = drill.phases;
  for (let i = 0; i < phases.length; i++) {
    if (phases[i].end <= phases[i].start) problems.push(`phase ${i + 1} ends before it starts`);
    if (i > 0 && Math.abs(phases[i].start - phases[i - 1].end) > 1e-6) {
      problems.push(`gap or overlap between phase ${i} and ${i + 1}`);
    }
  }
  return problems;
}

// A drill file holds shared actors and view plus one or more variants, each with
// its own tracks, disc events and phases. This merges one variant into a drill.
export function variantDrill(file, index = 0) {
  const { variants, ...shared } = file;
  if (!variants) return file;
  return { ...shared, ...variants[index] };
}
