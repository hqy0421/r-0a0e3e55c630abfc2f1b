import { button,card,clock,el,fix,formField,group,metric,minutes,newId,table } from './field-controls.js';

const roles=['开场','闭场','巡场','搬运'].map(item=>[item,item]);

export function rosterDesk(root,plan,data) {
  const grid=el('div');
  function hour(row,key,label) {
    const shown=el('input',null,{type:'text','aria-label':label,placeholder:'09:00',maxlength:5});
    shown.value=clock(row[key]);
    shown.addEventListener('input',()=>{ row[key]=minutes(shown.value); });
    return shown;
  }
  function repaint() {
    const rows=data.shifts.map(row=>[
      row.id,formField(row,'date',row.id+' 日期',{type:'date',inline:true}),
      formField(row,'type',row.id+' 职责',{choices:roles,inline:true}),
      hour(row,'start',row.id+' 开始时间'),hour(row,'end',row.id+' 结束时间'),
      formField(row,'person',row.id+' 值班人员',{inline:true,limit:50}),formField(row,'area',row.id+' 岗位',{inline:true,limit:40}),
      formField(row,'focus',row.id+' 交班检查',{inline:true,limit:115}),
      button('删除 '+row.id,()=>{data.shifts.splice(data.shifts.indexOf(row),1);repaint();}),
    ]);
    grid.replaceChildren(table(['编号','日期','职责','开始','结束','标记人','岗位','交班检查','调整'],rows));
  }
  const create=button('添加值班',()=> {
    if(data.shifts.length>=92)return;
    data.shifts.push({id:newId('duty-',data.shifts),date:plan.period.start,type:'巡场',start:600,end:660,person:'',area:'',focus:''});
    repaint();
  });
  root.append(card('值守日期与人员',group(formField(data,'name','排班名称'),create),grid));
  repaint();
  return {
    get:()=>data,
    render(view) {
      const counts=group(metric('展期内班次',view.shifts.filter(row=>row.active).length),
        metric('人员重叠',view.overlaps.length),metric('排班覆盖日',view.days.filter(row=>row.entries).length));
      return card('值守覆盖与重叠',counts,
        table(['日期','起止','岗位','班次','人员','是否在展期','当班灯路数'],view.shifts.map(row=>[
          row.date,row.from+'–'+row.to,row.area,row.type,row.person,row.active?'展期内':'展期外',row.related.length,
        ])),
        table(['日期','人员','重叠自','至','冲突班次'],view.overlaps.map(row=>[
          row.date,row.person,row.from,row.to,row.first+' / '+row.second,
        ]),'没有同一人员的重叠班次。'),
        table(['日期','值守人数次','人工小时','计划是否有人工灯','涉及岗位'],view.days.map(row=>[
          row.date,row.entries,fix(row.hours),row.opened?'有':'无',row.sections.join('、')||'—',
        ])));
    },
  };
}
