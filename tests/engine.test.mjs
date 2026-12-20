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

// Signed lateral offset of the path's middle from the chord: > 0 means the path
// bulges to the right of the release -> catch line.
function bulge(samples) {
  const a = samples[0];
  const b = samples[samples.length - 1];
  const m = samples[Math.floor(samples.length / 2)];
  const cross = (b.x - a.x) * (m.y - a.y) - (b.y - a.y) * (m.x - a.x);
  return -cross / Math.hypot(b.x - a.x, b.y - a.y);
}

test("right-handed backhand fades left, so the path bulges right", () => {
  const s = throwPath("backhand", { x: 0, y: 0 }, { x: 0, y: 20 });
  assert.ok(bulge(s) > 0);
});

test("right-handed forehand bulges left; a left-hander mirrors it", () => {
  assert.ok(bulge(throwPath("forehand", { x: 0, y: 0 }, { x: 0, y: 20 })) < 0);
  assert.ok(bulge(throwPath("forehand", { x: 0, y: 0 }, { x: 0, y: 20 }, "L")) > 0);
});

// Coach (Dec 2026): an around curves against the fade, an inside-out with it.
test("around curves against the fade, inside-out with it, both more than a flat throw", () => {
  const flat = bulge(throwPath("backhand", { x: 0, y: 0 }, { x: 0, y: 20 }));
  const around = bulge(throwPath("backhand-around", { x: 0, y: 0 }, { x: 0, y: 20 }));
  const io = bulge(throwPath("backhand-io", { x: 0, y: 0 }, { x: 0, y: 20 }));
  assert.ok(around < -2 * flat);
  assert.ok(io > 2 * flat);
});

test("a backhand around flies out away from the marker, not through it", () => {
  const thrower = { x: 18.5, y: 36 };
  const marker = { x: 18.5, y: 37.1 };
  const to = { x: 9, y: 49 };
  const s = throwPath("backhand-around", releasePoint("backhand-around", thrower, to), to);
  assert.ok(Math.min(...s.map((p) => Math.hypot(p.x - marker.x, p.y - marker.y))) > 1.5);
});

test("throw path starts at release and ends at the catch point", () => {
  const s = throwPath("hammer", { x: 3, y: 4 }, { x: 20, y: 30 });
  assert.ok(Math.hypot(s[0].x - 3, s[0].y - 4) < 1e-9);
  const e = s[s.length - 1];
  assert.ok(Math.hypot(e.x - 20, e.y - 30) < 1e-9);
  assert.ok(Math.max(...s.map((p) => p.h)) > 4);
});

test("backhand releases on a right-hander's left", () => {
  const r = releasePoint("backhand", { x: 10, y: 10 }, { x: 10, y: 30 });
  assert.ok(r.x < 10);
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
