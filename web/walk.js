import { button,buttonStrip,card,el,fix,formField,group,metric,newId,table } from './field-controls.js';
import { routePlot } from './field-plots.js';

const kinds=['入口','主要通道','折返点','设备位'].map(item=>[item,item]);

export function walkDesk(root,plan,data) {
  const room=plan.room;
  const settings=group(formField(data,'caption','线路名称'),
    formField(data,'width','通行净宽 m',{type:'number',min:.35,max:3.6,step:.05}),
    formField(data,'pace','步行速度 m/s',{type:'number',min:.15,max:2,step:.05}));
  const points=el('div'),bars=el('div');
  const location=(row,key,label,max)=>formField(row,key,label,{inline:true,type:'number',min:0,max,step:.05});
  function tablePoints() {
    const rows=data.stations.map((row,index)=>[
      index+1,row.id,formField(row,'name','第 '+(index+1)+' 个位置名称',{inline:true,limit:48}),
      formField(row,'kind','第 '+(index+1)+' 个位置用途',{inline:true,choices:kinds}),
      location(row,'x','巡场点 '+row.id+' 横距 m',room.width),location(row,'y','巡场点 '+row.id+' 纵距 m',room.height),
      buttonStrip(row.id,index,data.stations,tablePoints),
    ]);
    points.replaceChildren(table(['顺序','代号','位置名称','用途','横距 m','纵距 m','调整'],rows));
  }
  function tableBars() {
    const rows=data.fences.map(row=>[
      row.id,formField(row,'name','围栏 '+row.id+' 名称',{inline:true,limit:48}),
      location(row.a,'x',row.id+' 端点 A 横距',room.width),location(row.a,'y',row.id+' 端点 A 纵距',room.height),
      location(row.b,'x',row.id+' 端点 B 横距',room.width),location(row.b,'y',row.id+' 端点 B 纵距',room.height),
      formField(row,'band',row.id+' 净距缓冲',{type:'number',inline:true,min:0,max:4,step:.05}),
      button('删除 '+row.id,()=>{data.fences.splice(data.fences.indexOf(row),1);tableBars();}),
    ]);
    bars.replaceChildren(table(['编号','名称','A 横距','A 纵距','B 横距','B 纵距','额外缓冲 m','调整'],rows,'还未登记临时围栏。'));
  }
  const mark=button('添加巡场点',()=>{
    if(data.stations.length>=22)return;
    const key=newId('spot-',data.stations);
    data.stations.push({id:key,name:'新巡场位',kind:'主要通道',x:room.width/2,y:room.height/2});
    tablePoints();
  });
  const obstruction=button('添加临时围栏',()=>{
    if(data.fences.length>=30)return;
    data.fences.push({ id:newId('fence-',data.fences),name:'临时围栏',band:.1,
      a:{x:.8,y:room.height/2},b:{x:1.8,y:room.height/2} });
    tableBars();
  });
  root.append(card('巡场线宽与速度',settings),
    card('按顺序经过的位置',group(mark),points),
    card('展厅围栏',el('p','展品挂点和遮光片沿用当前平面，可加临时围栏核对惯用路线。'),group(obstruction),bars));
  tablePoints();
  tableBars();
  return {
    get:()=>data,
    render(view) {
      const steps=view.legs.map(row=>[
        row.from,row.to,fix(row.length),fix(row.finish),row.blockers.map(item=>
          item.name+' '+fix(item.distance)+' m / 需 '+fix(item.required)+' m').join('；')||'通过',
      ]);
      return card('巡场路线核对',group(metric('全程',fix(view.meters)+' m'),
        metric('预计走完',fix(view.seconds)+' 秒'),metric('要避让的线段',view.blocked)),
        routePlot(view),table(['自','至','线段长 m','累计秒','净距核对'],steps));
    },
  };
}
