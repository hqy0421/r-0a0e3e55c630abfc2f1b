import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { test } from 'node:test';
import { depletionForWork, DEPLETION_KIND } from '../src/dose/depletion.js';
import { evaluateDose } from '../src/dose/exposure.js';
import { normalizePlan } from '../src/plan/plan.js';
import { programWeek, levelsAt } from '../src/calendar/week.js';
import { createProjectServer } from '../src/server.js';

const seed = JSON.parse(await readFile(new URL('../fixtures/river-room.json', import.meta.url), 'utf8'));
const near = (value, expected, tolerance = 1e-8) => assert.ok(Math.abs(value - expected) < tolerance,
  value + ' ≠ ' + expected + '（容差 ' + tolerance + '）');

function paperDepletion(overrides = {}) {
  const plan = normalizePlan(structuredClone(seed));
  if (overrides.screenTransmission !== undefined) {
    plan.screens[0].transmission = overrides.screenTransmission;
  }
  if (overrides.prior !== undefined) plan.works[0].prior = overrides.prior;
  if (overrides.limit !== undefined) plan.works[0].limit = overrides.limit;
  return { plan, dep: depletionForWork(plan, plan.works[0]) };
}

test('保存版河岸手稿整场用不完，单独给出余量', () => {
  const { dep } = paperDepletion();
  assert.equal(dep.kind, DEPLETION_KIND.REMAINING);
  assert.equal(dep.exhausted, false);
  assert.equal(dep.date, null);
  assert.equal(dep.clock, null);
  near(dep.periodDose, 1103.84471872, 1e-6);
  near(dep.finalTotal, 1303.84471872, 1e-6);
  near(dep.finalRemaining, 496.15528128, 1e-6);
  near(dep.startRemaining, 1600);
  // 每天亮灯 300 分钟（环境+东墙 6h，其中南侧重叠 2h），五天共 1800 个计量分钟。
  assert.equal(dep.litMinutes, 1800);
  assert.equal(dep.darkMinutes, 5 * 1440 - 1800);
});

test('遮光片放到 100% 后，手稿在 12 月 10 日 13:51 首次用完额度', () => {
  const { plan, dep } = paperDepletion({ screenTransmission: 1 });
  assert.equal(dep.kind, DEPLETION_KIND.EXHAUSTED);
  assert.equal(dep.exhausted, true);
  assert.equal(dep.beforeStart, false);
  assert.equal(dep.date, '2026-12-10'); // 周四，展期第 4 个整日
  assert.equal(dep.minute, 831);
  assert.equal(dep.time, '13:51');
  assert.equal(dep.text, '2026-12-10 13:51');
  assert.deepEqual(dep.clock, { date: '2026-12-10', minute: 831 });
  // 越限发生在 13:51 这一分钟区间内的约 93% 处（13:51:56），分钟口径记为 13:51。
  near(dep.exactMinuteOfDay, 831.93359521, 1e-6);
  near(dep.slotFraction, 0.93359521, 1e-6);
  near(dep.crossingLux, 82.38447187, 1e-6);

  // 报告时钟回灌后，当刻试算的照度正是越限分钟的费率——平面会画出同一些光路。
  const row = evaluateDose(plan, dep.clock).find(item => item.id === 'paper');
  near(row.lux, dep.crossingLux, 1e-9);
  const week = programWeek(plan.rules);
  assert.equal(levelsAt(week, dep.date, dep.minute).get('wash-east'), 1);
  assert.equal(levelsAt(week, dep.date, dep.minute).get('ambient'), 1);
  assert.equal(levelsAt(week, dep.date, dep.minute).get('wash-south'), 0.5);

  // 首次性：越限分钟开始前累计仍低于额度，该分钟结束后才达到额度。
  const usedBeforeCrossing = dep.crossing.usedAfter - dep.crossingLux / 60;
  assert.ok(usedBeforeCrossing < plan.works[0].limit);
  assert.ok(dep.crossing.usedAfter >= plan.works[0].limit);
});

test('加入既往用量后进场前已无余额（相等或超额）单独标明且不产出耗尽时刻', () => {
  for (const prior of [1800, 2000]) {
    const { dep } = paperDepletion({ prior });
    assert.equal(dep.kind, DEPLETION_KIND.BEFORE_START);
    assert.equal(dep.beforeStart, true);
    assert.equal(dep.exhausted, false);
    assert.equal(dep.date, null);
    assert.equal(dep.minute, null);
    assert.equal(dep.clock, null);
    assert.ok(dep.startRemaining <= 0);
  }
});

test('按日平均值摊出的时刻若落在停灯间隔，逐分钟推算会把耗尽移到亮灯区间', () => {
  const plan = normalizePlan({
    title: '停灯间隔陷阱',
    room: { width: 10, height: 8 },
    period: { start: '2026-12-07', end: '2026-12-09' }, // 周一、周二两个整日
    ambient: 0,
    lamps: [{ id: 'spot', label: '试灯', x: 1, y: 4, aim: 0, angle: 180, reach: 10, lux: 100 }],
    works: [{ id: 'w1', label: '手稿', x: 5, y: 4, limit: 180.5, prior: 0 }],
    screens: [],
    rules: [{ id: 'window', target: 'spot', days: [1, 2], start: 600, end: 720, level: 1 }]
  });
  const dep = depletionForWork(plan, plan.works[0]);
  // 灯在 10:00–12:00 亮，满亮照度 60 lx，每天 120 lx·h。
  near(dep.periodDose, 240);
  assert.equal(dep.kind, DEPLETION_KIND.EXHAUSTED);
  assert.equal(dep.date, '2026-12-08');
  assert.equal(dep.minute, 660); // 11:00 这一分钟内越过 180.5
  assert.equal(dep.time, '11:00');
  near(dep.slotFraction, 0.5, 1e-9);

  const week = programWeek(plan.rules);
  // 朴素「日均用量 ÷ 日均值」会得到第 1.504 天 ≈ 周二 12:06（分钟 726），
  // 而 12:00 规则已结束——该刻处于停灯间隔，用量为零。
  assert.equal(levelsAt(week, '2026-12-08', 726).get('spot'), undefined);
  assert.equal(levelsAt(week, dep.date, dep.minute).get('spot'), 1);
});

test('零亮度规则与无光路展品不会产生用量，整场后给出全额余量', () => {
  const plan = normalizePlan({
    title: '全黑展期',
    room: { width: 6, height: 6 },
    period: { start: '2026-12-07', end: '2026-12-08' },
    ambient: 0,
    lamps: [{ id: 'l1', label: '远灯', x: 0.5, y: 0.5, aim: 180, angle: 30, reach: 1, lux: 1000 }],
    works: [{ id: 'w1', label: '暗室展品', x: 5, y: 5, limit: 500, prior: 10 }],
    screens: [],
    rules: [{ id: 'r1', target: 'l1', days: [1], start: 0, end: 1440, level: 1 }]
  });
  const dep = depletionForWork(plan, plan.works[0]);
  assert.equal(dep.kind, DEPLETION_KIND.REMAINING);
  near(dep.periodDose, 0);
  near(dep.finalRemaining, 490);
  assert.equal(dep.litMinutes, 0);
});

test('预览接口的每行 current 都携带耗尽结论，草稿改透光后返回精确时刻', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lightdose-depletion-'));
  const file = join(dir, 'project.json');
  const server = await createProjectServer(file);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const root = 'http://127.0.0.1:' + server.address().port;
  try {
    const saved = await (await fetch(root + '/api/project')).json();
    const draft = structuredClone(saved.plan);
    const clock = { date: '2026-12-07', minute: 720 };

    const seedPreview = await (await fetch(root + '/api/preview', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: saved.revision, plan: draft, ...clock })
    })).json();
    const seedPaper = seedPreview.rows.find(row => row.id === 'paper');
    assert.equal(seedPaper.current.depletion.kind, 'remaining');
    near(seedPaper.current.depletion.finalRemaining, 496.15528128, 1e-6);

    draft.screens[0].transmission = 1;
    const overPreview = await (await fetch(root + '/api/preview', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: saved.revision, plan: draft, ...clock })
    })).json();
    const paper = overPreview.rows.find(row => row.id === 'paper');
    assert.equal(paper.current.depletion.kind, 'exhausted');
    assert.equal(paper.current.depletion.text, '2026-12-10 13:51');
    assert.deepEqual(paper.current.depletion.clock, { date: '2026-12-10', minute: 831 });

    // 把耗尽时钟作为试灯时钟回传，接口返回的当刻照度与耗尽费率一致。
    const atDepletion = await (await fetch(root + '/api/preview', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision: saved.revision, plan: draft,
        date: paper.current.depletion.clock.date,
        minute: paper.current.depletion.clock.minute
      })
    })).json();
    const atPaper = atDepletion.rows.find(row => row.id === 'paper');
    near(atPaper.current.lux, paper.current.depletion.crossingLux, 1e-9);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});
