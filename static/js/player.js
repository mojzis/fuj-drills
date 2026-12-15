// Drill player: draws a drill (see engine.js) as an SVG field with dots for
// players and plays it with play/pause, speed, phase steps and a scrubber.
//
// <div class="drill" data-src="drills/x.json"></div>            full player
// <div class="drill" data-src="..." data-compact></div>          small looping one
import { FIELD, THROWS, compileDrill, discAt, phaseAt, validate, variantDrill } from "./engine.js";

const SVG = "http://www.w3.org/2000/svg";
const SPEEDS = [0.25, 0.5, 1, 2];
const HEIGHT_LIFT = 0.55; // screen metres a disc rises per metre of height

function el(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.appendChild(node);
  return node;
}

function html(tag, attrs = {}, parent = null, text = "") {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text) node.textContent = text;
  if (parent) parent.appendChild(node);
  return node;
}

class DrillPlayer {
  constructor(root, file) {
    this.root = root;
    this.file = file;
    this.compact = root.hasAttribute("data-compact");
    this.speed = this.compact ? 1 : 0.5;
    this.pauseAtPhaseEnd = !this.compact;
    this.showPaths = true;
    this.playing = false;
    this.t = 0;
    this.buildShell();
    this.load(0);
    new ResizeObserver(() => {
      this.fitView();
      this.render();
    }).observe(this.svg);
    (window.drills ??= []).push(this);
    if (this.compact) this.autoplayWhenVisible();
  }

  // ------------------------------------------------------------ setup

  buildShell() {
    const r = this.root;
    r.classList.add("drill-ready");
    if (this.compact) r.classList.add("drill-compact");
    if (!this.compact && this.file.variants?.length > 1) {
      this.tabs = html("div", { class: "drill-tabs", role: "tablist" }, r);
      this.file.variants.forEach((v, i) => {
        const b = html("button", { type: "button", role: "tab" }, this.tabs, v.title);
        b.addEventListener("click", () => this.load(i));
      });
    }
    const main = html("div", { class: "drill-main" }, r);
    const stageWrap = html("div", { class: "drill-stage" }, main);
    this.svg = el("svg", { class: "drill-svg", role: "img" }, stageWrap);
    this.controls = html("div", { class: "drill-controls" }, main);
    this.buildControls();
    if (!this.compact) this.buildFullscreen(stageWrap);
    if (!this.compact) {
      const side = html("div", { class: "drill-side" }, r);
      this.phaseBox = html("div", { class: "drill-phase", "aria-live": "polite" }, side);
      this.phaseList = html("ol", { class: "drill-phases" }, side);
      this.buildLegend(side);
    }
  }

  buildControls() {
    const c = this.controls;
    const btn = (label, title, fn, cls = "") => {
      const b = html("button", { type: "button", title, class: cls }, c, label);
      b.addEventListener("click", fn);
      return b;
    };
    if (!this.compact) btn("⏮", "Předchozí fáze (←)", () => this.stepPhase(-1));
    this.playBtn = btn("▶", "Přehrát / pauza (mezerník)", () => this.toggle(), "drill-play");
    if (!this.compact) btn("⏭", "Další fáze (→)", () => this.stepPhase(1));
    this.bar = html("div", { class: "drill-bar", title: "Posunout čas" }, c);
    this.barSegs = html("div", { class: "drill-bar-segs" }, this.bar);
    this.head = html("div", { class: "drill-bar-head" }, this.bar);
    const seek = (e) => {
      const rect = this.bar.getBoundingClientRect();
      const k = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      this.pause();
      this.seek(k * this.c.duration);
    };
    this.bar.addEventListener("pointerdown", (e) => {
      this.bar.setPointerCapture(e.pointerId);
      seek(e);
      const move = (ev) => seek(ev);
      this.bar.addEventListener("pointermove", move);
      this.bar.addEventListener("pointerup", () => this.bar.removeEventListener("pointermove", move), { once: true });
    });
    this.speedBox = html("div", { class: "drill-speeds" }, c);
    for (const s of SPEEDS) {
      const b = html("button", { type: "button", "data-speed": s, title: s === 1 ? "Skutečná rychlost" : "" }, this.speedBox, `${s}×`);
      b.addEventListener("click", () => this.setSpeed(s));
    }
    if (!this.compact) {
      const opts = html("div", { class: "drill-opts" }, c);
      const check = (label, on, fn) => {
        const l = html("label", {}, opts);
        const i = html("input", { type: "checkbox" }, l);
        i.checked = on;
        i.addEventListener("change", () => fn(i.checked));
        l.append(` ${label}`);
      };
      check("zastavit po každé fázi", this.pauseAtPhaseEnd, (v) => (this.pauseAtPhaseEnd = v));
      check("ukázat dráhy", this.showPaths, (v) => {
        this.showPaths = v;
        this.render();
      });
      this.clock = html("span", { class: "drill-clock" }, c);
      btn("⛶", "Celá obrazovka (f)", () => (this.full ? this.exitFull() : this.enterFull()), "drill-full-btn");
      document.addEventListener("keydown", (e) => {
        if (e.target.closest("input, textarea, select")) return;
        if (e.key === " ") {
          e.preventDefault();
          this.toggle();
        } else if (e.key === "ArrowRight") this.stepPhase(1);
        else if (e.key === "ArrowLeft") this.stepPhase(-1);
        else if (e.key === "f") this.full ? this.exitFull() : this.enterFull();
        else if (e.key === "Escape" && this.full) this.exitFull();
      });
    }
    this.setSpeed(this.speed);
  }

  // Full screen: the field fills the screen; on top a chip with the current phase
  // (tap it for the description) and a close button; the controls sit over the
  // bottom of the field and fade out while playing until the field is tapped.
  // iPhone Safari has no element fullscreen, so it is a fixed overlay, and the
  // real Fullscreen API is used on top where the browser has it.
  buildFullscreen(stage) {
    const top = html("div", { class: "drill-topbar" }, stage);
    this.chip = html("button", { type: "button", class: "drill-chip", title: "Popis fáze" }, top);
    this.chip.addEventListener("click", () => this.root.classList.toggle("show-text"));
    const close = html("button", { type: "button", class: "drill-close", title: "Zavřít (Esc)" }, top, "✕");
    close.addEventListener("click", () => this.exitFull());
    this.sheet = html("div", { class: "drill-sheet" }, stage);
    this.sheet.addEventListener("click", () => this.root.classList.remove("show-text"));
    this.svg.addEventListener("click", () => {
      if (!this.full) return;
      this.root.classList.toggle("idle");
      this.wake(!this.root.classList.contains("idle"));
    });
    this.controls.addEventListener("pointerdown", () => this.wake());
    document.addEventListener("fullscreenchange", () => {
      if (!document.fullscreenElement && this.full && this.nativeFull) this.exitFull();
    });
  }

  enterFull() {
    this.full = true;
    this.root.classList.add("drill-full");
    document.documentElement.classList.add("drill-noscroll");
    this.nativeFull = false;
    this.root.requestFullscreen?.().then(
      () => (this.nativeFull = true),
      () => {},
    );
    this.wake();
  }

  exitFull() {
    this.full = false;
    this.root.classList.remove("drill-full", "idle", "show-text");
    document.documentElement.classList.remove("drill-noscroll");
    if (document.fullscreenElement) document.exitFullscreen?.();
  }

  // Shows the controls, and hides them again after a while if still playing.
  wake(show = true) {
    clearTimeout(this.idleTimer);
    if (show) this.root.classList.remove("idle");
    if (!this.full) return;
    this.idleTimer = setTimeout(() => {
      if (this.playing && this.full) this.root.classList.add("idle");
    }, 2500);
  }

  buildLegend(r) {
    const lg = html("div", { class: "drill-legend" }, r);
    lg.innerHTML =
      '<span><i class="dot o"></i> útok</span><span><i class="dot d"></i> obrana</span>' +
      '<span><i class="disc"></i> disk (stín = výška)</span><span><i class="path"></i> kam hráč poběží</span>' +
      '<span><i class="zone open"></i> otevřená strana</span><span><i class="zone closed"></i> zavřená</span>';
  }

  load(index) {
    this.variant = index;
    this.drill = variantDrill(this.file, index);
    this.c = compileDrill(this.drill);
    const problems = validate(this.drill);
    for (const p of problems) console.warn(`[drill] ${this.drill.title}: ${p}`);
    if (this.tabs) {
      [...this.tabs.children].forEach((b, i) => b.setAttribute("aria-selected", String(i === index)));
    }
    this.buildScene();
    this.buildPhases();
    this.pause();
    this.seek(0);
  }

  buildScene() {
    const svg = this.svg;
    svg.replaceChildren();
    const v = this.drill.view ?? { x0: 0, x1: FIELD.width, y0: 0, y1: FIELD.length };
    this.view = v;
    const w = v.x1 - v.x0;
    const h = v.y1 - v.y0;
    const pad = 1.2;
    this.fullBox = [-pad, -pad, w + 2 * pad, h + 2 * pad];
    this.fitView();
    svg.setAttribute("aria-label", this.drill.title);
    const defs = el("defs", {}, svg);
    defs.innerHTML = `
      <radialGradient id="g-o" cx="35%" cy="30%"><stop offset="0" stop-color="#ffb38a"/><stop offset="1" stop-color="#f76707"/></radialGradient>
      <radialGradient id="g-d" cx="35%" cy="30%"><stop offset="0" stop-color="#91a7ff"/><stop offset="1" stop-color="#364fc7"/></radialGradient>
      <radialGradient id="g-disc" cx="40%" cy="35%"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ffe066"/></radialGradient>
      <marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" fill="currentColor"/></marker>`;
    // grass with mowing stripes
    el("rect", { x: -pad, y: -pad, width: w + 2 * pad, height: h + 2 * pad, class: "grass-out" }, svg);
    const field = el("g", { class: "field" }, svg);
    const fx0 = Math.max(0, -v.x0);
    const fx1 = Math.min(w, FIELD.width - v.x0);
    el("rect", { x: fx0, y: 0, width: fx1 - fx0, height: h, class: "grass" }, field);
    for (let y = Math.ceil(v.y0 / 5) * 5; y < v.y1; y += 10) {
      el("rect", { x: fx0, y: this.Y(y + 5), width: fx1 - fx0, height: 5, class: "stripe" }, field);
    }
    // sidelines, end zone lines, brick marks
    el("line", { x1: this.X(0), y1: 0, x2: this.X(0), y2: h, class: "line" }, field);
    el("line", { x1: this.X(FIELD.width), y1: 0, x2: this.X(FIELD.width), y2: h, class: "line" }, field);
    for (const y of [FIELD.endzone, FIELD.length - FIELD.endzone]) {
      if (y > v.y0 && y < v.y1) el("line", { x1: fx0, y1: this.Y(y), x2: fx1, y2: this.Y(y), class: "line" }, field);
    }
    // open / closed side shading, moved every frame
    this.zones = el("g", { class: "zones" }, svg);
    this.zoneOpen = el("rect", { class: "zone-open", y: 0, height: h }, this.zones);
    this.zoneClosed = el("rect", { class: "zone-closed", y: 0, height: h }, this.zones);
    this.zoneOpenTxt = el("text", { class: "zone-label", y: 1.6 }, this.zones);
    this.zoneClosedTxt = el("text", { class: "zone-label", y: 1.6 }, this.zones);
    this.zoneOpenTxt.textContent = "OTEVŘENÁ";
    this.zoneClosedTxt.textContent = "ZAVŘENÁ";
    // direction of attack
    const dir = el("g", { class: "attack-dir", transform: `translate(${w + 0.55} ${h / 2})` }, svg);
    el("line", { x1: 0, y1: 2.5, x2: 0, y2: -2.5, "marker-end": "url(#arrow)" }, dir);
    // layers
    this.pathLayer = el("g", { class: "paths" }, svg);
    this.shadowLayer = el("g", { class: "shadows" }, svg);
    this.actorLayer = el("g", { class: "actors" }, svg);
    this.discLayer = el("g", { class: "disc-layer" }, svg);
    this.noteLayer = el("g", { class: "notes" }, svg);

    this.actors = {};
    for (const [id, a] of Object.entries(this.drill.actors)) {
      const shadow = el("ellipse", { rx: 0.62, ry: 0.32, class: "shadow" }, this.shadowLayer);
      const g = el("g", { class: `actor team-${a.team}` }, this.actorLayer);
      el("title", {}, g).textContent = a.name ?? id;
      const ring = el("circle", { r: 1.05, class: "focus-ring" }, g);
      const arms = el("path", { class: "arms" }, g);
      const body = el("g", {}, g);
      el("circle", { r: 0.62, class: "body", fill: `url(#g-${a.team})` }, body);
      const nose = el("path", { d: "M0.5 -0.32 L0.98 0 L0.5 0.32 Z", class: "nose" }, body);
      const label = el("text", { class: "label", y: 0.25 }, g);
      label.textContent = a.label ?? id;
      this.actors[id] = { g, body, nose, ring, arms, shadow, heading: 0, team: a.team };
    }
    this.discShadow = el("ellipse", { rx: 0.34, ry: 0.18, class: "disc-shadow" }, this.discLayer);
    this.discTrail = el("path", { class: "disc-trail" }, this.discLayer);
    this.disc = el("g", { class: "disc" }, this.discLayer);
    el("circle", { r: 0.36, fill: "url(#g-disc)", class: "disc-body" }, this.disc);
    el("circle", { r: 0.24, class: "disc-ring" }, this.disc);
    this.discSpin = el("line", { x1: -0.22, y1: 0, x2: 0.22, y2: 0, class: "disc-spin" }, this.disc);
  }

  buildPhases() {
    const phases = this.drill.phases;
    this.barSegs.replaceChildren();
    for (const [i, p] of phases.entries()) {
      const s = html("div", { class: "seg", title: p.title }, this.barSegs);
      s.style.flex = String(p.end - p.start);
      s.dataset.i = i;
    }
    if (!this.phaseList) return;
    this.phaseList.replaceChildren();
    for (const [i, p] of phases.entries()) {
      const li = html("li", {}, this.phaseList);
      const b = html("button", { type: "button" }, li, p.title);
      b.addEventListener("click", () => {
        this.pause();
        this.seek(p.start);
      });
      li.dataset.i = i;
    }
  }

  // ------------------------------------------------------------ playback

  setSpeed(s) {
    this.speed = s;
    for (const b of this.speedBox.children) b.setAttribute("aria-pressed", String(Number(b.dataset.speed) === s));
  }

  toggle() {
    this.playing ? this.pause() : this.play();
  }

  play() {
    if (this.t >= this.c.duration - 1e-3) this.seek(0);
    this.playing = true;
    this.stopAt = this.pauseAtPhaseEnd ? this.drill.phases[phaseAt(this.c, this.t + 1e-3)].end : Infinity;
    this.playBtn.textContent = "⏸";
    if (this.full) this.wake();
    this.last = performance.now();
    const tick = (now) => {
      if (!this.playing) return;
      const dt = Math.min(0.1, (now - this.last) / 1000) * this.speed;
      this.last = now;
      let t = this.t + dt;
      if (t >= this.stopAt) {
        t = this.stopAt;
        this.seek(t);
        this.pause();
        return;
      }
      if (t >= this.c.duration) {
        if (this.compact) t = 0;
        else {
          this.seek(this.c.duration);
          this.pause();
          return;
        }
      }
      this.seek(t);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  pause() {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    if (this.playBtn) this.playBtn.textContent = "▶";
    if (this.full) this.wake();
  }

  stepPhase(d) {
    const phases = this.drill.phases;
    let i = phaseAt(this.c, this.t + 1e-3);
    // "previous" from the middle of a phase goes to its start first
    if (d < 0 && this.t - phases[i].start > 0.3) d = 0;
    i = Math.min(phases.length - 1, Math.max(0, i + d));
    this.pause();
    this.seek(phases[i].start);
    if (d > 0) this.play();
  }

  seek(t) {
    this.t = Math.max(0, Math.min(this.c.duration, t));
    this.render();
  }

  autoplayWhenVisible() {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) e.isIntersecting ? this.play() : this.pause();
    });
    io.observe(this.root);
  }

  // ------------------------------------------------------------ drawing

  X(x) {
    return x - this.view.x0;
  }

  Y(y) {
    return this.view.y1 - y;
  }

  // In full screen on a narrow (portrait) screen, crop the sides of the field to
  // where players and the disc actually go, so the action is bigger.
  fitView() {
    if (!this.fullBox) return;
    let [x, y, w, h] = this.fullBox;
    const stage = this.svg.parentElement;
    if (this.full && stage.clientWidth && stage.clientWidth / stage.clientHeight < w / h) {
      const xs = Object.values(this.c.tracks).flatMap((tr) => tr.pts.map((p) => p.x));
      for (const f of this.c.flights) xs.push(...f.samples.map((q) => q.x));
      const lo = Math.max(x, this.X(Math.min(...xs)) - 3);
      const hi = Math.min(x + w, this.X(Math.max(...xs)) + 3);
      // no narrower than the screen needs, centred on the action
      const need = Math.max(hi - lo, (h * stage.clientWidth) / stage.clientHeight);
      const cx = Math.min(Math.max((lo + hi) / 2, x + need / 2), x + w - need / 2);
      if (need < w) [x, w] = [cx - need / 2, need];
    }
    this.svg.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
  }

  // Dots and labels are sized in field metres; on a small screen a metre is only a
  // few pixels, so they grow (up to 1.8x) to stay readable.
  sizeFactor() {
    const w = this.svg.clientWidth;
    if (!w) return 1;
    const view = this.svg.viewBox.baseVal?.width || this.view.x1 - this.view.x0 + 2.4;
    return Math.min(1.8, Math.max(1, 15 / (w / view)));
  }

  render() {
    const t = this.t;
    this.k = this.sizeFactor();
    const c = this.c;
    const pi = phaseAt(c, t + 1e-3 > c.duration ? t : t + 1e-3);
    const phase = this.drill.phases[pi];
    const focus = new Set(phase.focus ?? []);
    const disc = discAt(c, t);

    // zones follow the disc
    // while the disc flies, the sides stay where the thrower stood
    const zoneX = disc?.air ? c.pos(disc.flight.thrower, disc.flight.t0).x : disc?.x;
    const zx = this.X(zoneX ?? FIELD.width / 2);
    const fx0 = Math.max(0, this.X(0));
    const fx1 = Math.min(this.view.x1 - this.view.x0, this.X(FIELD.width));
    const openRight = phase.open === "right";
    const show = phase.open === "right" || phase.open === "left";
    this.zones.style.display = show ? "" : "none";
    if (show) {
      const [ox0, ox1, cx0, cx1] = openRight ? [zx, fx1, fx0, zx] : [fx0, zx, zx, fx1];
      this.zoneOpen.setAttribute("x", ox0);
      this.zoneOpen.setAttribute("width", Math.max(0, ox1 - ox0));
      this.zoneClosed.setAttribute("x", cx0);
      this.zoneClosed.setAttribute("width", Math.max(0, cx1 - cx0));
      this.zoneOpenTxt.setAttribute("x", (ox0 + ox1) / 2);
      this.zoneClosedTxt.setAttribute("x", (cx0 + cx1) / 2);
    }

    // actors
    for (const [id, a] of Object.entries(this.actors)) {
      const p = c.pos(id, t);
      const speed = Math.hypot(p.vx, p.vy);
      let target = null;
      if (speed > 0.6) target = Math.atan2(-p.vy, p.vx);
      else if (disc && !(disc.holder === id)) target = Math.atan2(-(disc.y - p.y), disc.x - p.x);
      else if (disc?.holder === id) target = -Math.PI / 2; // looks downfield
      if (target !== null) a.heading = target;
      const bob = 1 + Math.min(0.06, speed * 0.008) * Math.sin(t * 18);
      const X = this.X(p.x);
      const Y = this.Y(p.y);
      a.g.setAttribute("transform", `translate(${X} ${Y}) scale(${bob * this.k})`);
      a.body.setAttribute("transform", `rotate(${(a.heading * 180) / Math.PI})`);
      a.shadow.setAttribute("cx", X + 0.15);
      a.shadow.setAttribute("cy", Y + 0.35);
      const focused = focus.size === 0 || focus.has(id);
      a.g.classList.toggle("dim", !focused);
      a.g.classList.toggle("focused", focus.has(id));
      // marker arms: a defender close to the disc holder waves
      let arms = "";
      if (disc && !disc.air && a.team === "d") {
        const hp = c.pos(disc.holder, t);
        const d = Math.hypot(hp.x - p.x, hp.y - p.y);
        if (d < 2.4) {
          const ang = Math.atan2(-(hp.y - p.y), hp.x - p.x);
          const wig = Math.sin(t * 9) * 0.5;
          const arm = (side) => {
            const aa = ang + side * (1.1 + wig * side);
            return `M0 0L${(Math.cos(aa) * 1.25).toFixed(2)} ${(Math.sin(aa) * 1.25).toFixed(2)}`;
          };
          arms = `${arm(1)}${arm(-1)}`;
        }
      }
      a.arms.setAttribute("d", arms);
    }

    this.renderPaths(phase, focus, t);
    this.renderDisc(disc, t);
    this.renderNotes(phase, t, disc);
    this.renderUi(pi, phase);
  }

  renderPaths(phase, focus, t) {
    const L = this.pathLayer;
    L.replaceChildren();
    if (!this.showPaths) return;
    const c = this.c;
    // where the focused players will run during this phase: faint dots ahead,
    // solid behind
    for (const id of focus) {
      if (!c.tracks[id]) continue;
      const pts = [];
      for (let s = phase.start; s <= phase.end + 1e-6; s += 0.05) {
        const p = c.pos(id, s);
        pts.push([this.X(p.x), this.Y(p.y), s]);
      }
      const moved = Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]);
      if (moved < 0.8) continue;
      const team = this.drill.actors[id].team;
      const d = (arr) => arr.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join("");
      const past = pts.filter((q) => q[2] <= t);
      const ahead = pts.filter((q) => q[2] >= t);
      if (ahead.length > 1) el("path", { d: d(ahead), class: `run-ahead team-${team}`, "marker-end": "url(#arrow)" }, L);
      if (past.length > 1) el("path", { d: d(past), class: `run-past team-${team}` }, L);
    }
    // a throw that happens in this phase: show its real curve before it flies
    for (const f of c.flights) {
      if (f.t0 < phase.start - 1e-6 || f.t0 >= phase.end) continue;
      const d = f.samples.map((s, i) => `${i ? "L" : "M"}${this.X(s.x).toFixed(2)} ${this.Y(s.y).toFixed(2)}`).join("");
      el("path", { d, class: "throw-preview", "marker-end": "url(#arrow)" }, L);
      const mid = f.samples[Math.floor(f.samples.length / 2)];
      const lbl = el("text", { x: this.X(mid.x), y: this.Y(mid.y) - 0.9, class: "throw-label" }, L);
      lbl.textContent = THROWS[f.type].name;
    }
  }

  renderDisc(disc, t) {
    if (!disc) {
      this.discLayer.style.display = "none";
      return;
    }
    this.discLayer.style.display = "";
    const X = this.X(disc.x);
    const Y = this.Y(disc.y);
    const lift = disc.air ? disc.h * HEIGHT_LIFT : 0.55;
    this.discShadow.setAttribute("cx", X);
    this.discShadow.setAttribute("cy", Y + 0.1);
    this.discShadow.setAttribute("opacity", disc.air ? Math.max(0.15, 0.5 - disc.h * 0.04) : 0);
    const size = 1 + (disc.air ? disc.h * 0.06 : 0);
    // banked disc looks like an ellipse, tilted to its low side
    const squash = 1 - Math.min(0.45, Math.abs(disc.bank ?? 0) * 0.6);
    const tilt = (disc.bank ?? 0) > 0 ? -25 : 25;
    this.disc.setAttribute(
      "transform",
      `translate(${X} ${Y - lift}) rotate(${disc.bank ? tilt : 0}) scale(${size} ${size * squash})`,
    );
    this.disc.classList.toggle("flipped", Boolean(disc.flipped));
    this.discSpin.setAttribute("transform", `rotate(${(t * 900) % 360})`);
    if (disc.air) {
      const n = Math.max(2, Math.floor(disc.u * (disc.flight.samples.length - 1)));
      const pts = disc.flight.samples.slice(0, n + 1);
      this.discTrail.setAttribute(
        "d",
        pts.map((s, i) => `${i ? "L" : "M"}${this.X(s.x).toFixed(2)} ${(this.Y(s.y) - s.h * HEIGHT_LIFT).toFixed(2)}`).join(""),
      );
    } else this.discTrail.setAttribute("d", "");
  }

  // Labels: phase notes and the stall count. Each tries a few spots around its
  // player and takes the first one that covers no other label and no dot; a label
  // pushed away from its player gets a thin leader line.
  renderNotes(phase, t, disc) {
    const L = this.noteLayer;
    L.replaceChildren();
    const fade = this.playing ? Math.min(1, (t - phase.start) / 0.4) : 1;
    const labels = (phase.notes ?? []).map((n) => ({ actor: n.actor, text: n.text, cls: "note" }));
    const stall = this.stallLabel(disc, t);
    if (stall) labels.push(stall);
    if (!labels.length) return;
    const dots = Object.keys(this.actors).map((id) => {
      const p = this.c.pos(id, t);
      return { x: this.X(p.x), y: this.Y(p.y) };
    });
    // keep labels inside what is on screen (the view may be cropped)
    const vb = this.svg.viewBox.baseVal;
    const [VX, VY, VW, VH] = [vb.x, vb.y, vb.width, vb.height];
    const placed = [];
    const overlap = (a, b) =>
      Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    for (const lb of labels) {
      const p = this.c.pos(lb.actor, t);
      const ax = this.X(p.x);
      const ay = this.Y(p.y);
      const small = lb.cls === "stall-note";
      const g = el("g", { class: lb.cls, opacity: small ? 1 : Math.max(0, fade) }, L);
      const k = this.k;
      const bg = el("rect", { rx: (small ? 0.4 : 0.55) * k }, g);
      const txt = el("text", {}, g);
      txt.textContent = lb.text;
      txt.setAttribute("font-size", (small ? 0.58 : 0.7) * k);
      const w = (txt.getComputedTextLength?.() || lb.text.length * 0.4) + (small ? 0.6 : 0.9) * k;
      const h = (small ? 0.9 : 1.15) * k;
      const side = w / 2 + 1.0 * k;
      const spots = [
        [0, -1.7], [0, 1.9], [side, 0], [-side, 0],
        [side - 0.6, -1.6], [-side + 0.6, -1.6], [side - 0.6, 1.8], [-side + 0.6, 1.8],
        [0, -3.1], [0, 3.3], [side + 1.2, -2.4], [-side - 1.2, -2.4],
      ].map(([dx, dy]) => [dx, dy * k]);
      let best = null;
      for (const [dx, dy] of spots) {
        const cx = Math.min(VX + VW - w / 2, Math.max(VX + w / 2, ax + dx));
        const cy = Math.min(VY + VH - h / 2, Math.max(VY + h / 2, ay + dy));
        const box = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 };
        let cost = 0;
        for (const b of placed) cost += overlap(box, b) * 10;
        const r = 0.75 * k;
        for (const d of dots) cost += overlap(box, { x0: d.x - r, x1: d.x + r, y0: d.y - r, y1: d.y + r }) * 4;
        cost += Math.hypot(dx, dy) * 0.02; // prefer the closer spot when both are free
        if (!best || cost < best.cost) best = { cost, box, cx, cy };
        if (cost < 0.1) break;
      }
      placed.push(best.box);
      bg.setAttribute("x", best.box.x0);
      bg.setAttribute("y", best.box.y0);
      bg.setAttribute("width", w);
      bg.setAttribute("height", h);
      txt.setAttribute("x", best.cx);
      txt.setAttribute("y", best.cy + h * 0.27);
      const dist = Math.hypot(best.cx - ax, best.cy - ay);
      if (dist > 2.2) {
        // leader from the edge of the dot towards the label
        const k = 0.7 / dist;
        const lead = el("line", { x1: ax + (best.cx - ax) * k, y1: ay + (best.cy - ay) * k, x2: best.cx, y2: best.cy, class: "leader" }, g);
        g.insertBefore(lead, bg);
      }
    }
  }

  // Stall count, as the marker would call it: from the moment a defender stands
  // within 3 m of the disc holder.
  stallLabel(disc, t) {
    if (!disc || disc.air) return null;
    const c = this.c;
    const near = (s) =>
      Object.entries(this.drill.actors).some(([id, a]) => {
        if (a.team !== "d") return false;
        const p = c.pos(id, s);
        const h = c.pos(disc.holder, s);
        return Math.hypot(p.x - h.x, p.y - h.y) < 3;
      });
    if (!near(t)) return null;
    let s = t;
    while (s > 0 && near(s) && discAt(c, s - 0.1)?.holder === disc.holder && !discAt(c, s - 0.1)?.air) s -= 0.1;
    const count = Math.min(10, Math.floor(t - s) + 1);
    return { actor: disc.holder, text: `stall ${count}`, cls: "stall-note" };
  }

  renderUi(pi, phase) {
    const k = this.t / this.c.duration;
    this.head.style.left = `${k * 100}%`;
    for (const s of this.barSegs.children) s.classList.toggle("on", Number(s.dataset.i) === pi);
    if (this.compact) return;
    this.clock.textContent = `${this.t.toFixed(1)} s`;
    if (this.shownPhase !== `${this.variant}:${pi}`) {
      this.shownPhase = `${this.variant}:${pi}`;
      this.phaseBox.replaceChildren();
      html("div", { class: "drill-phase-n" }, this.phaseBox, `Fáze ${pi + 1} / ${this.drill.phases.length}`);
      html("h3", {}, this.phaseBox, phase.title);
      html("p", {}, this.phaseBox, phase.text);
      const n = `${pi + 1}/${this.drill.phases.length}`;
      this.chip.replaceChildren();
      html("span", { class: "n" }, this.chip, n);
      html("span", {}, this.chip, ` ${phase.title}`);
      html("span", { class: "more" }, this.chip, " ⓘ");
      this.sheet.replaceChildren();
      html("h3", {}, this.sheet, `${n} · ${phase.title}`);
      html("p", {}, this.sheet, phase.text);
      for (const li of this.phaseList.children) li.classList.toggle("on", Number(li.dataset.i) === pi);
    }
  }
}

// <div class="drill-gallery" data-src="..."></div>: one small looping player per
// variant, with its title and text, e.g. the throws page.
async function gallery(root) {
  const file = await (await fetch(root.dataset.src)).json();
  file.variants.forEach((v) => {
    const card = html("figure", { class: "drill-card" }, root);
    const box = html("div", { class: "drill", "data-compact": "" }, card);
    const cap = html("figcaption", {}, card);
    html("strong", {}, cap, v.title);
    html("span", {}, cap, ` ${v.phases[0].text ?? ""}`);
    new DrillPlayer(box, { ...file, variants: [v] });
  });
}

async function boot() {
  for (const root of document.querySelectorAll(".drill-gallery[data-src]")) gallery(root);
  for (const root of document.querySelectorAll(".drill[data-src]")) {
    try {
      const res = await fetch(root.dataset.src);
      const file = await res.json();
      const variant = root.dataset.variant;
      new DrillPlayer(root, variant ? { ...file, variants: [file.variants[Number(variant)]] } : file);
    } catch (err) {
      root.textContent = `Animaci se nepodařilo načíst: ${err.message}`;
    }
  }
}

boot();
