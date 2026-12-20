// Writes static/drills/hody.json: one tiny scene per throw type for the gallery.
// Run: node scripts/make-throws.mjs
import { writeFileSync } from "node:fs";
import { THROWS } from "../static/js/engine.js";

const H = [18.5, 36];
// target and average flight speed (m/s) per throw, right-handed thrower facing +y
const SCENES = {
  backhand: { to: [14, 53], speed: 12, text: "Backhand letí rovně. Pravák ho pouští vlevo od markera – proto pivotuje doleva." },
  forehand: { to: [23, 53], speed: 12, text: "Forehand letí rovně. Pravák ho pouští vpravo od markera – proto pivotuje doprava." },
  "backhand-around": { to: [9, 49], speed: 10.5, text: "Around: vykročit daleko do strany, pustit disk mimo dosah markera; letí ven doleva a stáčí se zpátky doprava k chytači." },
  "forehand-around": { to: [28, 49], speed: 10.5, text: "Forehand around: totéž na forehandové straně – letí ven doprava a stáčí se zpátky doleva." },
  "backhand-io": { to: [23, 54], speed: 11, text: "Inside-out: pustit těsně u markera; disk začne dovnitř přes markera a stáčí se ven doleva." },
  "forehand-io": { to: [13, 54], speed: 11, text: "Forehand inside-out: začne dovnitř přes markera a stáčí se ven doprava." },
  hammer: { to: [11, 51], speed: 8.5, text: "Hammer: nad hlavou, disk letí vysoko, otočí se vzhůru nohama a lehce se stáčí doprava – přes markera i lajnu." },
  scoober: { to: [22.5, 43], speed: 7, text: "Scoober: krátký hod vzhůru nohama přes rameno, na krátkou vzdálenost přes markera." },
};

const variants = Object.entries(SCENES).map(([type, s]) => {
  const dist = Math.hypot(s.to[0] - H[0], s.to[1] - H[1]);
  const flight = Math.round((dist / s.speed) * 100) / 100;
  const t0 = 1;
  const t1 = t0 + flight;
  // the receiver runs the last two metres into the catch
  const dir = [s.to[0] - H[0], s.to[1] - H[1]].map((v) => v / dist);
  const start = [s.to[0] + dir[0] * 2.5, s.to[1] + dir[1] * 2.5].map((v) => Math.round(v * 10) / 10);
  return {
    id: type,
    title: THROWS[type].name,
    tracks: {
      H: [[0, ...H]],
      M: [[0, H[0], H[1] + 1.1]],
      R: [[0, ...start], [t0 - 0.2, ...start], [t1, ...s.to], [t1 + 0.5, s.to[0] - dir[0] * 0.8, s.to[1] - dir[1] * 0.8, "stop"]],
    },
    disc: [
      { t: 0, hold: "H" },
      { t: t0, throw: { from: "H", type, to: s.to, flight, catch: "R" } },
    ],
    phases: [{ start: 0, end: Math.round((t1 + 1.4) * 100) / 100, title: THROWS[type].name, text: s.text, focus: [] }],
  };
});

const file = {
  title: "Hody",
  view: { x0: 5, x1: 32, y0: 32, y1: 57 },
  actors: {
    H: { team: "o", label: "H", name: "Házeč (pravák)" },
    M: { team: "d", label: "M", name: "Marker" },
    R: { team: "o", label: "R", name: "Chytač" },
  },
  variants,
};
writeFileSync(new URL("../static/drills/hody.json", import.meta.url), `${JSON.stringify(file, null, 1)}\n`);
console.log(`wrote ${variants.length} throw scenes`);
