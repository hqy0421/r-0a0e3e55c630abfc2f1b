import { element } from './edit.js';

const STATUS = {
  'new-over': '新增超额', 'worse': '超额扩大', 'still-over': '仍需处理',
  'within': '额度内', 'resolved': '已回到额度内', 'removed': '已移出草稿'
};
const DEPLETION_BADGE = {
  exhausted: '首次用完额度',
  'before-start': '进场前已无余额',
  remaining: '整场未用完'
};
const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

function metric(label, value, unit) {
  const node = element('span');
  node.append(element('small', label), value === null ? '—' : format.format(value) + ' ' + unit);
  return node;
}

function summaryDepletion(dep) {
  const node = element('span', undefined, 'summary-depletion kind-' + dep.kind);
  node.append(element('small', '最晚撤下'));
  const value = element('strong', dep.kind === 'exhausted'
    ? dep.text
    : dep.kind === 'before-start'
      ? '进场前无余额'
      : '余量 ' + format.format(dep.finalRemaining));
  node.append(value);
  return node;
}

function listing(title, entries) {
  const section = element('div');
  section.append(element('h3', title));
  const list = element('dl');
  for (const [name, value] of entries) {
    const row = element('div');
    row.append(element('dt', name), element('dd', value));
    list.append(row);
  }
  section.append(list);
  return section;
}

function depletionCard(current, onDepletion) {
  const dep = current.depletion;
  const card = element('div', undefined, 'depletion-card');
  card.dataset.depletionKind = dep.kind;

  const head = element('div', undefined, 'depletion-head');
  head.append(element('h3', '最晚撤下时间'));
  head.append(element('span', DEPLETION_BADGE[dep.kind] ?? dep.kind,
    'dep-badge dep-' + dep.kind));
  card.append(head);

  if (dep.kind === 'exhausted') {
    const row = element('div', undefined, 'depletion-time-row');
    const button = element('button', dep.text, 'depletion-btn');
    button.type = 'button';
    button.dataset.work = current.id;
    button.dataset.date = dep.date;
    button.dataset.minute = String(dep.minute);
    button.setAttribute('aria-label',
      '查看' + current.label + '在额度耗尽时刻 ' + dep.text + ' 的灯位和光路');
    button.addEventListener('click', () => onDepletion?.(current, dep));
    row.append(button, element('span', '点选该时刻，展厅平面显示当刻灯位与光路', 'depletion-hint'));
    card.append(row);
    card.append(element('p',
      '按当天各灯路的分钟时段逐段累计，停灯与黑场间隔用量暂停；耗尽落在 ' +
      dep.time + ' 这一分钟区间内，当刻合计照度约 ' + format.format(dep.crossingLux) + ' lx。',
      'depletion-note'));
  } else if (dep.kind === 'before-start') {
    card.append(element('p',
      '加入既往用量后，' + current.label + ' 在展期进场前就已无余额：既往已用 ' +
      format.format(dep.prior) + ' lx·h，额度 ' + format.format(dep.limit) +
      ' lx·h，进场余额 ' + format.format(dep.startRemaining) +
      ' lx·h。请单独标明并提前撤下，或调整额度与既往用量后再核对。',
      'depletion-note'));
  } else {
    card.append(element('p',
      '整场展期（' + dep.dayCount + ' 天）逐分钟累计 ' + format.format(dep.periodDose) +
      ' lx·h，加上既往 ' + format.format(dep.prior) + ' lx·h，合计 ' +
      format.format(dep.finalTotal) + ' lx·h，未达到额度 ' + format.format(dep.limit) +
      ' lx·h；整场用不完，结束后余量 ' + format.format(dep.finalRemaining) + ' lx·h。',
      'depletion-note'));
  }

  card.append(element('p',
    '计量覆盖 ' + dep.litMinutes + ' 个亮灯分钟；黑场/停灯暂停 ' + dep.darkMinutes + ' 个分钟。',
    'depletion-stats'));
  return card;
}

export function showReport(container, summary, plan, rows, onDepletion) {
  const sourceName = new Map([['ambient', '环境光'], ...plan.lamps.map(lamp => [lamp.id, lamp.label])]);
  const screenName = new Map(plan.screens.map(screen => [screen.id, screen.label]));
  const opened = new Set([...container.querySelectorAll('details[open]')].map(node => node.dataset.work));
  container.replaceChildren();
  const flagged = rows.filter(row => row.reallocate).length;
  summary.textContent = flagged ? flagged + ' 件待处理' : '当前无超额展品';

  for (const row of rows) {
    const details = element('details', undefined, 'report-entry');
    details.dataset.work = row.id;
    details.open = opened.has(row.id);
    const header = element('summary');
    const status = element('span', STATUS[row.status], 'status-pill');
    if (row.reallocate) status.classList.add('over');
    header.append(element('strong', row.label), status,
      metric('试灯照度', row.current?.lux ?? null, 'lx'),
      metric('草稿累计', row.current?.total ?? null, 'lx·h'),
      metric('剩余额度', row.current?.remaining ?? null, 'lx·h'));
    if (row.current?.depletion) header.append(summaryDepletion(row.current.depletion));
    details.append(header);

    if (row.current) {
      const { current, previous, delta } = row;
      const breakdown = current.sources.map(source => {
        const path = current.instant.find(entry => entry.id === source.id);
        const blocked = path?.screens.map(id => screenName.get(id)).join('、');
        const label = sourceName.get(source.id) + (blocked ? ' · ' + blocked : '');
        return [label, format.format(source.dose) + ' lx·h'];
      });
      const doses = [
        ['展期额度', format.format(current.limit) + ' lx·h'],
        ['已用额度', format.format(current.prior) + ' lx·h'],
        ['保存版累计', previous ? format.format(previous.total) + ' lx·h' : '—'],
        ['累计变化', delta === null ? '—' : (delta > 0 ? '+' : '') + format.format(delta) + ' lx·h'],
        ...breakdown
      ];
      const body = element('div', undefined, 'report-detail');
      body.append(depletionCard(current, onDepletion));
      body.append(listing('剂量与光路', doses), listing('分日计划剂量',
        current.daily.map(day => [day.date, format.format(day.dose) + ' lx·h'])));
      details.append(body);
    }
    container.append(details);
  }
  if (!rows.length) container.append(element('p', '将展品放到平面后可在此核对曝光。', 'empty'));
}
