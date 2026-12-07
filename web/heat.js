import { banner,button,call,caption,card,clock,el,fix,group,input,metric,minutes,table } from './field-controls.js';

function shade(lux,maximum) {
  const fraction=Math.min(1,lux/Math.max(1,maximum));
  return 'hsl(' + (48-35*fraction) + ' ' + (22+49*fraction) + '% ' + (92-39*fraction) + '%)';
}

function plots(canvas,plan,view,selected) {
  const context=canvas.getContext('2d');
  const width=canvas.width,height=canvas.height;
  const scale=Math.min((width-38)/view.room.width,(height-38)/view.room.height);
  const f={ x:19,y:19,w:view.room.width*scale,h:view.room.height*scale };
  context.clearRect(0,0,width,height);
  for(const entry of view.cells) {
    const left=f.x+entry.col*view.dx*scale,top=f.y+entry.row*view.dy*scale;
    context.fillStyle=shade(entry.lux,Math.max(view.stats.max,view.upper));
    context.fillRect(left,top,view.dx*scale+.25,view.dy*scale+.25);
    if(entry.above) {
      context.strokeStyle='#9d5a34';
      context.lineWidth=.55;
      context.strokeRect(left,top,view.dx*scale,view.dy*scale);
    }
  }
  context.strokeStyle='#5f7865';
  context.lineWidth=1.5;
  context.strokeRect(f.x,f.y,f.w,f.h);
  const x=value=>f.x+value*scale,y=value=>f.y+value*scale;
  for(const panel of plan.screens) {
    context.beginPath();
    context.moveTo(x(panel.a.x),y(panel.a.y));
    context.lineTo(x(panel.b.x),y(panel.b.y));
    context.strokeStyle='#536f6b';
    context.lineWidth=3;
    context.stroke();
  }
  for(const work of plan.works) {
    context.beginPath();
    context.arc(x(work.x),y(work.y),4,0,Math.PI*2);
    context.strokeStyle='#27443a';
    context.fillStyle='#eff3e3';
    context.fill();
    context.stroke();
    context.fillStyle='#273e32';
    context.fillText(work.label,x(work.x)+7,y(work.y)-5);
  }
  if(selected) {
    context.beginPath();
    context.arc(x(selected.x),y(selected.y),9,0,Math.PI*2);
    context.strokeStyle='#634495';
    context.lineWidth=2;
    context.stroke();
  }
  return { x:f.x,y:f.y,scale };
}

export async function heatRoom(root,context) {
  const { selection }=context;
  const date=input('date',context.clock.date||selection.plan.period.start,{required:''});
  const time=input('time',clock(context.clock.minute??720),{required:''});
  const step=input('number',.6,{min:.15,max:6,step:.05,required:''});
  const upper=input('number',70,{min:1,max:10000,step:1,required:''});
  const form=el('form');
  const draw=el('button','计算展厅照度',{class:'primary',type:'submit'});
  const chart=el('canvas',null,{width:825,height:500,'aria-label':'显示试灯时刻的馆内照度网格'});
  const details=el('div');
  const bannerRoom=el('div');
  const scaleLegend=el('div');
  function showLegend(view) {
    const maximum=Math.max(view.upper,view.stats.max);
    const values=[0,maximum/4,maximum/2,maximum*.75,maximum];
    const bars=values.map(amount=>{
      const sample=el('span',null,{'aria-hidden':'true'});
      sample.style.display='inline-block';
      sample.style.width='22px';
      sample.style.height='12px';
      sample.style.background=shade(amount,maximum);
      sample.style.border='1px solid #9aa489';
      const cell=el('span',fix(amount,1)+' lx');
      cell.prepend(sample,document.createTextNode(' '));
      return cell;
    });
    scaleLegend.replaceChildren(group(...bars));
  }
  const summary=el('div');
  const note=el('p',null,{role:'status'});
  const directX=input('number',0,{min:0,max:selection.plan.room.width,step:.05});
  const directY=input('number',0,{min:0,max:selection.plan.room.height,step:.05});
  const locate=button('核对指定位置',()=>readPoint(directX.valueAsNumber,directY.valueAsNumber));
  locate.disabled=true;
  let current, plot, token=0, pointToken=0;
  form.append(group(caption('试灯日期',date),caption('试灯分钟',time),caption('采样格宽 m',step),
    caption('关注下限 lx',upper),draw));
  root.replaceChildren(card('馆内照度分布',form,note,summary,chart,scaleLegend,bannerRoom),
    card('核对光线到达指定位置',group(caption('横坐标 m',directX),caption('纵坐标 m',directY),locate),details));
  function request(data) {
    return {revision:selection.version,plan:selection.plan,data};
  }
  async function readPoint(x,y) {
    if(!current || ![x,y].every(Number.isFinite) || x<0 || y<0 || x>current.room.width || y>current.room.height) {
      return banner(note,'请选择展厅内的坐标。',true);
    }
    const active=++pointToken;
    try {
      const {view}=await call('/api/field/point','POST',request({date:current.date,minute:current.minute,x,y}));
      if(pointToken!==active||!context.alive())return;
      plots(chart,selection.plan,current,view);
      directX.value=fix(view.x,2); directY.value=fix(view.y,2);
      const taps=view.sources.map(row=>[row.name,fix(row.lux),row.screens.join('、')||'未遇遮光片']);
      details.replaceChildren(group(metric('核对位置',fix(view.x,2)+', '+fix(view.y,2)+' m'),metric('即时照度',fix(view.lux)+' lx')),
        table(['光路','贡献 lx','经过的遮光片'],taps,'当前时刻没有光源到达该点。'));
    } catch(error) { if(pointToken===active&&context.alive())banner(note,error.message,true); }
  }
  chart.addEventListener('click',event=>{
    if(!plot||!current)return;
    const viewport=chart.getBoundingClientRect();
    const x=((event.clientX-viewport.left)*chart.width/viewport.width-plot.x)/plot.scale;
    const y=((event.clientY-viewport.top)*chart.height/viewport.height-plot.y)/plot.scale;
    readPoint(x,y);
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const version=++token;
    pointToken++;
    draw.disabled=true;
    const model={date:date.value,minute:minutes(time.value),step:step.valueAsNumber,upper:upper.valueAsNumber};
    try {
      const {view}=await call('/api/field/heat','POST',request(model));
      if(version!==token||!context.alive())return;
      current=view;
      plot=plots(chart,selection.plan,view);
      showLegend(view);
      details.replaceChildren();
      const s=view.stats;
      summary.replaceChildren(group(metric('格数',s.count),metric('格内最大 lx',fix(s.max)),metric('格内均值 lx',fix(s.mean)),
        metric('达到关注阈值',s.over+' / '+s.count)));
      const sources=new Map([['ambient','环境光'],...selection.plan.lamps.map(lamp=>[lamp.id,lamp.label])]);
      const counts=view.coverage.map(row=>[sources.get(row.id),row.count]);
      bannerRoom.replaceChildren(table(['主要照到该格的光源','取样位置数'],counts,'当前没有开启光路。'));
      locate.disabled=false;
      banner(note,'照度用于平面瞬时查看。框线标记达到关注阈值的格点。');
    } catch(error) { if(version===token&&context.alive())banner(note,error.message,true); }
    finally { draw.disabled=false; }
  });
  form.requestSubmit(draw);
}
