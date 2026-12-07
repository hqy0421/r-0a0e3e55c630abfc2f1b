export function fields(raw, names, label) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
      Object.keys(raw).length !== names.length || names.some(name => !Object.hasOwn(raw, name))) {
    throw new RangeError(label + '需要字段 ' + names.join('、'));
  }
  return raw;
}

export function list(raw, length, label) {
  if (!Array.isArray(raw) || raw.length > length) throw new RangeError(label + '最多 ' + length + ' 项。');
  return raw;
}

export function text(raw, maximum, label, optional = false) {
  if (typeof raw !== 'string' || raw.length > maximum || (/[\u0000-\u001f]/).test(raw) || !optional && !raw.trim()) {
    throw new RangeError(label + '应为最多 ' + maximum + ' 字的单行文字。');
  }
  return raw.trim();
}

export function bounded(raw, minimum, maximum, label, integer = false) {
  if (!Number.isFinite(raw) || raw < minimum || raw > maximum || (integer && !Number.isInteger(raw))) {
    throw new RangeError(label + '应在 ' + minimum + ' 到 ' + maximum + ' 之间' + (integer ? '，使用整数。' : '。'));
  }
  return raw;
}

export function id(raw, label = '编号') {
  if (typeof raw !== 'string' || !/^[a-z][a-z0-9-]{0,29}$/.test(raw)) {
    throw new RangeError(label + '需用小写字母开头，最多 30 个字母、数字或短横线。');
  }
  return raw;
}

export function unique(rows, name) {
  const booked = new Map();
  for (const row of rows) {
    if (booked.has(row.id)) throw new RangeError(name + ' ' + row.id + ' 重复。');
    booked.set(row.id, row);
  }
  return booked;
}

export function point(raw, room, label) {
  fields(raw, ['x','y'], label);
  return { x: bounded(raw.x, 0, room.width, label + '横坐标'), y: bounded(raw.y, 0, room.height, label + '纵坐标') };
}
