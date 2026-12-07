import { AMBIENT, levelsAt, programWeek, validateClock } from '../calendar/week.js';
import { bounded, fields, point } from '../plan/field-values.js';
import { lightPath } from './beams.js';

function round(value) {
  return Math.round(value * 1000) / 1000;
}

function surfaceValue(plan, levels, sampled) {
  const entries = [];
  const ambient = plan.ambient * (levels.get(AMBIENT) ?? 0);
  if (ambient) entries.push({ name:'展厅环境光', id:AMBIENT, lux:ambient, screens:[] });
  for (const lamp of plan.lamps) {
    const level = levels.get(lamp.id);
    if (!level) continue;
    const path = lightPath(lamp, sampled, plan.screens);
    if (!path) continue;
    const amount = path.rawLux * path.transmission * level;
    if (!amount) continue;
    entries.push({ name:lamp.label, id:lamp.id, lux:amount, screens:path.screens });
  }
  const lux = entries.reduce((sum, row) => sum + row.lux, 0);
  const dominant = entries.reduce((best,row) => !best || best.lux < row.lux ? row : best, null);
  return { ...sampled, lux:round(lux), sources:entries.map(row => ({ ...row, lux:round(row.lux) })),
    dominant:dominant?.id ?? null };
}

export function groundSample(plan, raw) {
  fields(raw, ['date','minute','x','y'], '照度核对点');
  validateClock(raw.date,raw.minute);
  const levels = levelsAt(programWeek(plan.rules),raw.date,raw.minute);
  return surfaceValue(plan,levels,point({x:raw.x,y:raw.y},plan.room,'展示点'));
}

function gridConfig(room, step) {
  const columns = Math.ceil(room.width / step), rows = Math.ceil(room.height / step);
  if (rows * columns > 3600) throw new RangeError('取样格超出 3600 个。请调大全局格宽。');
  return { columns, rows, dx:room.width / columns, dy:room.height / rows };
}

export function lightMap(plan, raw) {
  fields(raw, ['date','minute','step','upper'], '照度查看');
  validateClock(raw.date,raw.minute);
  const step = bounded(raw.step,.15,6,'网格宽度');
  const upper = bounded(raw.upper,1,10000,'关注阈值');
  const grid = gridConfig(plan.room,step);
  const levels = levelsAt(programWeek(plan.rules),raw.date,raw.minute);
  const cells = [];
  let min = Infinity, max = 0, sum = 0, over = 0;
  const coverage = {};
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.columns; col++) {
      const x = (col+.5)*grid.dx, y = (row+.5)*grid.dy;
      const sampled = surfaceValue(plan,levels,{x,y});
      const lux = sampled.lux, above = lux >= upper;
      min = Math.min(min,lux);
      max = Math.max(max,lux);
      sum += lux;
      over += Number(above);
      const source = sampled.dominant;
      if (source) coverage[source] = (coverage[source] ?? 0) + 1;
      cells.push({ col,row,lux,above,dominant:source });
    }
  }
  return {
    ...grid, room:plan.room, cells, upper, date:raw.date, minute:raw.minute, levels:[...levels],
    stats:{ min,max,mean:round(sum / cells.length),over,count:cells.length },
    coverage:Object.entries(coverage).map(([id,count]) => ({id,count})),
  };
}
