import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { dayNumber, levelsAt, programDates, programWeek } from '../src/calendar/week.js';
import { evaluateDose } from '../src/dose/exposure.js';
import { lightPath } from '../src/optics/beams.js';
import { normalizePlan } from '../src/plan/plan.js';
import { comparePlans } from '../src/review/compare.js';

const seed = JSON.parse(await readFile(new URL('../fixtures/river-room.json', import.meta.url), 'utf8'));
const monday = '2026-12-07';
const clock = { date: monday, minute: 720 };
const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-8, value + ' ≠ ' + expected);

test('time windows include their start and leave the shared boundary to the next rule', () => {
  const plan = structuredClone(seed);
  plan.rules.push({ id: 'east-close', target: 'wash-east', days: [1], start: 960, end: 1440, level: .25 });
  const week = programWeek(normalizePlan(plan).rules);
  assert.equal(levelsAt(week, monday, 599).size, 0);
  assert.equal(levelsAt(week, monday, 600).get('wash-east'), 1);
  assert.equal(levelsAt(week, monday, 960).get('wash-east'), .25);
  assert.equal(levelsAt(week, '2026-12-12', 720).size, 0);
  assert.throws(() => levelsAt(week, monday, 1440), RangeError);
  assert.throws(() => dayNumber('2026-02-29'), RangeError);
  assert.deepEqual(programDates({ start: '2028-02-29', end: '2028-03-01' }), [{ date: '2028-02-29', weekday: 2 }]);

  plan.rules.at(-1).start = 959;
  assert.throws(() => normalizePlan(plan), /不能重叠/);
});

test('light rays order crossings, multiply screens and respect cone and range', () => {
  const lamp = { x: 0, y: 0, aim: 0, angle: 90, reach: 10, lux: 100 };
  const screen = (id, x, transmission) => ({ id, a: { x, y: -1 }, b: { x, y: 1 }, transmission });
  const result = lightPath(lamp, { x: 5, y: 0 }, [
    screen('b', 3, .25), screen('a', 2, .8), screen('end', 5, 0), screen('behind', -1, 0)
  ]);
  assert.deepEqual(result.screens, ['a', 'b']);
  near(result.transmission, .2);
  near(result.rawLux, 50);
  assert.equal(lightPath(lamp, { x: 1, y: 2 }, []), null);
  assert.equal(lightPath(lamp, { x: 10, y: 0 }, []), null);
  near(lightPath({ ...lamp, aim: 355 }, { x: 1, y: .1 }, []).rawLux, 100 - 10 * Math.hypot(1, .1));
});

test('five days of independently calculated source-hours produce the paper exposure', () => {
  const paper = evaluateDose(normalizePlan(seed), clock).find(row => row.id === 'paper');
  const southLux = 70 - 10 * Math.sqrt(17);
  const expectedDay = 24 * 6 + 8 * 6 + southLux;
  near(paper.lux, 24 + 8 + southLux * .5);
  assert.equal(paper.daily.length, 5);
  for (const day of paper.daily) near(day.dose, expectedDay);
  near(paper.total, 200 + expectedDay * 5);
  near(paper.sources.find(source => source.id === 'wash-east').dose, 720);
  near(paper.sources.reduce((sum, source) => sum + source.dose, 0), paper.planned);
});

test('moving a screen exposes only the artwork on its affected ray', () => {
  const plan = normalizePlan(seed);
  const updated = structuredClone(plan);
  updated.screens[0].a.y = 0;
  updated.screens[0].b.y = 1;
  const rows = comparePlans(plan, updated, clock);
  assert.deepEqual(rows.filter(row => row.reallocate).map(row => row.id), ['paper']);
  const paper = rows.find(row => row.id === 'paper');
  near(paper.delta, 1080);
  assert.equal(paper.status, 'new-over');
  assert.equal(comparePlans(updated, plan, clock)[0].status, 'resolved');
  assert.equal(comparePlans(updated, updated, clock)[0].status, 'still-over');
  const stricter = structuredClone(updated);
  stricter.works[0].limit -= 20;
  assert.equal(comparePlans(updated, stricter, clock)[0].status, 'worse');
  const removed = structuredClone(updated);
  removed.works.shift();
  assert.equal(comparePlans(updated, removed, clock).find(row => row.id === 'paper').status, 'removed');
});

test('lights, work and screens cannot share an identity or leave dangling rules', () => {
  const plan = structuredClone(seed);
  plan.works[0].id = plan.lamps[0].id;
  assert.throws(() => normalizePlan(plan), /编号/);
  plan.works[0].id = 'paper';
  plan.lamps.shift();
  assert.throws(() => normalizePlan(plan), /不存在的灯路/);
});
