import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { accessClass, aplDigits, buildSearch, compare, diagnose, median, ofPlace, olderDoctorsShare, placeAt, services, similarPlaces } from '../web/js/diagnosis.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../web/${f}`, import.meta.url)));
const table = { ...read('data/communes-core.json'), ...read('data/communes-detail.json') };
const ref = read('data/reference.json');
const at = (code) => table.code.indexOf(code);
const run = (place) => diagnose(place, ref.departments['48'], ref.france, ref.basket);
const keys = (r) => [...r.text, ...r.watch, ...r.strong].map((x) => x.key);

test('class bounds belong to the lower class', () => {
  assert.deepEqual([0, 1.5, 1.51, 2.5, 2.51, 4, 5, 5.1, null].map(accessClass), [0, 0, 1, 1, 2, 2, 3, 4, null]);
});
test('extra decimal near a bound', () => { assert.equal(aplDigits(2.52), 2); assert.equal(aplDigits(2.47), 1); assert.equal(aplDigits(3.1), 1); });
test('compare, median, older doctors', () => {
  assert.deepEqual([compare(110, 100), compare(111, 100), compare(80, 100), compare(null, 1)], [0, 1, -1, null]);
  assert.equal(median([3, null, 1, 2]), 2); assert.equal(median([1, 2]), 1.5); assert.equal(median([]), null);
  assert.equal(olderDoctorsShare({ apl: 3, aplall: 4 }), 0.25);
});
test('basket bits', () => assert.deepEqual(services(5, ['a', 'b', 'c']).map((s) => s.present), [true, false, true]));
test('French "de"', () => assert.deepEqual(['Mende', 'Aurillac', 'Le Mans', 'Les Abymes', 'Évry'].map((n) => ofPlace(n, 'fr')), ['de Mende', "d'Aurillac", 'du Mans', 'des Abymes', "d'Évry"]));
test('search by name, accent, abbreviation and postcode', () => {
  const find = buildSearch(table);
  const first = (q) => table.code[find(q)[0]];
  assert.equal(first('mende'), '48095'); assert.equal(first('st etienne'), '42218'); assert.ok(find('evry').slice(0, 2).some((i) => table.code[i] === '91228'));
  assert.equal(first('48000'), '48095'); assert.deepEqual(find('zzzz'), []);
});
test('hard access, ageing, no doctor are flagged', () => {
  const r = run({ ...placeAt(table, at('48095')), apl: 1.2, aplall: 2, apl22: 1.6, old: 35, gps: 0, mask: 0, bask: 0, nocar: 30 });
  for (const k of ['sum.access0', 'sum.older', 'sum.trend.down', 'sum.age.older', 'sum.services.none', 'watch.ageAccess']) assert.ok(keys(r).includes(k), k);
});
test('missing data gives a statement, never a number', () => {
  const mayotte = diagnose(placeAt(table, at('97611')), ref.departments['976'], ref.france, ref.basket);
  assert.equal(mayotte.cls, null);
  assert.ok(keys(mayotte).includes('sum.noaccess976')); assert.ok(keys(mayotte).includes('sum.income.missing'));
});
test('no trend when the perimeter changed', () => assert.ok(!keys(run({ ...placeAt(table, at('15141')), apl22: 9 })).some((k) => k.includes('trend'))));
test('every commune gets a diagnosis with known wording', () => {
  const known = new Set(Object.keys(read('i18n/fr.json')));
  for (let i = 0; i < table.code.length; i++) {
    const p = placeAt(table, i);
    for (const k of keys(diagnose(p, ref.departments[p.dep], ref.france, ref.basket))) assert.ok(known.has(k), k);
  }
});
test('similar places: 8, never itself, overseas with overseas', () => {
  const peers = similarPlaces(table, at('97411'));
  assert.equal(peers.length, 8); assert.ok(peers.every((i) => table.code[i].startsWith('97') && table.code[i] !== '97411'));
  assert.ok(similarPlaces(table, at('75113')).every((i) => /^(751|6938|132)/.test(table.code[i])));
  assert.equal(similarPlaces(table, at('97611')).length, 0);
});
