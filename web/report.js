import { element } from './edit.js';

const STATUS = {
  'new-over': '新增超额', 'worse': '超额扩大', 'still-over': '仍需处理',
  'within': '额度内', 'resolved': '已回到额度内', 'removed': '已移出草稿'
};
const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

function metric(label, value, unit) {
  const node = element('span');
  node.append(element('small', label), value === null ? '—' : format.format(value) + ' ' + unit);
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

export function showReport(container, summary, plan, rows) {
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
      body.append(listing('剂量与光路', doses), listing('分日计划剂量',
        current.daily.map(day => [day.date, format.format(day.dose) + ' lx·h'])));
      details.append(body);
    }
    container.append(details);
  }
  if (!rows.length) container.append(element('p', '将展品放到平面后可在此核对曝光。', 'empty'));
}
