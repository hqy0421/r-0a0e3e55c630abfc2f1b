import { bounded, fields, id, list, text, unique } from './field-values.js';

const edges = ['北墙','东墙','南墙','西墙'];

function rail(raw, room) {
  fields(raw,['id','wall','label','length','height','from','rating','margin'],'挂轨');
  if (!edges.includes(raw.wall)) throw new RangeError('请正确选择挂轨所在墙面。');
  const full = ['北墙','南墙'].includes(raw.wall) ? room.width : room.height;
  const start = bounded(raw.from,0,full-.25,'挂轨起点');
  const length = bounded(raw.length,.25,full-start,'挂轨长度');
  return {
    id:id(raw.id), wall:raw.wall, label:text(raw.label,60,'挂轨名称'),
    from:start, length, height:bounded(raw.height,.3,5,'挂轨高度'), rating:bounded(raw.rating,1,90,'挂轨额定质量'),
    margin:bounded(raw.margin,0,length / 4,'两端留边'),
  };
}

function art(raw, works, activeRails) {
  fields(raw,['id','rail','name','width','height','mass','anchor','drop','required','pack'],'挂装记录');
  const identity = id(raw.id);
  if (!works.has(identity)) throw new RangeError('挂装记录的展品已不在平面。');
  if (!activeRails.has(raw.rail)) throw new RangeError('挂装记录引用了未登记挂轨。');
  const width = bounded(raw.width,.06,4,'画框宽度');
  const mass = bounded(raw.mass,.1,80,'展品含框质量');
  return {
    id:identity, rail:raw.rail, label: works.get(identity).label, name:text(raw.name,48,'挂牌名'),
    width,height:bounded(raw.height,.08,4.5,'画框高度'),mass,
    anchor:bounded(raw.anchor,0,activeRails.get(raw.rail).length,'挂钩位置'),
    drop:bounded(raw.drop,0,1.7,'下挂高度'),
    required:bounded(raw.required,-1,4.7,'视线核对参考高度'),
    pack:text(raw.pack,70,'现场拆箱备注',true),
  };
}

function wallReport(rail, entries, settings) {
  let total = 0;
  const rows = entries.map(item => {
    const start = item.anchor - item.width / 2;
    const end = item.anchor + item.width / 2;
    const top = rail.height - item.drop;
    const bottom = top - item.height;
    const middle = top - item.height / 2;
    const flags = [];
    if (start < rail.margin - 1e-9 || end > rail.length - rail.margin + 1e-9) flags.push('画框超过可用挂轨范围');
    if (bottom < settings.floorGap - 1e-9) flags.push('框底离地不足');
    if (item.required >= 0 && Math.abs(item.required-middle) > settings.eyeTolerance + 1e-9) flags.push('画面中心不在指定视线范围');
    total += item.mass;
    return { ...item,start,end,top,bottom,middle,flags };
  }).sort((a,b) => a.start-b.start || a.id.localeCompare(b.id));
  const conflicts = [];
  for (let i=0;i<rows.length;i++) {
    for (let j=i+1;j<rows.length;j++) {
      const first=rows[i], second=rows[j];
      const space=second.start-first.end;
      if (space + 1e-9 >= settings.frameGap) continue;
      if (second.top <= first.bottom || first.top <= second.bottom) continue;
      first.flags.push(second.name + ' 间距不足');
      second.flags.push(first.name + ' 间距不足');
      conflicts.push({ left:first.id,right:second.id,gap:space });
    }
  }
  const exceeded = total > rail.rating + 1e-9;
  if (exceeded) for (const row of rows) row.flags.push('此轨合计超过额定质量');
  return { ...rail, total, exceeded, conflicts, rows };
}

export function hangingPlan(plan, raw) {
  fields(raw,['title','rails','works','settings'],'挂装工单');
  fields(raw.settings,['eyeTolerance','frameGap','floorGap'],'挂装核对条件');
  const settings = {
    eyeTolerance:bounded(raw.settings.eyeTolerance,0,.8,'视线高度允许差'),
    frameGap:bounded(raw.settings.frameGap,0,1.1,'最小框间距'),
    floorGap:bounded(raw.settings.floorGap,.05,2,'框底离地最小值'),
  };
  const works = new Map(plan.works.map(row => [row.id,row]));
  const railIndex = unique(list(raw.rails,24,'挂轨').map(row => rail(row,plan.room)),'挂轨');
  const present = unique(list(raw.works,40,'挂装记录').map(row => art(row,works,railIndex)),'展品挂装');
  const layout = [...railIndex.values()].map(row => wallReport(row,[...present.values()].filter(item => item.rail===row.id),settings));
  const count = layout.map(item => item.rows.filter(row => row.flags.length).length).reduce((a,b) => a+b,0);
  return { title:text(raw.title,72,'挂装工单名称'), settings, layout, works:present.size, risk:count,
    pending:plan.works.filter(work => !present.has(work.id)).map(({id,label})=>({id,label})) };
}

export function seedHanging(plan) {
  const rail = { id:'rail-a',wall:'北墙',label:'北墙主轨',length:Math.min(7,plan.room.width - .4),height:2.3,
    from:.2,rating:45,margin:.15 };
  const works = plan.works.slice(0,8).map((row,index) => ({
    id:row.id, rail:rail.id, name:row.label, width:.48,height:.63,mass:2.5,
    anchor:rail.length*(index+1)/(Math.min(plan.works.length,8)+1),drop:.25,required:1.5,pack:'',
  }));
  return { title:plan.title + '挂装工单', rails:[rail], works, settings:{eyeTolerance:.3,frameGap:.12,floorGap:.25} };
}
