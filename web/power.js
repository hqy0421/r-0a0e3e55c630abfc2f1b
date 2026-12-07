import { banner,button,call,card,clock,el,fix,formField,group,metric,table } from './field-controls.js';
import { energyPlot } from './field-plots.js';

export function powerDesk(root,plan,data,context) {
  const known=new Map([['ambient','环境光'],...plan.lamps.map(row=>[row.id,row.label])]);
  const settled=new Map(data.supplies.map(row=>[row.id,row]));
  const off=Array.from(settled.keys()).filter(id=>!known.has(id));
  const added=Array.from(known.keys()).filter(id=>!settled.has(id));
  const supply=[...known].map(([id])=>settled.get(id)??{id,full:0,idle:0,fixed:false});
  data.supplies=supply;
  const rows=supply.map(row=>[
    known.get(row.id),formField(row,'full',row.id+' 满亮瓦数',{inline:true,type:'number',step:.1,min:0,max:10000}),
    formField(row,'idle',row.id+' 待机瓦数',{inline:true,type:'number',step:.1,min:0,max:10000}),
    formField(row,'fixed',row.id+' 点亮按固定功率',{inline:true,type:'checkbox'}),
  ]);
  const pane=card('灯路用电参数',group(formField(data,'label','估算名称'),formField(data,'price','每千瓦时 元',{type:'number',step:.01,min:0,max:20}),
    formField(data,'standbyHours','每个展期待机窗口 h',{type:'number',step:.5,min:0,max:24})),
    table(['灯路','满亮 W','待机 W','点亮时功率固定'],rows),el('p','点亮时长来自现有时段。未勾选固定功率时用亮度折算额定瓦数。'));
  if(off.length||added.length)pane.append(el('p',
    '已按当前平面调整工单端子。新灯路请补瓦数：'+(added.map(id=>known.get(id)).join('、')||'无')+'；移出 '+off.length+' 路。'));
  const circuit = { amps:10, voltage:220, headroom:.8 };
  const display = el('div');
  const warning = el('p',null,{role:'status'});
  const compare = button('核对点亮负载',async()=>{
    compare.disabled=true;
    const query={revision:context.selection.version,plan,data,circuit};
    try {
      const {view}=await call('/api/field/power/circuits','POST',query);
      if(!context.alive())return;
      const rows=view.rows.map(row=>[row.date,clock(row.minute),fix(row.peak),fix(row.ratedAmps),fix(row.margin)]);
      display.replaceChildren(group(metric('标称容量 × 使用比例',fix(view.capacity)+' W'),metric('估值超出日期',view.over)),
        table(['日期','评估时刻','点亮峰值 W','折算电流 A','剩余容量 W'],rows));
      banner(warning,'仅用登记照明功率核对计划负载；现场应按回路实际测量。');
    }catch(error){if(context.alive())banner(warning,error.message,true);}
    finally{compare.disabled=false;}
  });
  const checks=group(
    formField(circuit,'amps','额定电流 A',{type:'number',min:1,max:80,step:.5}),
    formField(circuit,'voltage','标称电压 V',{type:'number',min:100,max:260,step:1}),
    formField(circuit,'headroom','使用比例',{type:'number',min:.35,max:1,step:.05}),compare);
  root.append(pane,card('照明回路负载初核',checks,warning,display));
  return {
    get:()=>data,
    render(view) {
      const stats=group(metric('展期总电量',fix(view.kwh)+' kWh'),metric('估算费用',fix(view.amount,2)+' 元'),
        metric('点亮功率峰值',fix(view.peak.watt)+' W'),metric('第一次峰值',view.peak.date?view.peak.date+' '+clock(view.peak.minute):'无'));
      const daily=table(['日期','运行 kWh','待机 kWh','总量 kWh','估价 元','点亮峰值 W','峰值时刻'],view.days.map(row=>[
        row.date,fix(row.lit),fix(row.standby),fix(row.kwh),fix(row.estimatedCost,2),fix(row.peak.watt),clock(row.peak.minute),
      ]));
      const devices=table(['端子','点亮小时','运行 kWh','待机 kWh','额定功率 W'],view.sources.map(row=>[
        row.label,fix(row.lit),fix(row.kwh),fix(row.idleKwh),fix(row.full),
      ]));
      return card('照明负载和耗电估算',stats,energyPlot(view),daily,devices);
    },
  };
}
