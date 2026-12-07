import { AMBIENT, programDates, programWeek } from '../calendar/week.js';
import { lightPath } from '../optics/beams.js';

// 与核对口径一致的临界浮点容差（见 README「计算口径」）。
const EPSILON = 1e-7;
const MINUTES_PER_DAY = 1440;

export const DEPLETION_KIND = Object.freeze({
  // 加入既往用量后，展期起日 00:00 前余额已为零。
  BEFORE_START: 'before-start',
  // 展期内某一分钟区间首次把累计用量推到额度（含）以上。
  EXHAUSTED: 'exhausted',
  // 整个展期结束仍未用完，给出余量。
  REMAINING: 'remaining'
});

export function formatMinute(minute) {
  if (!Number.isInteger(minute) || minute < 0 || minute >= MINUTES_PER_DAY) return '';
  return String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
}

// 一件展品在当前计划下的各光源满亮照度（已乘遮光片透射率），
// 口径与 src/dose/exposure.js 的 evaluatePaths 完全一致。
export function depletionSources(plan, work) {
  const sources = [{ id: AMBIENT, fullLux: plan.ambient }];
  for (const lamp of plan.lamps) {
    const path = lightPath(lamp, work, plan.screens);
    if (path) sources.push({ id: lamp.id, fullLux: path.rawLux * path.transmission });
  }
  return sources;
}

// 把每周规则展开成 7 张「分钟 → 该分钟总照度」表。
// 规则是左闭右开分钟区间，分钟 t 代表 [t, t+1)；同一灯路同日规则
// 已由 normalizeRules 保证不重叠，因此直接累加即可。未被任何生效
// 规则覆盖的分钟照度为 0——黑场/停灯间隔里用量自然暂停。
export function minuteRateTables(plan, sources) {
  const week = programWeek(plan.rules);
  const rateById = new Map(sources.map(source => [source.id, source.fullLux]));
  return week.map(rules => {
    const rates = new Float64Array(MINUTES_PER_DAY);
    for (const rule of rules) {
      const fullLux = rateById.get(rule.target) ?? 0;
      if (fullLux === 0 || rule.level === 0) continue;
      const rate = fullLux * rule.level;
      for (let minute = rule.start; minute < rule.end && minute < MINUTES_PER_DAY; minute++) {
        rates[minute] += rate;
      }
    }
    return rates;
  });
}

/**
 * 计算一件展品的额度首次耗尽时刻。
 *
 * 逐分钟（而非按日平均值摊到 24 小时）累计：每分钟剂量 = 当刻各光源
 * 照度之和 / 60 lx·h。停灯间隔（含夜间无规则时段）照度为 0，不产生
 * 用量，因此耗尽时刻只会落在真正亮灯的分钟区间内。
 *
 * 返回的 minute 是首次越限所在分钟区间的起点（HH:MM），与试灯时钟
 * 的 minutes 口径一致：把它传给 /api/preview 的 {date, minute}，平面
 * 画出的正是耗尽当刻的灯位与光路。
 */
export function depletionForWork(plan, work) {
  const limit = work.limit;
  const prior = work.prior;
  const startRemaining = limit - prior;
  const beforeStart = prior >= limit;
  const days = programDates(plan.period);
  const sources = depletionSources(plan, work);
  const tables = minuteRateTables(plan, sources);

  const result = {
    kind: DEPLETION_KIND.REMAINING,
    exhausted: false,
    beforeStart,
    id: work.id,
    label: work.label,
    limit,
    prior,
    startRemaining,
    // 首次耗尽的墙钟时刻（仅 kind === 'exhausted'）。
    date: null,
    minute: null,
    time: null,
    text: null,
    clock: null,
    // 越限分钟内的线性插值位置（分钟，含小数）与该分钟照度，供精细展示。
    exactMinuteOfDay: null,
    slotFraction: null,
    crossingLux: null,
    // 整场逐分钟累计结果（进场前已无余额时同样给出展期用量供核对）。
    dayCount: days.length,
    periodDose: 0,
    finalTotal: prior,
    finalRemaining: startRemaining,
    remaining: startRemaining,
    litMinutes: 0,
    darkMinutes: days.length * MINUTES_PER_DAY,
    crossing: null
  };

  let used = prior;
  let litMinutes = 0;
  let crossing = null;

  for (const day of days) {
    const rates = tables[day.weekday] ?? new Float64Array(MINUTES_PER_DAY);
    for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
      const lux = rates[minute];
      if (lux > 0) litMinutes += 1;
      const before = used;
      used += lux / 60; // 一个分钟区间等于 1/60 小时

      // 既往用量已占满额度时单独归类，不再把展期内的第一分钟算作耗尽时刻。
      if (!beforeStart && !crossing && used >= limit - EPSILON) {
        const slotDose = lux / 60;
        const deficit = limit - before;
        const fraction = slotDose > EPSILON
          ? Math.min(1, Math.max(0, deficit / slotDose))
          : 1;
        crossing = {
          date: day.date,
          minute,
          lux,
          fraction,
          exactMinuteOfDay: minute + fraction,
          usedAfter: used
        };
      }
    }
  }

  result.periodDose = used - prior;
  result.finalTotal = used;
  result.finalRemaining = limit - used;
  result.remaining = result.finalRemaining;
  result.litMinutes = litMinutes;
  result.darkMinutes = days.length * MINUTES_PER_DAY - litMinutes;

  if (beforeStart) {
    result.kind = DEPLETION_KIND.BEFORE_START;
  } else if (crossing) {
    result.kind = DEPLETION_KIND.EXHAUSTED;
    result.exhausted = true;
    result.date = crossing.date;
    result.minute = crossing.minute;
    result.time = formatMinute(crossing.minute);
    result.text = crossing.date + ' ' + result.time;
    result.clock = { date: crossing.date, minute: crossing.minute };
    result.exactMinuteOfDay = crossing.exactMinuteOfDay;
    result.slotFraction = crossing.fraction;
    result.crossingLux = crossing.lux;
    result.crossing = { ...crossing, time: result.time, text: result.text };
  }

  return result;
}

export function depletionForPlan(plan) {
  return plan.works.map(work => depletionForWork(plan, work));
}
