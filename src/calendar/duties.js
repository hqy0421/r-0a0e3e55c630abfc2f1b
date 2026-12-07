import { AMBIENT, dayNumber, programDates, programWeek } from './week.js';
import { bounded, fields, id, list, text, unique } from '../plan/field-values.js';

const roleTypes = ['开场','闭场','巡场','搬运'];

function shift(raw, roomPlan) {
  fields(raw,['id','date','type','start','end','person','area','focus'],'场务班次');
  dayNumber(raw.date);
  if (!roleTypes.includes(raw.type)) throw new RangeError('班次类型无法识别。');
  const start=bounded(raw.start,0,1439,'上岗分钟',true);
  return { id:id(raw.id), date:raw.date, type:raw.type, start,
    end:bounded(raw.end,start+1,1440,'交班分钟',true),
    person:text(raw.person,50,'值班人员'), area:text(raw.area,40,'岗位'),
    focus:text(raw.focus,115,'交班检查内容',true) };
}

export function rosterDefaults(plan) {
  const first = programDates(plan.period).at(0).date;
  return { name:plan.title + '值守安排', shifts:[
    { id:'entry-open', date:first, type:'开场', start:540, end:600, person:'李师傅', area:'入场口',focus:'核对通道及展签' },
    { id:'entry-watch',date:first,type:'巡场',start:660,end:780,person:'陈师傅',area:'主展墙',focus:'巡视遮光片周边' },
  ] };
}

function time(from) {
  return String(Math.floor(from/60)).padStart(2,'0') + ':' + String(from%60).padStart(2,'0');
}

export function reportShifts(plan, raw) {
  fields(raw,['name','shifts'],'值守排班');
  const listing = [...unique(list(raw.shifts,92,'值守记录').map(row=>shift(row,plan)),'值守记录').values()]
    .sort((a,b)=>a.date.localeCompare(b.date)||a.start-b.start||a.id.localeCompare(b.id));
  const dates = programDates(plan.period);
  const days = new Set(dates.map(row=>row.date));
  const week = programWeek(plan.rules);
  const results = [];
  const overlaps = [];
  const byPerson = new Map();
  for (const row of listing) {
    const active = days.has(row.date);
    const date = dates.find(item => item.date === row.date);
    const intervals = active ? week[date.weekday].filter(program => program.level && program.target !== AMBIENT) : [];
    const related = [...new Set(intervals.filter(rule=>row.start<rule.end && row.end>rule.start).map(rule=>rule.target))];
    const fellow = byPerson.get(row.person) ?? [];
    for (const old of fellow) {
      if (old.date !== row.date) continue;
      const from = Math.max(old.start,row.start), to = Math.min(old.end,row.end);
      if (from < to) overlaps.push({ first:old.id,second:row.id,person:row.person,date:row.date,from:time(from),to:time(to) });
    }
    fellow.push(row);
    byPerson.set(row.person,fellow);
    results.push({ ...row, active, from:time(row.start), to:time(row.end), related,
      minutes:row.end-row.start, weekday:date?.weekday ?? null });
  }
  const dayPlans = dates.map(day => {
    const shifts = results.filter(row=>row.date === day.date);
    return { date:day.date, weekday:day.weekday, entries:shifts.length,
      hours:shifts.reduce((sum,row)=>sum+row.minutes,0)/60,
      opened:week[day.weekday].some(row=>row.target!==AMBIENT && row.level),
      sections:[...new Set(shifts.map(row=>row.area))] };
  });
  return { title:text(raw.name,72,'值守安排名称'), days:dayPlans, shifts:results, overlaps };
}

function eventEscape(source) {
  return source.replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r/g,'').replace(/\n/g,'\\n');
}

function calendarDate(value, minute) {
  if (minute !== 1440) return value.replaceAll('-','') + 'T' + time(minute).replace(':','') + '00';
  const next = new Date((dayNumber(value)+1)*86_400_000);
  return next.toISOString().slice(0,10).replaceAll('-','') + 'T000000';
}

function foldLine(value) {
  const result = [];
  let current = '';
  for (const part of value) {
    if (Buffer.byteLength(current + part,'utf8') > 75) {
      result.push(current);
      current = ' ';
    }
    current += part;
  }
  if (current) result.push(current);
  return result.join('\r\n');
}

export function dutiesCalendar(report, now = new Date()) {
  const created = now.toISOString().replaceAll('-','').replaceAll(':','').replace(/[.]\d+Z$/,'Z');
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Lightdose//Local Exhibit Duty//ZH','CALSCALE:GREGORIAN',
    'X-WR-CALNAME:' + eventEscape(report.title)];
  for (const row of report.shifts) {
    if (!row.active) continue;
    lines.push('BEGIN:VEVENT','UID:' + row.id + '-' + row.date + '@lightdose.local','DTSTAMP:' + created,
      'DTSTART:' + calendarDate(row.date,row.start),'DTEND:' + calendarDate(row.date,row.end),
      'SUMMARY:' + eventEscape(row.type + ' · ' + row.person),'LOCATION:' + eventEscape(row.area),
      'DESCRIPTION:' + eventEscape(row.focus),'END:VEVENT');
  }
  lines.push('END:VCALENDAR','');
  return lines.map(foldLine).join('\r\n');
}
