// Canvas map drawn from our own TopoJSON files. No map tiles, no third-party request.

export const COLORS = ['#A0135B', '#E295BE', '#F6F2E4', '#8CC596', '#1C7045'];
const WATER = '#D3E5EA';
const INK = '#17261E';
const SHEET = { w: 1002, h: 930 };
const INSET_LABELS = [['Guadeloupe', 34, 642], ['Martinique', 104, 632], ['Guyane', 40, 764],
  ['La Réunion', 114, 731], ['Mayotte', 106, 797]];

function decode(topo) {
  const { scale: [kx, ky], translate: [tx, ty] } = topo.transform;
  const arcs = topo.arcs.map((arc) => {
    let x = 0; let y = 0;
    const out = new Float32Array(arc.length * 2);
    arc.forEach((p, i) => { x += p[0]; y += p[1]; out[2 * i] = x * kx + tx; out[2 * i + 1] = y * ky + ty; });
    return out;
  });
  const owners = new Map();
  const features = topo.objects.c.geometries.map((g) => {
    const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : [];
    const box = [1e9, 1e9, -1e9, -1e9];
    const rings = polys.flat().map((ring) => {
      const pts = [];
      for (const ref of ring) {
        const id = ref < 0 ? ~ref : ref;
        if (!owners.has(id)) owners.set(id, []);
        owners.get(id).push(g.properties.d);
        const a = arcs[id];
        const n = a.length / 2;
        for (let i = pts.length ? 1 : 0; i < n; i++) {
          const j = ref < 0 ? n - 1 - i : i;
          pts.push(a[2 * j], a[2 * j + 1]);
        }
      }
      for (let i = 0; i < pts.length; i += 2) {
        box[0] = Math.min(box[0], pts[i]); box[1] = Math.min(box[1], pts[i + 1]);
        box[2] = Math.max(box[2], pts[i]); box[3] = Math.max(box[3], pts[i + 1]);
      }
      return pts;
    });
    return { code: g.properties.c, dep: g.properties.d, rings, box };
  });
  const border = new Path2D();
  for (const [id, deps] of owners) {
    if (deps.length === 1 || deps[0] !== deps[1]) {
      const a = arcs[id];
      border.moveTo(a[0], a[1]);
      for (let i = 2; i < a.length; i += 2) border.lineTo(a[i], a[i + 1]);
    }
  }
  return { features, border };
}

function trace(path, rings) {
  for (const r of rings) {
    if (r.length < 6) continue;
    path.moveTo(r[0], r[1]);
    for (let i = 2; i < r.length; i += 2) path.lineTo(r[i], r[i + 1]);
    path.closePath();
  }
}

function inside(rings, x, y) {
  let hit = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      if ((r[i + 1] > y) !== (r[j + 1] > y)
        && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) hit = !hit;
    }
  }
  return hit;
}

export class TerritoryMap {
  constructor(canvas, { classOf, onPick, onHover, onHint, needDetail }) {
    Object.assign(this, { canvas, classOf, onPick, onHover, onHint, needDetail });
    this.ctx = canvas.getContext('2d');
    this.layer = document.createElement('canvas');
    this.view = { k: 1, x: 0, y: 0 };
    this.drawn = null;
    this.details = new Map();
    this.selected = [];
    this.label = '';
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.listen();
  }

  load(topo) {
    const base = decode(topo);
    this.features = base.features;
    this.byCode = new Map(base.features.map((f) => [f.code, f]));
    this.border = base.border;
    this.byDep = new Map();
    for (const f of base.features) {
      if (!this.byDep.has(f.dep)) this.byDep.set(f.dep, []);
      this.byDep.get(f.dep).push(f);
    }
    this.depBoxes = new Map([...this.byDep].map(([d, fs]) => [d, unionBox(fs)]));
    this.paths = new Map([...this.byDep].map(([d, fs]) => [d, this.classPaths(fs)]));
    this.resize();
  }

  /** Sharper outlines for one department; the national file stays in place elsewhere. */
  addDetail(dep, topo) {
    const { features, border } = decode(topo);
    this.details.set(dep, { features, border, paths: this.classPaths(features), byCode: new Map(features.map((f) => [f.code, f])) });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.render(), 60);
  }

  classPaths(features) {
    const paths = new Map();
    for (const f of features) {
      const c = this.classOf(f.code);
      if (!paths.has(c)) paths.set(c, new Path2D());
      trace(paths.get(c), f.rings);
    }
    return paths;
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const centre = this.w ? this.toSheet(this.w / 2, this.h / 2) : null;
    const zoom = this.w ? this.view.k / this.fitK : 1;
    Object.assign(this, { w, h, ratio });
    for (const c of [this.canvas, this.layer]) { c.width = w * ratio; c.height = h * ratio; }
    this.fitK = Math.min((w - 24) / SHEET.w, (h - 24) / SHEET.h);
    if (!centre || zoom <= 1.001) this.view = this.home();
    else this.view = { k: this.fitK * zoom, x: w / 2 - centre[0] * this.fitK * zoom, y: h / 2 - centre[1] * this.fitK * zoom };
    this.render();
  }

  home() {
    return { k: this.fitK, x: (this.w - SHEET.w * this.fitK) / 2, y: (this.h - SHEET.h * this.fitK) / 2 };
  }

  toSheet(px, py) { return [(px - this.view.x) / this.view.k, (py - this.view.y) / this.view.k]; }

  pattern(ctx) {
    const p = document.createElement('canvas');
    p.width = p.height = 8;
    const c = p.getContext('2d');
    c.fillStyle = '#E3E6E1'; c.fillRect(0, 0, 8, 8);
    c.strokeStyle = '#7B8980'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-2, 10); c.lineTo(10, -2); c.moveTo(-2, 2); c.lineTo(2, -2); c.moveTo(6, 10); c.lineTo(10, 6); c.stroke();
    return ctx.createPattern(p, 'repeat');
  }

  /** Full drawing into the hidden layer. */
  render() {
    if (!this.features || !this.w) return;
    const ctx = this.layer.getContext('2d');
    const { k, x, y } = this.view;
    const r = this.ratio;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = WATER;
    ctx.fillRect(0, 0, this.layer.width, this.layer.height);
    ctx.setTransform(k * r, 0, 0, k * r, x * r, y * r);
    ctx.lineJoin = 'round';
    const [x0, y0] = this.toSheet(0, 0);
    const [x1, y1] = this.toSheet(this.w, this.h);
    const hatch = this.pattern(ctx);
    hatch.setTransform(new DOMMatrix().scale(1 / k));
    const visible = [...this.paths].filter(([d]) => {
      const b = this.depBoxes.get(d);
      return b[2] >= x0 && b[0] <= x1 && b[3] >= y0 && b[1] <= y1;
    });
    const zoom = k / this.fitK;
    const close = zoom > 4;
    // Coarse shapes stay underneath only until every department in view has its sharper file.
    const sharp = close ? visible.map(([d]) => this.details.get(d)).filter(Boolean) : [];
    const complete = close && sharp.length === visible.length;
    for (const classes of [...(complete ? [] : visible.map((v) => v[1])), ...sharp.map((d) => d.paths)]) {
      for (const [c, path] of classes) {
        ctx.fillStyle = c === null ? hatch : COLORS[c];
        ctx.fill(path, 'evenodd');
        if (c !== null) { ctx.strokeStyle = COLORS[c]; ctx.lineWidth = 0.6 / k; ctx.stroke(path); }
      }
    }
    if (close) {
      ctx.strokeStyle = 'rgba(23,38,30,.32)'; ctx.lineWidth = 0.6 / k;
      for (const [d, classes] of visible) {
        for (const [, path] of this.details.get(d)?.paths || classes) ctx.stroke(path);
      }
      const lacking = visible.map(([d]) => d).filter((d) => !this.details.has(d));
      if (lacking.length <= 12) lacking.forEach((d) => this.needDetail(d));
    }
    ctx.strokeStyle = 'rgba(23,38,30,.62)';
    ctx.lineWidth = (zoom > 3 ? 1.4 : 0.6) / k;
    if (complete) for (const d of sharp) ctx.stroke(d.border);
    else ctx.stroke(this.border);
    if (zoom < 4) this.insetLabels(ctx, k);
    this.drawn = { ...this.view };
    this.paint();
  }

  insetLabels(ctx, k) {
    ctx.fillStyle = INK;
    ctx.font = `italic 500 ${Math.max(11, Math.min(14, 14 * k)) / k}px Alegreya, serif`;
    ctx.textAlign = 'center';
    if (k < 0.62) return;
    for (const [t, lx, ly] of INSET_LABELS) ctx.fillText(t, lx, ly);
  }

  /** Copies the layer, moved to the current view, then adds the selection. */
  paint() {
    if (!this.drawn) return;
    const { ctx } = this;
    const r = this.ratio;
    const s = this.view.k / this.drawn.k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = WATER;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(s, 0, 0, s, (this.view.x - this.drawn.x * s) * r, (this.view.y - this.drawn.y * s) * r);
    ctx.drawImage(this.layer, 0, 0);
    const shapes = this.selectedShapes();
    if (!shapes.length) return;
    const { k, x, y } = this.view;
    ctx.setTransform(k * r, 0, 0, k * r, x * r, y * r);
    const path = new Path2D();
    for (const f of shapes) trace(path, f.rings);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 6 / k; ctx.stroke(path);
    ctx.strokeStyle = INK; ctx.lineWidth = 3 / k; ctx.stroke(path);
    const b = unionBox(shapes);
    ctx.font = `800 ${17 / k}px "Alegreya Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 5 / k; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.fillStyle = INK;
    const ty = b[1] - 9 / k;
    ctx.strokeText(this.label, (b[0] + b[2]) / 2, ty);
    ctx.fillText(this.label, (b[0] + b[2]) / 2, ty);
  }

  shape(code) {
    const base = this.byCode?.get(code);
    return (base && this.details.get(base.dep)?.byCode.get(code)) || base;
  }

  selectedShapes() { return this.selected.map((c) => this.shape(c)).filter(Boolean); }

  select(codes, label) {
    this.selected = codes; this.label = label;
    const shapes = this.selectedShapes();
    if (!shapes.length) { this.paint(); return; }
    const b = unionBox(shapes);
    const size = Math.max(b[2] - b[0], b[3] - b[1], 2);
    const k = Math.max(this.fitK * 5, Math.min(this.fitK * 45, Math.min(this.w, this.h) / (size * 5)));
    this.fly({ k, x: this.w / 2 - ((b[0] + b[2]) / 2) * k, y: this.h / 2 - ((b[1] + b[3]) / 2) * k });
  }

  clear() { this.selected = []; this.fly(this.home()); }

  fly(to) {
    cancelAnimationFrame(this.frame);
    if (this.reduced.matches) { this.view = to; this.render(); return; }
    const from = { ...this.view };
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / 650);
      const e = 1 - (1 - t) ** 3;
      const k = from.k * (to.k / from.k) ** e;
      const q = Math.abs(to.k - from.k) < 1e-6 ? e : (k - from.k) / (to.k - from.k);
      const mix = (a, b) => a + (b - a) * q;
      // keep the sheet point under the screen centre moving in a straight line
      this.view = { k, x: mix(from.x, to.x), y: mix(from.y, to.y) };
      if (t < 1) { this.paint(); this.frame = requestAnimationFrame(step); } else { this.view = to; this.render(); }
    };
    this.frame = requestAnimationFrame(step);
  }

  zoomBy(factor, px = this.w / 2, py = this.h / 2, animate = false) {
    const k = Math.max(this.fitK, Math.min(this.fitK * 60, this.view.k * factor));
    const s = k / this.view.k;
    const next = k === this.fitK ? this.home() : { k, x: px - (px - this.view.x) * s, y: py - (py - this.view.y) * s };
    if (animate) this.fly(next); else { this.view = next; this.paint(); this.settle(); }
  }

  panBy(dx, dy) { this.view = { ...this.view, x: this.view.x + dx, y: this.view.y + dy }; this.paint(); this.settle(); }

  settle() { clearTimeout(this.timer); this.timer = setTimeout(() => this.render(), 140); }

  pick(px, py) {
    if (!this.features) return null;
    const [x, y] = this.toSheet(px, py);
    for (const [d, b] of this.depBoxes) {
      if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
      const list = this.details.get(d)?.features || this.byDep.get(d);
      const f = list.find((g) => x >= g.box[0] && x <= g.box[2] && y >= g.box[1] && y <= g.box[3] && inside(g.rings, x, y));
      if (f) return f.code;
    }
    return null;
  }

  listen() {
    const el = this.canvas;
    const at = (e) => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    let drag = null; let moved = false;
    el.addEventListener('pointerdown', (e) => {
      moved = false;
      if (e.pointerType === 'mouse') { cancelAnimationFrame(this.frame); drag = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); }
    });
    el.addEventListener('pointermove', (e) => {
      if (drag) {
        const dx = e.clientX - drag[0]; const dy = e.clientY - drag[1];
        if (moved || Math.hypot(dx, dy) > 4) { moved = true; drag = [e.clientX, e.clientY]; this.panBy(dx, dy); this.onHover(null); }
      } else if (e.pointerType === 'mouse') { const [x, y] = at(e); this.onHover(this.pick(x, y), x, y); }
    });
    const stop = () => { drag = null; };
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
    el.addEventListener('pointerleave', () => this.onHover(null));
    el.addEventListener('click', (e) => { if (!moved) { const c = this.pick(...at(e)); if (c) this.onPick(c); } });
    el.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) { this.onHint('wheel'); return; } // leave normal scrolling to the page
      e.preventDefault();
      this.zoomBy(Math.exp(-e.deltaY * 0.004), ...at(e));
    }, { passive: false });
    let pinch = null;
    const two = (e) => {
      const b = el.getBoundingClientRect(); const [p, q] = e.touches;
      return { d: Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY), x: (p.clientX + q.clientX) / 2 - b.left, y: (p.clientY + q.clientY) / 2 - b.top };
    };
    el.addEventListener('touchstart', (e) => { if (e.touches.length === 2) { pinch = two(e); moved = true; e.preventDefault(); } }, { passive: false });
    el.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 2 || !pinch) return;
      e.preventDefault();
      const n = two(e);
      this.panBy(n.x - pinch.x, n.y - pinch.y);
      this.zoomBy(n.d / pinch.d, n.x, n.y);
      pinch = n;
    }, { passive: false });
    el.addEventListener('touchend', () => { pinch = null; });
    el.addEventListener('keydown', (e) => {
      const s = 70;
      const act = { ArrowLeft: () => this.panBy(s, 0), ArrowRight: () => this.panBy(-s, 0), ArrowUp: () => this.panBy(0, s), ArrowDown: () => this.panBy(0, -s), '+': () => this.zoomBy(1.6, undefined, undefined, true), '=': () => this.zoomBy(1.6, undefined, undefined, true), '-': () => this.zoomBy(1 / 1.6, undefined, undefined, true), 0: () => this.fly(this.home()) }[e.key];
      if (act) { e.preventDefault(); act(); }
    });
  }
}

function unionBox(features) {
  return features.reduce((b, f) => [Math.min(b[0], f.box[0]), Math.min(b[1], f.box[1]), Math.max(b[2], f.box[2]), Math.max(b[3], f.box[3])], [1e9, 1e9, -1e9, -1e9]);
}
