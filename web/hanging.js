import { button,card,el,fix,formField,group,metric,newId,table } from './field-controls.js';
import { railPlot } from './field-plots.js';

const walls=['北墙','东墙','南墙','西墙'].map(value=>[value,value]);

export function hangingDesk(root,plan,data) {
  const rails=el('div'),works=el('div');
  const settings=group(formField(data,'title','挂装工单名称'),
    formField(data.settings,'eyeTolerance','视线容许差 m',{type:'number',step:.05,min:0,max:.8}),
    formField(data.settings,'frameGap','最小框间距 m',{type:'number',step:.01,min:0,max:1.1}),
    formField(data.settings,'floorGap','框底离地 m',{type:'number',step:.05,min:.05,max:2}));
  const numeric=(row,key,label,max)=>formField(row,key,label,{inline:true,type:'number',step:.01,min:key==='required'?-1:0,max});
  const simple=(row,key,label,limit)=>formField(row,key,label,{inline:true,limit});
  const workIndex=new Map(plan.works.map(row=>[row.id,row.label]));
  function all() {
    rails.replaceChildren(table(['编号','挂轨名称','墙面','沿墙起点 m','长度 m','离地 m','额定 kg','两端留边 m','操作'],
      data.rails.map(item=>[
        item.id,simple(item,'label',item.id+' 挂轨名称',60),
        formField(item,'wall',item.id+' 墙面',{inline:true,choices:walls}),
        numeric(item,'from',item.id+' 沿墙起点 m',60),numeric(item,'length',item.id+' 长度 m',60),
        numeric(item,'height',item.id+' 离地 m',5),numeric(item,'rating',item.id+' 额定 kg',90),
        numeric(item,'margin',item.id+' 端部留边 m',6),button('移除 '+item.id,()=>{
          if(data.works.some(row=>row.rail===item.id))return;
          data.rails.splice(data.rails.indexOf(item),1);all();
        }),
      ])));
    const active=data.rails.map(row=>[row.id,row.label||row.id]);
    works.replaceChildren(table(['图纸展品','挂牌名','归属挂轨','画框宽 m','画框高 m','质量 kg','挂钩沿轨 m',
      '下挂 m','参考眼高 m','拆箱备注','操作'],data.works.map(row=>[
      workIndex.get(row.id)??row.id,simple(row,'name',row.id+' 挂牌名',48),formField(row,'rail',row.id+' 归属挂轨',{inline:true,choices:active}),
      numeric(row,'width',row.id+' 画框宽',4),numeric(row,'height',row.id+' 画框高',4.5),numeric(row,'mass',row.id+' 含框质量',80),
      numeric(row,'anchor',row.id+' 挂钩距离',60),numeric(row,'drop',row.id+' 下挂高度',1.7),
      numeric(row,'required',row.id+' 参考眼高',4.7),simple(row,'pack',row.id+' 拆箱备注',70),
      button('移除 '+row.id,()=>{data.works.splice(data.works.indexOf(row),1);all();}),
    ])));
  }
  const add=button('新建挂轨',()=>{
    if(data.rails.length>=24)return;
    data.rails.push({id:newId('rail-',data.rails),label:'新挂轨',wall:'北墙',from:0,
      length:Math.min(5,plan.room.width),height:2.2,rating:35,margin:.1});
    all();
  });
  const incoming=button('加入未安排的展品',()=>{
    const left=plan.works.find(work=>!data.works.some(row=>row.id===work.id));
    if(!left||!data.rails.length)return;
    const rail=data.rails[0];
    data.works.push({id:left.id,name:left.label,rail:rail.id,width:.55,height:.71,mass:3,
      anchor:rail.length/2,drop:.15,required:1.6,pack:''});
    all();
  });
  root.append(card('挂装净距口径',settings),card('墙面挂轨',group(add),rails),card('展品挂装对应',group(incoming),works));
  all();
  return {
    get:()=>data,
    render(view) {
      const main=card('挂装校核',group(metric('已排展品',view.works),metric('需复核',view.risk),metric('未安排',view.pending.length)));
      for(const rail of view.layout) {
        const rows=rail.rows.map(row=>[row.label,row.name,fix(row.middle),fix(row.bottom),fix(row.mass),row.flags.join('、')||'可挂装']);
        main.append(card(rail.wall+' · '+rail.label,el('p','质量 '+fix(rail.total)+' / '+fix(rail.rating)+' kg'),
          railPlot(rail),table(['展品','挂牌','中心离地 m','框底离地 m','质量 kg','现场复核'],rows)));
      }
      if(view.pending.length)main.append(card('未安排',table(['编号','展品'],view.pending.map(row=>[row.id,row.label]))));
      return main;
    },
  };
}
