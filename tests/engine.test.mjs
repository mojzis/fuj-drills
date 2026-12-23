import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  compileDrill, compileTrack, discAt, releasePoint, throwPath, trackAt, validate, variantDrill,
} from "../static/js/engine.js";

const drillDir = new URL("../static/drills/", import.meta.url);

test("every drill variant passes validation", () => {
  for (const name of readdirSync(drillDir).filter((f) => f.endsWith(".json"))) {
    const file = JSON.parse(readFileSync(new URL(name, drillDir), "utf8"));
    (file.variants ?? [file]).forEach((_, i) => {
      assert.deepEqual(validate(variantDrill(file, i)), [], `${name} variant ${i}`);
    });
  }
});

test("a track passes through its waypoints and rests at a stop", () => {
  const tr = compileTrack([[0, 0, 0], [1, 3, 0, "stop"], [2, 3, 4]]);
  const p = trackAt(tr, 1);
  assert.equal(p.x, 3);
  assert.equal(Math.hypot(p.vx, p.vy), 0);
  assert.ok(trackAt(tr, 0.5).x > 0 && trackAt(tr, 0.5).x < 3);
});

test("a player who stands and then runs off doesn't drift while standing", () => {
  // thrower stands 6.4 s, then runs right: he must not creep left first
  const tr = compileTrack([[0, 16, 40], [6.4, 16, 40], [9.6, 28.8, 40.6]]);
  for (let t = 0; t <= 6.4; t += 0.1) assert.ok(Math.abs(trackAt(tr, t).x - 16) < 1e-9, `t=${t}`);
  assert.ok(trackAt(tr, 8).x > 16);
});

test("the marker stays on the closed (left) side of the thrower until the throw", () => {
  const file = JSON.parse(readFileSync(new URL("lajna-nabeh.json", drillDir), "utf8"));
  const d = variantDrill(file, 0);
  const H = compileTrack(d.tracks.H);
  const M = compileTrack(d.tracks.M);
  for (let t = 0; t <= 6; t += 0.1) assert.ok(trackAt(M, t).x < trackAt(H, t).x, `t=${t}`);
});

test("field defender: starts goal side and open side, except in the mistake variant", () => {
  const file = JSON.parse(readFileSync(new URL("obrance-v-poli.json", drillDir), "utf8"));
  file.variants.forEach((v, i) => {
    const c = compileDrill(variantDrill(file, i));
    const cutter = c.pos("C", 0);
    const defender = c.pos("O", 0);
    assert.ok(defender.x > cutter.x, `${v.id}: on the open (right) side`);
    assert.equal(defender.y > cutter.y, v.id !== "chyba", `${v.id}: farther from the disc`);
  });
});

test("field defender: shadows the break cut about 2 m behind, then gets the slow throw first", () => {
  const file = JSON.parse(readFileSync(new URL("obrance-v-poli.json", drillDir), "utf8"));
  const c = compileDrill(variantDrill(file, file.variants.findIndex((v) => v.id === "stinovani")));
  const f = c.flights[0];
  const gap = (t) => Math.hypot(c.pos("C", t).x - c.pos("O", t).x, c.pos("C", t).y - c.pos("O", t).y);
  assert.ok(gap(f.t0) > 1.5 && gap(f.t0) < 3, `gap ${gap(f.t0)}`);
  assert.equal(discAt(c, f.t1 + 0.1).holder, "O");
});

// Signed lateral offset of the path's middle from the chord: > 0 means the path
// bulges to the right of the release -> catch line.
function bulge(samples) {
  const a = samples[0];
  const b = samples[samples.length - 1];
  const m = samples[Math.floor(samples.length / 2)];
  const cross = (b.x - a.x) * (m.y - a.y) - (b.y - a.y) * (m.x - a.x);
  return -cross / Math.hypot(b.x - a.x, b.y - a.y);
}

// Coach (Dec 2026): a plain backhand or forehand flies straight.
test("plain backhand, forehand and huck fly straight", () => {
  for (const type of ["backhand", "forehand", "huck"]) {
    assert.ok(Math.abs(bulge(throwPath(type, { x: 0, y: 0 }, { x: 0, y: 20 }))) < 1e-9, type);
  }
});

// Coach (Dec 2026): an around bends back against the spin's side, an inside-out with it.
test("backhand around bulges left, inside-out right; forehand and left-hander mirror", () => {
  const b = (type, hand) => bulge(throwPath(type, { x: 0, y: 0 }, { x: 0, y: 20 }, hand));
  assert.ok(b("backhand-around") < -1);
  assert.ok(b("backhand-io") > 1);
  assert.ok(b("forehand-around") > 1);
  assert.ok(b("forehand-io") < -1);
  assert.ok(b("backhand-around", "L") > 1);
});

test("a backhand around flies out away from the marker, not through it", () => {
  const thrower = { x: 18.5, y: 36 };
  const marker = { x: 18.5, y: 37.1 };
  const to = { x: 9, y: 49 };
  const s = throwPath("backhand-around", releasePoint("backhand-around", thrower, to), to);
  assert.ok(Math.min(...s.map((p) => Math.hypot(p.x - marker.x, p.y - marker.y))) > 1.5);
});

// Coach (Dec 2026): a right-hander's hammer bends slightly right, like a backhand around.
test("hammer bends slightly right, less than a backhand around", () => {
  const b = (type) => bulge(throwPath(type, { x: 0, y: 0 }, { x: 0, y: 20 }));
  assert.ok(b("hammer") < 0);
  assert.ok(b("hammer") > b("backhand-around"));
});

test("throw path starts at release and ends at the catch point", () => {
  const s = throwPath("hammer", { x: 3, y: 4 }, { x: 20, y: 30 });
  assert.ok(Math.hypot(s[0].x - 3, s[0].y - 4) < 1e-9);
  const e = s[s.length - 1];
  assert.ok(Math.hypot(e.x - 20, e.y - 30) < 1e-9);
  assert.ok(Math.max(...s.map((p) => p.h)) > 4);
});

test("backhand releases on a right-hander's left, forehand on the right", () => {
  const at = (type, hand) => releasePoint(type, { x: 10, y: 10 }, { x: 10, y: 30 }, hand).x;
  assert.ok(at("backhand") < 10);
  assert.ok(at("forehand") > 10);
  assert.ok(at("backhand", "L") > 10);
});

test("validate catches a superhuman sprint and a missed catch", () => {
  const drill = {
    actors: { A: { team: "o" }, B: { team: "o" } },
    tracks: { A: [[0, 0, 0], [1, 0, 20]], B: [[0, 10, 0]] },
    disc: [{ t: 0, hold: "A" }, { t: 0.5, throw: { from: "A", type: "forehand", to: [0, 15], flight: 1, catch: "B" } }],
    phases: [{ start: 0, end: 2 }],
  };
  const problems = validate(drill);
  assert.ok(problems.some((p) => p.includes("runs")));
  assert.ok(problems.some((p) => p.includes("catch point")));
});

test("the disc is held, flies, then belongs to the catcher", () => {
  const file = JSON.parse(readFileSync(new URL("lajna-nabeh.json", drillDir), "utf8"));
  const c = compileDrill(variantDrill(file, 0));
  assert.equal(discAt(c, 1).holder, "H");
  assert.equal(discAt(c, 6.5).air, true);
  assert.equal(discAt(c, 8).holder, "C1");
});
