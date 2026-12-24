// Pure rules: no page, no network. Tested in tests/diagnosis.test.mjs.

export const CLASSES = [1.5, 2.5, 4, 5]; // 2.5 and 4 are DREES bounds; 1.5 and 5 only refine the map
export const RULES = {
  close: 0.10,        // within 10 % = "close to"
  olderDoctors: 0.20, // share of accessible care supplied by GPs over 65
  trend: 0.3,         // consultations per year since 2022
  ageing: 3,          // percentage points of people aged 65+
  income: 0.05,
  poverty: 3,
  peers: 8,
  smallCommune: 2000, // INSEE does not display zones below 2,000 inhabitants
};

const has = (x) => x !== null && x !== undefined && !Number.isNaN(x);

/** 0 = hardest … 4 = easiest, null = no index. A value equal to a bound belongs to the lower class. */
export function accessClass(apl) {
  if (!has(apl)) return null;
  const i = CLASSES.findIndex((bound) => apl <= bound);
  return i === -1 ? CLASSES.length : i;
}

/** -1 below, 0 close, 1 above, null if one side is missing. */
export function compare(value, reference, tolerance = RULES.close) {
  if (!has(value) || !has(reference) || reference === 0) return null;
  const gap = value / reference - 1;
  return Math.abs(gap) <= tolerance + 1e-9 ? 0 : Math.sign(gap);
}

export function median(values) {
  const v = values.filter(has).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) * 500) / 1000;
}

export function olderDoctorsShare(place) {
  if (!has(place.apl) || !has(place.aplall) || place.aplall <= 0) return null;
  return Math.max(0, 1 - place.apl / place.aplall);
}

const isOverseas = (code) => code.startsWith('97');
const isDistrict = (code) => /^(751|6938|132)/.test(code) && code !== '13200';
const WHOLE_CITIES = new Set(['75056', '69123', '13055']);

/**
 * Communes that look alike in size, density, age and (when published) income.
 * Access to doctors is left out on purpose: it is what we want to compare.
 */
export function similarPlaces(table, index, k = RULES.peers) {
  const code = table.code[index];
  if (!table.pop[index] || !has(table.old[index])) return [];
  const useIncome = has(table.inc[index]);
  const vector = (i) => [
    Math.log(table.pop[i]) / 0.7,
    Math.log(table.dens[i] + 1) / 0.8,
    table.old[i] / 6,
    useIncome ? table.inc[i] / 3500 : 0,
  ];
  const target = vector(index);
  const found = [];
  for (let i = 0; i < table.code.length; i++) {
    const c = table.code[i];
    if (i === index || !table.pop[i] || !has(table.apl[i]) || !has(table.old[i])) continue;
    if (isOverseas(c) !== isOverseas(code) || isDistrict(c) !== isDistrict(code)) continue;
    if (useIncome && !has(table.inc[i])) continue;
    const v = vector(i);
    let d = 0;
    for (let j = 0; j < v.length; j++) d += (v[j] - target[j]) ** 2;
    found.push([d, i]);
  }
  return found.sort((a, b) => a[0] - b[0]).slice(0, k).map(([, i]) => i);
}

export function placeAt(table, index) {
  const place = {};
  for (const key of Object.keys(table)) {
    if (Array.isArray(table[key]) && key !== 'moved') place[key] = table[key][index];
  }
  place.dep = place.code.startsWith('97') ? place.code.slice(0, 3) : place.code.slice(0, 2);
  place.moved = table.moved.includes(place.code);
  place.wholeCity = WHOLE_CITIES.has(place.code);
  return place;
}

export function services(mask, basket) {
  return basket.map((key, i) => ({ key, present: Boolean(mask & (1 << i)) }));
}

/** Turns the numbers into message keys + parameters; the wording lives in i18n/*.json. */
export function diagnose(place, dep, france, basket, peers = {}) {
  const text = [];
  const watch = [];
  const strong = [];
  const cls = accessClass(place.apl);
  const say = (list, key, params = {}) => list.push({ key, params });

  if (cls === null) {
    say(text, place.dep === '976' ? 'sum.noaccess976' : 'sum.noaccess');
  } else {
    say(text, `sum.access${cls}`, { apl: place.apl, fr: france.apl });
    const vsDep = compare(place.apl, dep.apl);
    if (vsDep !== null && !place.wholeCity) {
      say(text, `sum.dep.${['lower', 'close', 'higher'][vsDep + 1]}`, { dep: dep.apl, depName: dep.name });
    }
    if (cls <= 1) say(watch, 'watch.access');
    if (cls >= 3) say(strong, 'strong.access');
  }

  const older = olderDoctorsShare(place);
  if (older !== null && older >= RULES.olderDoctors) {
    say(text, 'sum.older', { pct: older * 100 });
    say(watch, 'watch.older', { pct: older * 100 });
  }
  if (!place.moved && has(place.apl) && has(place.apl22)) {
    const change = place.apl - place.apl22;
    if (change <= -RULES.trend) {
      say(text, 'sum.trend.down', { from: place.apl22, to: place.apl });
      say(watch, 'watch.trend');
    } else if (change >= RULES.trend) {
      say(text, 'sum.trend.up', { from: place.apl22, to: place.apl });
      say(strong, 'strong.trend');
    }
  }

  if (has(place.old)) {
    const gap = place.old - france.old;
    const key = gap >= RULES.ageing ? 'older' : gap <= -RULES.ageing ? 'younger' : 'close';
    say(text, `sum.age.${key}`, { old: place.old, fr: france.old });
    if (key === 'older') say(watch, cls !== null && cls <= 1 ? 'watch.ageAccess' : 'watch.age');
  }

  if (has(place.inc)) {
    const c = compare(place.inc, france.inc, RULES.income);
    say(text, `sum.income.${['lower', 'close', 'higher'][c + 1]}`, { inc: place.inc, fr: france.inc });
    if (c === 1) say(strong, 'strong.income');
  } else {
    say(text, 'sum.income.missing');
  }
  if (has(place.pov)) {
    if (place.pov >= france.pov + RULES.poverty) say(watch, 'watch.poverty', { pov: place.pov, fr: france.pov });
    else if (place.pov <= france.pov - RULES.poverty) say(strong, 'strong.poverty', { pov: place.pov, fr: france.pov });
  }

  const list = services(place.mask, basket);
  const missing = list.filter((s) => !s.present).map((s) => s.key);
  if (!missing.length) {
    say(text, 'sum.services.all', { total: basket.length });
    say(strong, 'strong.services', { total: basket.length });
  } else {
    say(text, place.bask === 0 ? 'sum.services.none' : 'sum.services.some',
      { n: place.bask, total: basket.length, missing });
    if (has(peers.bask) && place.bask >= peers.bask + 2) say(strong, 'strong.servicesPeers');
    if (has(peers.bask) && place.bask <= peers.bask - 2) say(watch, 'watch.servicesPeers');
  }
  if (place.gps === 0) say(watch, 'watch.nogp');
  if (has(place.nocar) && cls !== null && cls <= 1 && place.nocar > france.nocar) {
    say(watch, 'watch.nocar', { nocar: place.nocar, fr: france.nocar });
  }
  if (compare(place.nurse, france.nurse, 0.2) === 1) say(strong, 'strong.nurse');

  return { cls, text, watch: watch.slice(0, 5), strong: strong.slice(0, 5) };
}

/** French "de" + place name: de Mende, d'Aurillac, du Mans, des Abymes. */
export function ofPlace(name, lang) {
  if (lang !== 'fr') return `of ${name}`;
  if (name.startsWith('Le ')) return `du ${name.slice(3)}`;
  if (name.startsWith('Les ')) return `des ${name.slice(4)}`;
  return /^[AEIOUYÀÂÉÈÊËÎÏÔŒH]/i.test(name) && !/^(Y[aeiou]|H(a|é|en|er|o|u))/i.test(name) ? `d'${name}` : `de ${name}`;
}

const strip = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/œ/g, 'oe').replace(/[-'’]/g, ' ').replace(/\bste\b/g, 'sainte').replace(/\bst\b/g, 'saint').trim();

export function buildSearch(table) {
  const keys = table.name.map(strip);
  return (query, limit = 8) => {
    const q = strip(query).replace(/\s+/g, ' ');
    if (!q) return [];
    const digits = /^\d{2,5}$/.test(q);
    const hits = [];
    for (let i = 0; i < keys.length; i++) {
      let score = -1;
      if (digits) {
        if ((` ${table.postal[i]}`).includes(` ${q}`) || table.code[i] === q) score = 1;
      } else if (keys[i] === q) score = 0;
      else if (keys[i].startsWith(q)) score = 1;
      else if (keys[i].includes(` ${q}`)) score = 2;
      if (score >= 0) hits.push([score, -(table.pop[i] || 0), i]);
    }
    return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, limit).map((h) => h[2]);
  };
}

/** One decimal, or two when one would hide on which side of a class bound the value is. */
export function aplDigits(value) {
  return accessClass(value) !== accessClass(Math.round(value * 10) / 10) ? 2 : 1;
}
