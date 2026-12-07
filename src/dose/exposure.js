import { AMBIENT, hoursBySource, levelsAt, programDates, programWeek } from '../calendar/week.js';
import { lightPath } from '../optics/beams.js';
import { depletionForWork } from './depletion.js';

function evaluatePaths(plan, work) {
  const sources = [{ id: AMBIENT, rawLux: plan.ambient, transmission: 1, screens: [] }];
  for (const lamp of plan.lamps) {
    const path = lightPath(lamp, work, plan.screens);
    if (path) sources.push({ id: lamp.id, ...path });
  }
  return sources;
}

export function evaluateDose(plan, clock) {
  const week = programWeek(plan.rules);
  const levels = clock ? levelsAt(week, clock.date, clock.minute) : null;
  const days = programDates(plan.period).map(day => ({
    date: day.date,
    hours: hoursBySource(week[day.weekday])
  }));

  return plan.works.map(work => {
    const paths = evaluatePaths(plan, work).map(path => ({
      ...path, fullLux: path.rawLux * path.transmission
    }));
    const totals = new Map(paths.map(path => [path.id, 0]));
    const daily = days.map(day => {
      let dose = 0;
      for (const path of paths) {
        const contribution = path.fullLux * (day.hours.get(path.id) ?? 0);
        dose += contribution;
        totals.set(path.id, totals.get(path.id) + contribution);
      }
      return { date: day.date, dose };
    });
    const planned = daily.reduce((sum, day) => sum + day.dose, 0);
    const total = work.prior + planned;
    const instant = levels ? paths.map(path => ({
      ...path,
      level: levels.get(path.id) ?? 0,
      lux: path.fullLux * (levels.get(path.id) ?? 0)
    })) : [];
    return {
      id: work.id, label: work.label, prior: work.prior, limit: work.limit,
      planned, total, remaining: work.limit - total, daily,
      sources: Array.from(totals, ([id, dose]) => ({ id, dose })),
      instant,
      lux: instant.reduce((sum, path) => sum + path.lux, 0),
      depletion: depletionForWork(plan, work)
    };
  });
}
