import { button,card,el,fix,formField,group,metric,select,table } from './field-controls.js';

const statuses=['全部','开展前已到限','展期内到限','余量偏低','充足'];

export function maintenanceDesk(root,plan,data) {
  const matrix=el('div');
  const lampNames=new Map(plan.lamps.map(row=>[row.id,row.label]));
  const difference=data.lamps.filter(row=>!lampNames.has(row.id));
  const current=el('p',null,{role:'status'});
  function draw() {
    const grid=data.lamps.map(row=>[
      lampNames.get(row.id)??row.id,
      formField(row,'last',row.id+' 上次保养',{inline:true,type:'date'}),
      formField(row,'meter',row.id+' 保养后运转小时',{inline:true,type:'number',min:0,max:100000,step:.1}),
      formField(row,'serviceEvery',row.id+' 保养间隔小时',{inline:true,type:'number',min:1,max:100000,step:.1}),
      formField(row,'location',row.id+' 设备位置',{inline:true,limit:60}),
      formField(row,'contact',row.id+' 负责人员',{inline:true,limit:48}),
      formField(row,'work',row.id+' 维护动作',{inline:true,limit:115}),
      formField(row,'certificate',row.id+' 记录凭证',{inline:true,limit:60}),
      button('移除 '+row.id,()=>{
        data.lamps.splice(data.lamps.indexOf(row),1);
        current.textContent='已从当前保养草稿中移除 '+row.id+'。';
        draw();
      }),
    ]);
    matrix.replaceChildren(table(['灯路','上次保养日','已运行 h','保养间隔 h','柜位','负责人','保养内容','登记凭证','操作'],grid));
    refreshChoices();
  }
  const choice=select([]);
  const add=button('登记该设备',()=>{
    const identity=choice.value;
    if(!identity||data.lamps.some(row=>row.id===identity))return;
    data.lamps.push({ id:identity,last:plan.period.start,meter:0,serviceEvery:700,
      location:'',contact:'',work:'检查灯壳、灯桥和散热通风',certificate:'' });
    current.textContent='在保养草稿加入 '+lampNames.get(identity)+'。';
    draw();
  });
  function refreshChoices() {
    const left=[...lampNames].filter(([id])=>!data.lamps.some(row=>row.id===id));
    choice.replaceChildren(...left.map(([id,name])=>el('option',name,{value:id})));
    add.disabled=!left.length;
  }
  const label=el('label','未登记灯具');
  label.append(choice);
  root.append(card('灯具保养登记',group(formField(data,'name','保养工单'),
    formField(data,'warning','余量预警 h',{type:'number',min:1,max:1000,step:1}),label,add),current,matrix));
  if(difference.length)root.append(el('p','工单中有当前平面已移除的灯路，请核对后移除旧记录。'));
  draw();
  refreshChoices();
  return {
    get:()=>data,
    render(view) {
      const display=el('div');
      const selector=select(statuses.map(item=>[item,item]));
      const holder=el('label','保养状态');
      holder.append(selector);
      function report() {
        const records=view.rows.filter(row=>selector.value==='全部'||selector.value===row.urgency).map(row=>[
          row.name,row.urgency,fix(row.meter),fix(row.expected),fix(row.remaining),row.usedDates,
          row.first&&row.lastUsed ? row.first+' 至 '+row.lastUsed : '本次未点亮',row.work,
        ]);
        display.replaceChildren(table(['灯具','判定','已运行 h','展期点亮 h','保养余量 h','点亮天数','使用日范围','保养动作'],records));
      }
      selector.addEventListener('change',report);
      report();
      const stats=group(metric('已核灯具',view.rows.length),metric('需要保养',view.needs),metric('余量少',view.soon),metric('未登记',view.uncovered.length));
      return card('灯具保养与排灯进度',stats,group(holder),display);
    },
  };
}
