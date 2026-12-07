export const DAY_MINUTES = 1440;
export const DAY_MS = 86_400_000;
export const MAX_DAYS = 120;
export const AMBIENT = 'ambient';

function fail(message) {
  throw new RangeError(message);
}

export function dayNumber(date) {
  if (typeof date !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(date)) {
    fail('日期须使用 2000–2099 年的 YYYY-MM-DD 格式');
  }
  const time = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) {
    fail('日期不存在');
  }
  return time / DAY_MS;
}

export function programDates(period) {
  const first = dayNumber(period?.start);
  const end = dayNumber(period?.end);
  if (end <= first || end - first > MAX_DAYS) {
    fail('展期至少一天，最多 120 天，结束日期不计入');
  }
  return Array.from({ length: end - first }, (_, offset) => {
    const day = new Date((first + offset) * DAY_MS);
    return { date: day.toISOString().slice(0, 10), weekday: day.getUTCDay() };
  });
}

export function validateClock(day, minute) {
  dayNumber(day);
  if (!Number.isInteger(minute) || minute < 0 || minute >= DAY_MINUTES) {
    fail('试灯时刻须为当天的 00:00–23:59');
  }
}

export function normalizeRules(rules, sourceIds) {
  if (!Array.isArray(rules) || rules.length > 500) fail('每份计划最多 500 条时段规则');
  const ids = new Set();
  const occupied = new Map();
  return rules.map(rule => {
    if (!rule || typeof rule.id !== 'string' || !/^[a-z0-9-]{1,30}$/.test(rule.id) || ids.has(rule.id)) {
      fail('时段规则编号缺失或重复');
    }
    ids.add(rule.id);
    const { id, target, days, start, end, level } = rule;
    if (!sourceIds.has(target)) fail('时段规则引用了不存在的灯路');
    if (!Array.isArray(days) || !days.length || days.some(day => !Number.isInteger(day) || day < 0 || day > 6)
        || new Set(days).size !== days.length) fail('时段须选择至少一个不重复的星期');
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > DAY_MINUTES || end <= start) {
      fail('时段须在同一天内且结束晚于开始');
    }
    if (!Number.isFinite(level) || level < 0 || level > 1) fail('亮度须在 0–100% 之间');
    for (const day of days) {
      const key = target + '/' + day;
      const windows = occupied.get(key) ?? [];
      if (windows.some(window => start < window.end && end > window.start)) {
        fail('同一灯路在同一天的时段不能重叠');
      }
      windows.push({ start, end });
      occupied.set(key, windows);
    }
    return { id, target, days: [...days].sort((a, b) => a - b), start, end, level };
  });
}

export function programWeek(rules) {
  const week = Array.from({ length: 7 }, () => []);
  for (const rule of rules) {
    for (const weekday of rule.days) week[weekday].push(rule);
  }
  return week;
}

export function levelsAt(week, date, minute) {
  validateClock(date, minute);
  const weekday = new Date(dayNumber(date) * DAY_MS).getUTCDay();
  return new Map(week[weekday]
    .filter(rule => rule.start <= minute && minute < rule.end)
    .map(rule => [rule.target, rule.level]));
}

export function hoursBySource(windows) {
  const hours = new Map();
  for (const { target, start, end, level } of windows) {
    hours.set(target, (hours.get(target) ?? 0) + (end - start) * level / 60);
  }
  return hours;
}
