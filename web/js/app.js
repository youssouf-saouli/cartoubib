import { accessClass, aplDigits, buildSearch, diagnose, median, ofPlace, placeAt, RULES, services, similarPlaces } from './diagnosis.js';
import { COLORS, TerritoryMap } from './map.js';
import { lang, num, startI18n, t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const EXAMPLES = ['48095', '59350', '29019', '97411'];
const CITY_PARTS = { 75056: [75101, 75120], 69123: [69381, 69389], 13055: [13201, 13216] };
const state = { table: null, ref: null, detail: null, index: new Map(), current: null, search: null };
const missing = (x) => x === null || x === undefined;

/** Small element helper: every text goes through textContent, never innerHTML. */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

const apl = (v) => num(v, aplDigits(v));
const level = (v) => { const c = accessClass(v); return t(`cls.${c}`); };
const percent = (v, d = 0) => (lang === 'fr' ? `${num(v, d)}\u202f%` : `${num(v, d)}%`);

function chip(value) {
  const c = accessClass(value);
  const dot = h('i', { class: 'dot', 'aria-hidden': 'true' });
  if (c !== null) dot.style.background = COLORS[c]; else dot.classList.add('nodata');
  return h('span', { class: 'chip' }, dot, level(value));
}

function townSign(place) {
  return h('div', { class: 'sign-post' },
    h('p', { class: 'cartouche' }, `${place.dep}  ${state.ref.departments[place.dep]?.name ?? ''}`),
    h('p', { class: `sign${place.name.length > 20 ? ' long' : ''}` }, place.name));
}

function renderHome() {
  const { france } = state.ref;
  $('fact1').textContent = percent(france.under);
  $('fact2').textContent = num(france.apl, 1);
  $('examples').replaceChildren(...EXAMPLES.map((c) => h('button', { type: 'button', class: 'link', onclick: () => go(c) }, `${state.table.name[state.index.get(c)]} (${placeAt(state.table, state.index.get(c)).dep})`)));
}

function renderLegend() {
  const items = COLORS.map((color, i) => {
    const swatch = h('i', { class: 'swatch', 'aria-hidden': 'true' });
    swatch.style.background = color;
    return h('li', {}, swatch, h('b', {}, t(`cls.${i}`)), h('span', {}, t(`range.${i}`)),
      h('span', { class: 'share' }, t('legend.share', { n: num(state.ref.france.classes[i].pop) })));
  });
  items.push(h('li', {}, h('i', { class: 'swatch nodata', 'aria-hidden': 'true' }), h('b', {}, t('legend.none'))));
  $('legend').replaceChildren(...items);
}

function renderPanel(place) {
  const c = accessClass(place.apl);
  const box = $('place');
  const verdict = c === null
    ? h('p', { class: 'verdict' }, t('place.noapl'))
    : h('div', { class: 'reading' },
      h('p', { class: 'verdict' }, chip(place.apl)),
      h('p', { class: 'big' }, h('strong', {}, apl(place.apl)), h('span', {}, t('place.unit'))),
      h('p', { class: 'rank' }, t('place.rank', { n: num(place.rank) })));
  box.replaceChildren(townSign(place),
    h('p', { class: 'pop' }, missing(place.pop) ? t('place.popnone') : t('place.pop', { n: num(place.pop) })),
    verdict,
    h('div', { class: 'actions' },
      h('a', { class: 'btn primary', href: '#diagnosis', onclick: (e) => { e.preventDefault(); $('diagnosis').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); $('diag-title').focus({ preventScroll: true }); } }, t('place.more')),
      h('button', { type: 'button', class: 'btn', onclick: () => window.print() }, t('place.print')),
      h('button', { type: 'button', class: 'link', onclick: () => go(null) }, t('place.back'))));
  $('home').hidden = true;
  box.hidden = false;
}

function format(key, value) {
  if (missing(value)) return t('cmp.na');
  if (key === 'apl' || key === 'aplall') return num(value, 1);
  if (['old', 'old17', 'old80', 'nocar', 'pov'].includes(key)) return percent(value, 1);
  if (key === 'bask') return num(value, Number.isInteger(value) ? 0 : 1);
  return num(value);
}

const GROUPS = [
  ['grp.health', ['apl', 'aplall', 'nurse', 'dentist', 'physio', 'midwife']],
  ['grp.people', ['old', 'old17', 'old80', 'nocar', 'dens']],
  ['grp.income', ['inc', 'pov']],
  ['grp.services', ['bask', 'gps']],
];

function columns(ctx) {
  return { here: ctx.place, peers: ctx.peerMedian, dep: ctx.dep, fr: state.ref.france };
}

function comparisonTable(ctx, groups = GROUPS) {
  const cols = columns(ctx);
  const keys = Object.keys(cols);
  return h('table', { class: 'cmp' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('cmp.ind')), keys.map((k) => h('th', { scope: 'col' }, t(`cmp.${k}`))))),
    groups.map(([title, rows]) => h('tbody', {},
      h('tr', { class: 'grp' }, h('th', { colspan: 5, scope: 'rowgroup' }, t(title))),
      rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, t(`row.${r}`)),
        keys.map((k) => h('td', { class: k, 'data-label': t(k === 'peers' ? 'ruler.peers' : `cmp.${k}`) },
          r === 'old17' && k === 'here' && ctx.place.moved ? t('cmp.na') : format(r, cols[k][r]))))))));
}

/** The class bands with one marker for each of the four values. */
function ruler(ctx, width = 1000) {
  const max = 8;
  const marks = [['here', ctx.place.apl, ctx.place.name], ['peers', ctx.peerMedian.apl, t('ruler.peers')],
    ['dep', ctx.dep.apl, t('ruler.dep')], ['fr', state.ref.france.apl, t('ruler.fr')]].filter((m) => !missing(m[1]));
  const narrow = width < 600;
  const pad = 14;
  const X = (v) => pad + (Math.min(v, max) / max) * (width - 2 * pad);
  const size = narrow ? 15 : 17;
  const lane = size + 9;
  const top = lane * marks.length + 6;
  const svg = s('svg', { viewBox: `0 0 ${width} ${top + 58}`, class: 'ruler', role: 'img', 'aria-label': t('ruler.alt', { list: marks.map((m) => `${m[2]} ${apl(m[1])}`).join(', ') }) });
  const edges = [0, ...state.ref.classes, max];
  edges.slice(1).forEach((e, i) => svg.append(s('rect', { x: X(edges[i]), y: top, width: X(e) - X(edges[i]), height: 24, fill: COLORS[i], stroke: '#17261E', 'stroke-width': 1 })));
  for (let v = 0; v <= max; v++) {
    svg.append(s('line', { x1: X(v), x2: X(v), y1: top + 24, y2: top + 32, stroke: '#17261E', 'stroke-width': 1 }),
      s('text', { x: X(v), y: top + 50, 'text-anchor': 'middle', class: 'tick' }, v === max ? `${v}+` : String(v)));
  }
  const labels = [];
  marks.sort((a, b) => a[1] - b[1]).forEach(([kind, v, label], i) => {
    const y = 4 + lane * i + size;
    const left = X(v) + 9 + (label.length + 5) * size * 0.52 < width; // label on the right when it fits
    const text = s('text', { x: X(v) + (left ? 9 : -9), y, 'text-anchor': left ? 'start' : 'end', class: `mark ${kind}`, 'font-size': size }, `${label}  ${apl(v)}`);
    svg.append(s('line', { x1: X(v), x2: X(v), y1: y - size + 3, y2: top + 24, stroke: '#17261E', 'stroke-width': kind === 'here' ? 4 : 1.6, 'stroke-dasharray': kind === 'here' ? 'none' : '4 3' }));
    labels.push(text);
  });
  svg.append(...labels); // above the lines, with a halo
  return svg;
}

function sentence({ key, params }) {
  const p = { ...params };
  for (const k of ['apl', 'dep', 'from', 'to']) if (k in p) p[k] = apl(p[k]);
  if (key.startsWith('sum.access')) p.fr = num(p.fr, 1);
  if ('pct' in p) p.pct = num(p.pct);
  if ('inc' in p) { p.inc = num(p.inc); p.fr = num(p.fr); }
  for (const k of ['old', 'pov', 'nocar']) if (k in p) { p[k] = num(p[k], 1); p.fr = num(p.fr, 1); }
  if (p.missing) p.missing = p.missing.map((m) => t(`svc.${m}`).toLowerCase().replace('gp', 'GP')).join(', ');
  return t(key, p);
}

function buildContext(i) {
  const place = placeAt(state.detail, i);
  const dep = state.ref.departments[place.dep];
  const peers = similarPlaces(state.detail, i);
  const peerMedian = {};
  for (const [, rows] of GROUPS) for (const r of rows) peerMedian[r] = median(peers.map((p) => state.detail[r][p]));
  const result = diagnose(place, dep, state.ref.france, state.ref.basket, peerMedian);
  return { place, dep, peers, peerMedian, result };
}

function bullets(title, items, empty, kind) {
  return h('div', { class: `points ${kind}` }, h('h3', {}, title),
    items.length ? h('ul', {}, items.map((x) => h('li', {}, sentence(x)))) : h('p', {}, empty));
}

function serviceList(place) {
  return h('ul', { class: 'services' }, services(place.mask, state.ref.basket).map(({ key, present }) => {
    const icon = s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: present ? 'M5 12.5l4.5 4.5L19 7.5' : 'M6 6l12 12M18 6L6 18' }));
    return h('li', { class: present ? 'yes' : 'no' }, icon, h('span', {}, t(`svc.${key}`)), h('span', { class: 'state' }, t(present ? 'svc.yes' : 'svc.no')));
  }));
}

function notes(place) {
  const out = [];
  if (place.moved) out.push(t('diag.moved'));
  if (place.pop && place.pop < RULES.smallCommune) out.push(t('diag.small'));
  return out;
}

function trend(place) {
  const fr = state.ref.france;
  return h('table', { class: 'trend' }, h('caption', {}, t('trend.title')),
    h('thead', {}, h('tr', {}, h('td'), ['2022', '2023', '2024'].map((y) => h('th', { scope: 'col' }, y)))),
    h('tbody', {}, [[place.name, place], [t('ruler.fr'), fr]].map(([name, o]) => h('tr', {}, h('th', { scope: 'row' }, name),
      ['apl22', 'apl23', 'apl'].map((k) => h('td', {}, missing(o[k]) || (place.moved && o === place && k !== 'apl') ? t('cmp.na') : num(o[k], 1)))))));
}

function renderDiagnosis(ctx) {
  const { place, peers, result } = ctx;
  const box = $('diagnosis');
  const wide = Math.min(1100, box.parentElement.clientWidth - 40);
  const peerRows = peers.map((p) => h('tr', {},
    h('th', { scope: 'row' }, h('a', { href: `#${state.table.code[p]}` }, state.table.name[p]), h('small', {}, ` (${placeAt(state.table, p).dep})`)),
    h('td', {}, num(state.table.pop[p])), h('td', {}, apl(state.table.apl[p])), h('td', {}, chip(state.table.apl[p]))));
  box.replaceChildren(
    h('section', { class: 'reading-room' },
      h('h2', { id: 'diag-title', tabindex: '-1' }, t('diag.title', { of: ofPlace(place.name, lang) })),
      h('div', { class: 'story' }, h('p', {}, result.text.map((x) => `${sentence(x)} `)),
        notes(place).map((n) => h('p', { class: 'note' }, n)),
        h('p', { class: 'small' }, `${t('diag.rules')} `, h('a', { href: 'methode.html#regles' }, t('diag.ruleslink')))),
      h('div', { class: 'two' },
        bullets(t('diag.watch'), result.watch, t('diag.nowatch'), 'watch'),
        bullets(t('diag.strong'), result.strong, t('diag.nostrong'), 'strong'))),
    missing(place.apl) ? '' : h('section', {}, h('h2', {}, t('ruler.title')), ruler(ctx, wide),
      h('div', { class: 'trend-row' }, trend(place), h('p', { class: 'small' }, t('trend.note')))),
    h('section', {}, h('h2', {}, t('svc.title')), h('p', {}, t('svc.lead', { n: place.bask, total: state.ref.basket.length })), serviceList(place)),
    h('section', {}, h('h2', {}, t('cmp.title')), h('div', { class: 'scroll' }, comparisonTable(ctx)),
      h('p', { class: 'small' }, `${t('cmp.nahelp')} ${t('cmp.income')} ${t('cmp.svc')}`),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary', onclick: () => window.print() }, t('place.print')),
        h('button', { type: 'button', class: 'btn', onclick: () => downloadCsv(ctx) }, t('place.csv')))),
    h('section', {}, h('h2', {}, t('peers.title')), peers.length
      ? [h('p', {}, t('peers.lead')), h('table', { class: 'peers' }, h('thead', {}, h('tr', {}, ['name', 'pop', 'apl', 'level'].map((k) => h('th', { scope: 'col' }, t(`peers.${k}`))))), h('tbody', {}, peerRows))]
      : h('p', {}, t('peers.none'))));
  box.hidden = false;
}

function renderSheet(ctx) {
  const { place, peers, result } = ctx;
  const date = new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'long' }).format(new Date());
  const shot = h('img', { alt: '' });
  try { shot.src = $('map').toDataURL('image/png'); } catch { /* the sheet still works without the picture */ }
  $('sheet').replaceChildren(
    h('div', { class: 'sheet-head' }, h('div', {}, h('p', { class: 'kicker' }, h('img', { src: 'brand/logo-light-small.svg', alt: 'Cartoubib' }), t('sheet.kicker')), townSign(place),
      h('p', {}, missing(place.pop) ? t('place.popnone') : t('place.pop', { n: num(place.pop) })),
      missing(place.apl) ? h('p', { class: 'verdict' }, t('place.noapl'))
        : [h('p', { class: 'verdict' }, chip(place.apl)), h('p', { class: 'big' }, h('strong', {}, apl(place.apl)), h('span', {}, t('place.unit')))]), shot),
    h('h2', {}, t('sheet.key')), h('p', { class: 'sheet-text' }, result.text.map((x) => `${sentence(x)} `), notes(place).join(' ')),
    missing(place.apl) ? '' : ruler(ctx, 1000),
    comparisonTable(ctx),
    peers.length ? h('p', {}, h('b', {}, `${t('peers.title')} : `), peers.map((p) => `${state.table.name[p]} (${placeAt(state.table, p).dep}) ${apl(state.table.apl[p])}`).join(' · ')) : '',
    h('p', { class: 'sheet-foot' }, `${t('foot.s1')} ${t('foot.s2')} ${t('foot.s3')} ${t('cmp.nahelp')} ${t('cmp.income')} ${t('foot.indep')} ${t('sheet.made', { date })}.`));
}

function downloadCsv(ctx) {
  const cols = columns(ctx);
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [[t('cmp.ind'), ctx.place.name, t('cmp.peers'), `${t('cmp.dep')} (${ctx.dep.name})`, t('cmp.fr')]];
  for (const [g, rows] of GROUPS) for (const r of rows) lines.push([`${t(`row.${r}`)} — ${t(g)}`, ...Object.values(cols).map((c) => (missing(c[r]) ? '' : lang === 'fr' ? String(c[r]).replace('.', ',') : c[r]))]);
  lines.push([t('foot.s1')], [t('foot.s2')]);
  const sep = lang === 'fr' ? ';' : ',';
  const url = URL.createObjectURL(new Blob([`\ufeff${lines.map((l) => l.map(cell).join(sep)).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
  h('a', { href: url, download: `territoire-${ctx.place.code}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json(); };

let detailPromise;
function loadDetail() {
  detailPromise ??= json('data/communes-detail.json').then((d) => { state.detail = { ...state.table, ...d }; })
    .catch((e) => { detailPromise = undefined; throw e; });
  return detailPromise;
}
const depPromises = new Map();
function loadDepartment(dep) {
  if (!depPromises.has(dep)) depPromises.set(dep, json(`data/dep/${dep}.topo.json`).then((topo) => map.addDetail(dep, topo)).catch(() => depPromises.delete(dep)));
  return depPromises.get(dep);
}

const go = (code) => { if (code) location.hash = code; else { history.pushState(null, '', location.pathname); route(); } };

async function route() {
  const code = decodeURIComponent(location.hash.slice(1)).toUpperCase();
  const i = state.index.get(code);
  state.current = i ?? null;
  if (i === undefined) {
    $('home').hidden = false; $('place').hidden = true; $('diagnosis').hidden = true; $('sheet').replaceChildren();
    document.title = t('title');
    map.clear();
    return;
  }
  try { await loadDetail(); } catch { fail(); return; }
  if (state.current !== i) return;
  render();
  const span = CITY_PARTS[code];
  const parts = span ? state.table.code.filter((c) => /^\d+$/.test(c) && +c >= span[0] && +c <= span[1]) : [code];
  map.select(parts, state.table.name[i]);
  const dep = placeAt(state.table, i).dep;
  await loadDepartment(dep);
  if (state.current === i && state.detail) { map.selected = parts; map.paint(); }
}

function render() {
  if (!state.ref) return;
  renderHome(); renderLegend();
  document.title = t('title');
  if (state.current === null || !state.detail) return;
  const ctx = buildContext(state.current);
  document.title = `${ctx.place.name} — ${t('title')}`;
  renderPanel(ctx.place); renderDiagnosis(ctx);
  state.ctx = ctx;
  renderSheet(ctx);
}

function fail() { const el = $('map-state'); el.textContent = t('map.error'); el.hidden = false; el.classList.add('error'); }

function setupSearch() {
  const input = $('q'); const list = $('hits');
  let hits = []; let active = -1;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
  const choose = (i) => { input.value = ''; close(); input.blur(); go(state.table.code[i]); };
  const mark = (n) => {
    active = n;
    [...list.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === n)));
    if (n >= 0) { input.setAttribute('aria-activedescendant', `hit-${n}`); list.children[n].scrollIntoView({ block: 'nearest' }); }
  };
  input.addEventListener('input', () => {
    if (!state.search) return;
    hits = state.search(input.value);
    if (!input.value.trim()) { close(); $('search-status').textContent = ''; return; }
    list.replaceChildren(...(hits.length ? hits.map((i, n) => {
      const p = placeAt(state.table, i);
      return h('li', { id: `hit-${n}`, role: 'option', 'aria-selected': 'false', onpointerdown: (e) => e.preventDefault(), onclick: () => choose(i) },
        h('b', {}, p.name), h('span', {}, `${state.ref.departments[p.dep]?.name ?? p.dep}${missing(p.pop) ? '' : ` · ${t('search.pop', { n: num(p.pop) })}`}`));
    }) : [h('li', { class: 'none', role: 'option', 'aria-disabled': 'true', 'aria-selected': 'false' }, t('search.none'))]));
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
    $('search-status').textContent = hits.length ? t('search.count', { n: hits.length }) : t('search.none');
    active = -1;
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (list.hidden || !hits.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); mark((active + 1) % hits.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); mark((active - 1 + hits.length) % hits.length); }
    if (e.key === 'Enter') { e.preventDefault(); choose(hits[Math.max(active, 0)]); }
  });
  input.addEventListener('blur', close);
}

let hintTimer;
const map = new TerritoryMap($('map'), {
  classOf: (code) => { const i = state.index.get(code); return i === undefined ? null : accessClass(state.table.apl[i]); },
  onPick: go,
  needDetail: loadDepartment,
  onHover: (code, x, y) => {
    const tip = $('tip');
    const i = code && state.index.get(code);
    if (i === undefined || i === null) { tip.hidden = true; return; }
    const v = state.table.apl[i];
    tip.replaceChildren(h('b', {}, state.table.name[i]), h('span', {}, missing(v) ? t('cls.null') : `${apl(v)} · ${level(v)}`));
    tip.hidden = false;
    const box = tip.parentElement;
    tip.style.left = `${Math.min(x + 14, box.clientWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${Math.max(8, y - tip.offsetHeight - 10)}px`;
  },
  onHint: () => { $('hint').hidden = false; clearTimeout(hintTimer); hintTimer = setTimeout(() => { $('hint').hidden = true; }, 1600); },
});

async function start() {
  await startI18n(render);
  setupSearch();
  $('zin').addEventListener('click', () => map.zoomBy(1.8, undefined, undefined, true));
  $('zout').addEventListener('click', () => map.zoomBy(1 / 1.8, undefined, undefined, true));
  $('zfit').addEventListener('click', () => map.fly(map.home()));
  window.addEventListener('beforeprint', () => { if (state.ctx) renderSheet(state.ctx); });
  try {
    const [table, ref] = await Promise.all([json('data/communes-core.json'), json('data/reference.json')]);
    state.table = table; state.ref = ref;
    table.code.forEach((c, i) => state.index.set(c, i));
    state.search = buildSearch(table);
    render();
    if ($('q').value) $('q').dispatchEvent(new Event('input'));
    map.load(await json('data/france.topo.json'));
    await document.fonts.ready;
    map.render();
    $('map-state').hidden = true;
    window.addEventListener('hashchange', () => { if (location.hash !== '#main') { route(); window.scrollTo({ top: 0 }); } });
    window.addEventListener('popstate', () => { if (!location.hash) route(); });
    if (location.hash) route();
    document.body.dataset.ready = 'true';
  } catch (e) { console.error(e); fail(); }
}
start();
