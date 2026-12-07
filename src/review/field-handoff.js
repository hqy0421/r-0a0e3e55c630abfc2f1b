import { evaluateDose } from '../dose/exposure.js';
import { AMBIENT, programDates } from '../calendar/week.js';

const captions={walk:'巡场净距',hanging:'展品挂装',duties:'场务值守',power:'用电估算',maintenance:'灯具保养'};

function origins(plan,dose) {
  const totals=new Map([[AMBIENT,{id:AMBIENT,name:'环境光',dose:0,works:0}],
    ...plan.lamps.map(row=>[row.id,{id:row.id,name:row.label,dose:0,works:0}])]);
  for(const work of dose)for(const source of work.sources){
    if(source.dose<=0)continue;
    const entry=totals.get(source.id);
    entry.dose+=source.dose;
    entry.works++;
  }
  return [...totals.values()].sort((a,b)=>b.dose-a.dose||a.id.localeCompare(b.id));
}

export function handoffOverview(project,docs,tools) {
  const rooms=Object.entries(captions).map(([category,title])=>{
    const item=docs.read(category);
    if(!item) return { category,title,recorded:false,status:'待建立' };
    const row={ category,title,recorded:true,version:item.version,sourceRevision:item.planRevision,updated:item.updated };
    if(item.planRevision!==project.revision)return {...row,status:'待按当前计划复核'};
    try {
      const checked=tools[category].compute(project.plan,item.data);
      const findings=category==='walk'?checked.blocked:category==='hanging'?checked.risk:
        category==='duties'?checked.overlaps.length:category==='maintenance'?checked.needs:null;
      return {...row,status:findings?'已有待处理项':'已核算',findings};
    } catch(error) {
      if(!(error instanceof RangeError))throw error;
      return {...row,status:'工单与平面不匹配',reason:error.message};
    }
  });
  const dose=evaluateDose(project.plan);
  const remaining=dose.sort((a,b)=>a.remaining-b.remaining||a.id.localeCompare(b.id));
  return {
    title:project.plan.title,revision:project.revision,period:project.plan.period,
    days:programDates(project.plan.period).length,workCount:dose.length,lines:project.plan.lamps.length,
    works:remaining.map(r=>({ id:r.id,label:r.label,total:r.total,prior:r.prior,limit:r.limit,remaining:r.remaining })),
    lighting:origins(project.plan,dose),rooms,
  };
}

export function escapeCsv(value) {
  let string=String(value??'');
  if(typeof value==='string' && /^\s*[=+\-@]/.test(value))string="'"+value;
  return '"'+string.replaceAll('"','""')+'"';
}

export function overviewCsv(view) {
  const rows=[['展览','照明版本','开始日期','截止日（不含）'],[
    view.title,view.revision,view.period.start,view.period.end,
  ],[],['工单','工单版本','使用计划版本','状态','待处理数','上次保存']];
  for(const item of view.rooms)rows.push([item.title,item.version,item.sourceRevision,item.status,item.findings,item.updated]);
  rows.push([],['展品编号','展品名称','既往用量 lx·h','总额度 lx·h','当前累计 lx·h','剩余额度 lx·h']);
  for(const work of view.works)rows.push([work.id,work.label,work.prior,work.limit,work.total,work.remaining]);
  return '\ufeff'+rows.map(row=>row.map(escapeCsv).join(',')).join('\r\n')+'\r\n';
}
