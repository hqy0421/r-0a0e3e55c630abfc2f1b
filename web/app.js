import { connectFloor } from './floor.js';
import { findObject, minuteValue, showObjectEditor, showRules } from './edit.js';
import { showReport } from './report.js';
import { showFieldTools } from './field.js';

const query = selector => document.querySelector(selector);
const status = query('#state');
const save = query('#save');
const reset = query('#reset');
const rebase = query('#rebase');
const settings = query('#settings');
const date = query('#clock-date');
const time = query('#clock-time');
const objects = query('#objects');
const rules = query('#rules');
const report = query('#report');
const riskSummary = query('#risk-summary');

let snapshot;
let draft;
let selected;
let doseRows = [];
let generation = 0;
let timer;
let conflict = false;
let busy = false;
let valid = false;
let dirty = false;

function setStatus(message, error = false) {
  status.textContent = message;
  status.classList.toggle('error', error);
}

function controls() {
  save.disabled = !draft || !dirty || !valid || conflict || busy;
  reset.disabled = !draft || busy;
  rebase.hidden = !conflict;
  rebase.disabled = busy;
}

async function api(url, method = 'GET', body) {
  const response = await fetch(url, body ? {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  } : { method });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error);
    error.status = response.status;
    throw error;
  }
  return data;
}

function fail(error) {
  if (error.status === 409) conflict = true;
  setStatus(error.message, true);
  controls();
}

function objectId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
}

function handleSelection(id) {
  selected = id;
  renderObject();
  draw(draft, doseRows, selected);
}

// 点选核对区里的耗尽时刻：把试灯时钟切到该分钟、选中对应展品，
// 重新试算后平面按当刻规则绘制灯位与光路，并把平面滚动到视野内。
function handleDepletion(current, dep) {
  if (!draft || !dep || dep.kind !== 'exhausted' || !dep.clock) return;
  handleSelection(current.id);
  date.value = dep.clock.date;
  time.value = dep.time;
  const entry = report.querySelector('details.report-entry[data-work="' + current.id + '"]');
  if (entry) entry.open = true;
  query('#floor-focus').textContent = '已定位「' + current.label + '」额度耗尽时刻 ' +
    dep.text + '：平面显示当刻灯位与光路（黑场时段用量暂停）。';
  enqueue();
  query('#floor-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const draw = connectFloor(query('#floor'), handleSelection, moved => {
  if (busy) {
    draw(draft, doseRows, selected);
    return;
  }
  change(plan => {
    const item = plan[moved.group].find(entry => entry.id === moved.id);
    if (!item) return false;
    if (moved.handle) item[moved.handle] = moved.point;
    else Object.assign(item, moved.point);
  });
});

function change(mutate) {
  if (!draft || busy || mutate(draft) === false) return;
  dirty = true;
  renderDraft();
  enqueue();
}

function firstObject(plan) {
  return plan.works[0]?.id ?? plan.lamps[0]?.id ?? plan.screens[0]?.id;
}

function renderObject() {
  showObjectEditor(objects, query('#object-form'), draft, selected,
    (group, item) => change(plan => {
      const index = plan[group].findIndex(entry => entry.id === item.id);
      plan[group][index] = item;
    }),
    (group, id) => change(plan => {
      plan[group] = plan[group].filter(entry => entry.id !== id);
      if (group === 'lamps') plan.rules = plan.rules.filter(rule => rule.target !== id);
      selected = firstObject(plan);
    }));
}

function renderDraft() {
  query('#plan-title').textContent = draft.title;
  query('#revision').textContent = '版本 ' + snapshot.revision;
  settings.elements.start.value = draft.period.start;
  settings.elements.end.value = draft.period.end;
  settings.elements.ambient.value = draft.ambient;
  renderObject();
  showRules(rules, draft,
    rule => change(plan => { plan.rules[plan.rules.findIndex(entry => entry.id === rule.id)] = rule; }),
    id => change(plan => { plan.rules = plan.rules.filter(rule => rule.id !== id); }));
}

function enqueue() {
  clearTimeout(timer);
  const sequence = ++generation;
  valid = false;
  doseRows = [];
  draw(draft, doseRows, selected);
  riskSummary.textContent = '等待计算';
  report.setAttribute('aria-busy', 'true');
  report.style.opacity = '.45';
  controls();
  const clock = { date: date.value, minute: minuteValue(time.value) };
  if (!clock.date || !Number.isFinite(clock.minute)) {
    report.setAttribute('aria-busy', 'false');
    report.replaceChildren();
    riskSummary.textContent = '无法更新';
    setStatus('请填写完整的试灯日期和时刻。', true);
    return;
  }
  setStatus('正在核对草稿…');
  timer = setTimeout(async () => {
    try {
      const result = await api('/api/preview', 'POST', {
        ...clock, revision: snapshot.revision, plan: draft
      });
      if (sequence !== generation) return;
      doseRows = result.rows;
      valid = true;
      draw(draft, doseRows, selected);
      showReport(report, riskSummary, draft, doseRows, handleDepletion);
      setStatus(dirty ? '草稿已试算，尚未保存。' : '已按保存版核对。');
    } catch (error) {
      if (sequence !== generation) return;
      riskSummary.textContent = '无法更新';
      report.replaceChildren();
      fail(error);
    } finally {
      if (sequence === generation) {
        report.setAttribute('aria-busy', 'false');
        report.style.opacity = '';
        controls();
      }
    }
  }, 110);
}

function useSnapshot(value) {
  snapshot = value;
  draft = structuredClone(value.plan);
  selected = findObject(draft, selected)?.item.id ?? firstObject(draft);
  dirty = false;
  conflict = false;
  if (!date.value || !time.value) {
    date.value = draft.period.start;
    time.value = '12:00';
  }
  renderDraft();
  enqueue();
}

settings.onsubmit = event => {
  event.preventDefault();
  change(plan => {
    plan.period = { start: settings.elements.start.value, end: settings.elements.end.value };
    plan.ambient = settings.elements.ambient.valueAsNumber;
  });
};
objects.onchange = () => handleSelection(objects.value);
date.onchange = time.onchange = () => {
  query('#floor-focus').textContent = '';
  if (draft && !busy) enqueue();
};

query('#add-object').onclick = event => {
  const group = event.target.dataset.group;
  if (!group) return;
  change(plan => {
    if (plan[group].length >= 40) {
      setStatus('每类平面对象最多 40 项。', true);
      return false;
    }
    const id = objectId();
    const x = plan.room.width / 2;
    const y = plan.room.height / 2;
    const template = {
      lamps: { label: '新灯位', x, y, aim: 0, angle: 80, reach: 6, lux: 80 },
      works: { label: '新展品', x, y, limit: 2000, prior: 0 },
      screens: { label: '新遮光片', a: { x, y: y - .5 }, b: { x, y: y + .5 }, transmission: .3 }
    };
    plan[group].push({ id, ...template[group] });
    selected = id;
  });
};

query('#add-rule').onclick = () => change(plan => {
  const target = findObject(plan, selected)?.group === 'lamps' ? selected : 'ambient';
  const windows = plan.rules.filter(rule => rule.target === target);
  for (let day = 1; day <= 7; day++) {
    const weekday = day % 7;
    const occupied = windows.filter(rule => rule.days.includes(weekday))
      .sort((a, b) => a.start - b.start);
    let start = 0;
    for (const window of occupied) {
      if (window.start > start) break;
      start = Math.max(start, window.end);
    }
    if (start < 1440) {
      const end = occupied.find(window => window.start > start)?.start ?? 1440;
      plan.rules.push({
        id: objectId(), target, start, end: Math.min(start + 60, end), days: [weekday], level: 1
      });
      return;
    }
  }
  setStatus('此灯路一周的时段已排满。', true);
  return false;
});

reset.onclick = () => useSnapshot(snapshot);
rebase.onclick = async () => {
  busy = true;
  controls();
  try {
    snapshot = await api('/api/project');
    conflict = false;
    renderDraft();
    enqueue();
  } catch (error) {
    fail(error);
  } finally {
    busy = false;
    controls();
  }
};
save.onclick = async () => {
  busy = true;
  controls();
  try {
    useSnapshot(await api('/api/project', 'PUT', { revision: snapshot.revision, plan: draft }));
  } catch (error) {
    fail(error);
    if (error.status === 409) riskSummary.textContent = '保存版已变更，请重新对照';
  } finally {
    busy = false;
    controls();
  }
};

controls();
try {
  useSnapshot(await api('/api/project'));
} catch (error) {
  fail(error);
}

query('#field-tools').addEventListener('click',()=>{
  if (!draft) return;
  const selection={ version:snapshot.revision, plan:structuredClone(draft), dirty,
    clock:{date:date.value,minute:minuteValue(time.value)} };
  showFieldTools(query('#field-tools-dialog'),selection);
});
