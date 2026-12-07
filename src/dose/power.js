import { AMBIENT, programDates, programWeek } from '../calendar/week.js';
import { bounded, fields, list, text, unique } from '../plan/field-values.js';

export function ratedInputs(plan) {
  return {
    label:plan.title + '用电估算', price:0.75, standbyHours:24,
    supplies:[{ id:AMBIENT, full:28, idle:0, fixed:false },
      ...plan.lamps.map(row => ({ id:row.id, full:36, idle:2, fixed:false }))],
  };
}

function rating(raw, targets) {
  fields(raw,['id','full','idle','fixed'],'用电参数');
  if (!targets.has(raw.id)) throw new RangeError('用电参数只可关联当前灯路。');
  if (typeof raw.fixed !== 'boolean') throw new RangeError('请选择是否将点亮时的功率按满额估算。');
  const full = bounded(raw.full,0,10000,'额定瓦数');
  return { id:raw.id, full, idle:bounded(raw.idle,0,full,'待机瓦数'), fixed:raw.fixed };
}

function running(schedule,supply) {
  let hours = 0;
  let wattHours = 0;
  const clips = [];
  for (const window of schedule) {
    if (window.target !== supply.id || window.level <= 0) continue;
    const period = (window.end-window.start)/60;
    const power = supply.fixed ? supply.full : supply.idle+(supply.full-supply.idle)*window.level;
    hours += period;
    wattHours += power*period;
    clips.push({ start:window.start,end:window.end,watts:power });
  }
  return { hours,wattHours,clips };
}

function spike(dayRows) {
  const marks = new Map();
  for (const row of dayRows) for (const window of row.clips) {
    marks.set(window.start,(marks.get(window.start)??0)+window.extra);
    marks.set(window.end,(marks.get(window.end)??0)-window.extra);
  }
  let running=0,max=0,time=null;
  for (const minute of [...marks.keys()].sort((a,b)=>a-b)) {
    running += marks.get(minute);
    if (running>max) { max=running; time=minute; }
  }
  return { watt:max,minute:time };
}

export function energyForecast(plan, raw) {
  fields(raw,['label','price','standbyHours','supplies'],'照明用电估算');
  const standby = bounded(raw.standbyHours,0,24,'每日待机小时');
  const price = bounded(raw.price,0,20,'每千瓦时估价');
  const targets = new Map([[AMBIENT,'环境光'], ...plan.lamps.map(row=>[row.id,row.label])]);
  const input = unique(list(raw.supplies,targets.size,'用电参数').map(row=>rating(row,targets)),'灯路');
  if (input.size!==targets.size) throw new RangeError('每条灯路都需要一份用电参数。');
  const week = programWeek(plan.rules);
  const totals = new Map([...input].map(([id,supply])=>[id,{ ...supply,label:targets.get(id),lit:0,kwh:0,idleKwh:0 }]));
  const days = programDates(plan.period).map(day=>{
    const rows=[];
    let lit=0,idleKw=0;
    for (const supply of input.values()) {
      const measured = running(week[day.weekday],supply);
      const idleKwh = supply.idle * Math.max(0,standby-measured.hours)/1000;
      const kwh = measured.wattHours/1000;
      const row = { id:supply.id, hours:measured.hours, kwh, idleKwh,
        clips:measured.clips.map(clip=>({ ...clip,extra:clip.watts })) };
      const base=totals.get(supply.id);
      base.lit+=row.hours; base.kwh+=row.kwh; base.idleKwh+=row.idleKwh;
      lit+=kwh; idleKw+=idleKwh; rows.push(row);
    }
    return { date:day.date, lit, standby:idleKw, kwh:lit+idleKw, estimatedCost:price*(lit+idleKw), peak:spike(rows),
      sources:rows.map(({clips,...row})=>row) };
  });
  const kwh = days.reduce((sum,item)=>sum+item.kwh,0);
  const peak = days.reduce((best,item)=>item.peak.watt>best.watt ? { date:item.date,...item.peak } : best,{date:null,watt:0,minute:null});
  return { title:text(raw.label,75,'用电工单名称'),days, sources:[...totals.values()], peak, kwh, amount:kwh*price, price, standby };
}

export function powerCircuits(forecast,raw) {
  fields(raw,['amps','voltage','headroom'],'供电容量核对');
  const amps=bounded(raw.amps,1,80,'断路器额定电流');
  const voltage=bounded(raw.voltage,100,260,'标称电压');
  const headroom=bounded(raw.headroom,.35,1,'使用比例');
  const capacity=amps*voltage*headroom;
  const rows=forecast.days.map(day=>({
    date:day.date, peak:day.peak.watt, minute:day.peak.minute,
    margin:capacity-day.peak.watt, ratedAmps:day.peak.watt/voltage,
  }));
  return {capacity,headroom,amps,voltage,rows, over:rows.filter(row=>row.margin<0).length};
}
