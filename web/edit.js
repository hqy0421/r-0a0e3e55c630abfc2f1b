const NAMES = { lamps: '灯位', works: '展品', screens: '遮光片' };
const DAYS = ['日', '一', '二', '三', '四', '五', '六'];
const MINUTES = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function minuteValue(value, endAllowed = false) {
  if (endAllowed && value === '24:00') return 1440;
  const match = MINUTES.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

function clockText(minute) {
  if (!Number.isFinite(minute)) return '';
  return String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
}

function control(container, label, type, name, value, options = {}) {
  const wrapper = element('label', label);
  const input = element('input');
  Object.assign(input, { name, type, value, required: true }, options);
  wrapper.append(input);
  container.append(wrapper);
  return input;
}

function option(value, label) {
  const node = element('option', label);
  node.value = value;
  return node;
}

function editorFields(group) {
  const position = [['横坐标（m）', 'x'], ['纵坐标（m）', 'y']];
  if (group === 'lamps') return [...position, ['朝向（°）', 'aim'], ['灯束宽角（°）', 'angle'], ['照射距离（m）', 'reach'], ['源端照度（lx）', 'lux']];
  if (group === 'works') return [...position, ['曝光额度（lx·h）', 'limit'], ['已用额度（lx·h）', 'prior']];
  return [
    ['端点 A 横坐标', 'ax'], ['端点 A 纵坐标', 'ay'], ['端点 B 横坐标', 'bx'], ['端点 B 纵坐标', 'by'],
    ['透射率（%）', 'percent']
  ];
}

export function findObject(plan, id) {
  for (const group of Object.keys(NAMES)) {
    const item = plan[group].find(candidate => candidate.id === id);
    if (item) return { group, item };
  }
  return null;
}

export function showObjectEditor(list, form, plan, selected, save, remove) {
  list.replaceChildren();
  form.replaceChildren();
  for (const [group, label] of Object.entries(NAMES)) {
    const block = element('optgroup');
    block.label = label;
    for (const item of plan[group]) block.append(option(item.id, item.label));
    if (block.children.length) list.append(block);
  }
  list.value = selected ?? '';
  list.disabled = !list.options.length;
  const found = findObject(plan, selected);
  form.onsubmit = null;
  if (!found) {
    form.append(element('p', '选择一个对象开始编辑。', 'empty'));
    return;
  }
  const { group, item } = found;
  const fields = element('div', undefined, 'fields');
  control(fields, '名称', 'text', 'label', item.label, { maxLength: 60 });
  const values = group === 'screens'
    ? { ax: item.a.x, ay: item.a.y, bx: item.b.x, by: item.b.y, percent: item.transmission * 100 }
    : item;
  const numeric = new Map();
  for (const [label, name] of editorFields(group)) {
    numeric.set(name, control(fields, label, 'number', name, values[name], { step: 'any' }));
  }
  const actions = element('div', undefined, 'row-buttons');
  const apply = element('button', '应用到草稿', 'primary');
  const drop = element('button', '移除对象');
  drop.type = 'button';
  drop.onclick = () => remove(group, item.id);
  actions.append(apply, drop);
  form.append(fields, actions);
  form.onsubmit = event => {
    event.preventDefault();
    const label = form.elements.label.value;
    const fields = Object.fromEntries([...numeric].map(([name, input]) => [name, input.valueAsNumber]));
    const next = group === 'screens'
      ? { label, a: { x: fields.ax, y: fields.ay }, b: { x: fields.bx, y: fields.by }, transmission: fields.percent / 100 }
      : { label, ...fields };
    save(group, { id: item.id, ...next });
  };
}

export function showRules(container, plan, update, remove) {
  container.replaceChildren();
  if (!plan.rules.length) container.append(element('p', '目前所有灯路关闭。', 'empty'));
  for (const rule of plan.rules) {
    const form = element('form', undefined, 'rule');
    form.dataset.rule = rule.id;
    const label = element('label', '灯路');
    const target = element('select');
    target.append(option('ambient', '环境光'), ...plan.lamps.map(lamp => option(lamp.id, lamp.label)));
    target.value = rule.target;
    label.append(target);
    form.append(label);

    const weekdays = element('fieldset', undefined, 'weekdays');
    weekdays.append(element('legend', '星期'));
    const choices = element('div');
    const checks = DAYS.map((day, index) => {
      const holder = element('label');
      const checkbox = element('input');
      checkbox.type = 'checkbox';
      checkbox.checked = rule.days.includes(index);
      holder.append(checkbox, day);
      choices.append(holder);
      return checkbox;
    });
    weekdays.append(choices);
    form.append(weekdays);

    const start = control(form, '开始', 'text', 'start', clockText(rule.start), { maxLength: 5, placeholder: 'hh:mm' });
    const end = control(form, '结束', 'text', 'end', clockText(rule.end), { maxLength: 5, placeholder: 'hh:mm' });
    const level = control(form, '亮度（%）', 'number', 'level', rule.level * 100, { min: 0, max: 100, step: 'any' });
    const apply = element('button', '应用');
    const drop = element('button', '移除');
    drop.type = 'button';
    drop.onclick = () => remove(rule.id);
    const actions = element('div', undefined, 'row-buttons');
    actions.append(apply, drop);
    form.append(actions);
    form.onsubmit = event => {
      event.preventDefault();
      const begin = minuteValue(start.value);
      const finish = minuteValue(end.value, true);
      const invalid = !Number.isFinite(begin) ? start : !Number.isFinite(finish) ? end : null;
      if (invalid) {
        invalid.setCustomValidity('请使用 24 小时制 hh:mm。');
        invalid.reportValidity();
        invalid.setCustomValidity('');
        return;
      }
      update({
        id: rule.id, target: target.value, start: begin,
        end: finish, level: level.valueAsNumber / 100,
        days: checks.flatMap((check, i) => check.checked ? [i] : [])
      });
    };
    container.append(form);
  }
}
