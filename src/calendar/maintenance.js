import { dayNumber, programDates, programWeek } from '../calendar/week.js';
import { bounded, fields, id, list, text, unique } from '../plan/field-values.js';

export function serviceDefaults(plan) {
  return {
    name:plan.title+'灯具保养单', warning:40,
    lamps:plan.lamps.map(row=>({
      id:row.id, contact:'', work:'擦拭灯壳并固定支架', last:plan.period.start,
      meter:0, serviceEvery:700, certificate:'', location:'',
    })),
  };
}

function serviceLamp(raw,known,period) {
  fields(raw,['id','contact','work','last','meter','serviceEvery','certificate','location'],'保养登记');
  const key=id(raw.id);
  if(!known.has(key))throw new RangeError('当前平面找不到登记的灯具。');
  dayNumber(raw.last);
  if(raw.last>period.start)throw new RangeError('实际保养日期需早于或等于本次展期开始。');
  return {
    id:key,name:known.get(key).label,contact:text(raw.contact,48,'经手人',true),
    work:text(raw.work,115,'保养动作'),last:raw.last,
    meter:bounded(raw.meter,0,100000,'保养后已经运行的小时'),
    serviceEvery:bounded(raw.serviceEvery,1,100000,'预计保养间隔小时'),
    certificate:text(raw.certificate,60,'登记凭证',true),location:text(raw.location,60,'柜内位置',true),
  };
}

function operating(plan) {
  const rows=programDates(plan.period);
  const week=programWeek(plan.rules);
  const totals=new Map();
  for(const day of rows) {
    for(const rule of week[day.weekday]) {
      if(!rule.level)continue;
      const tally=totals.get(rule.target)??{ hours:0, days:new Set(), first:null, last:null };
      tally.hours+=(rule.end-rule.start)/60;
      tally.days.add(day.date);
      tally.first??=day.date;
      tally.last=day.date;
      totals.set(rule.target,tally);
    }
  }
  return totals;
}

export function serviceReport(plan,raw) {
  fields(raw,['name','warning','lamps'],'灯具保养单');
  const name=text(raw.name,72,'保养工单名称');
  const warning=bounded(raw.warning,1,1000,'保养预警剩余小时');
  const lamps=new Map(plan.lamps.map(row=>[row.id,row]));
  const inputs=unique(list(raw.lamps,40,'灯具').map(row=>serviceLamp(row,lamps,plan.period)),'灯具');
  const timings=operating(plan);
  const rows=[];
  for(const row of inputs.values()) {
    const actual=timings.get(row.id);
    const expected=actual?.hours??0;
    const used=row.meter+expected;
    const remaining=row.serviceEvery-used;
    rows.push({...row,expected,used,remaining,
      first:actual?.first??null,lastUsed:actual?.last??null,usedDates:actual?.days.size??0,
      urgency:row.meter>=row.serviceEvery?'开展前已到限':remaining<=0?'展期内到限':remaining<=warning?'余量偏低':'充足'});
  }
  rows.sort((a,b)=>a.remaining-b.remaining||a.id.localeCompare(b.id));
  return {title:name,warning,rows,uncovered:[...lamps.values()].filter(row=>!inputs.has(row.id)).map(row=>({id:row.id,name:row.label})),
    needs:rows.filter(row=>row.remaining<=0).length, soon:rows.filter(row=>row.remaining>0&&row.remaining<=warning).length };
}
