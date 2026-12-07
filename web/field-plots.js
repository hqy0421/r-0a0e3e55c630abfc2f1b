import { fix,plotTag as p } from './field-controls.js';

function svg(width,height,name) {
  return p('svg',{viewBox:[0,0,width,height].join(' '),role:'img','aria-label':name,class:'field-plot'});
}

export function routePlot(route) {
  const width=720,height=410;
  const ink='#4a705a';
  const graph=svg(width,height,'展厅巡场线路');
  const scale=Math.min((width-60)/route.room.width,(height-50)/route.room.height);
  const x=raw=>Math.round((25+scale*raw)*10)/10,y=raw=>Math.round((24+scale*raw)*10)/10;
  const drawnWidth=scale*route.room.width,drawnHeight=scale*route.room.height;
  graph.append(p('rect',{x:25,y:24,width:drawnWidth,height:drawnHeight,fill:'#edf0e3',stroke:'#adbaa2'}));
  function segment(pairA,pairB,stroke,slices) {
    const line=p('line',{x1:x(pairA.x),y1:y(pairA.y),x2:x(pairB.x),y2:y(pairB.y),stroke,'stroke-width':slices});
    graph.append(line);
    return line;
  }
  for(const fence of route.fences) {
    if(fence.a.x===fence.b.x&&fence.a.y===fence.b.y) {
      const marker=p('circle',{cx:x(fence.a.x),cy:y(fence.a.y),r:Math.max(3,fence.band*scale),fill:'#c5a28499'});
      marker.append(p('title',{},fence.name));
      graph.append(marker);
    } else segment(fence.a,fence.b,'#aa7c54',3).append(p('title',{},fence.name));
  }
  const known=new Map(route.stations.map(row=>[row.id,row]));
  for(const leg of route.legs) {
    const line=segment(known.get(leg.from),known.get(leg.to),leg.blockers.length?'#9a4a36':ink,3.3);
    const info=leg.blockers.length ? leg.blockers.map(item=>item.name).join('、') : '没有净距冲突';
    line.append(p('title',{},leg.length+'m · '+info));
  }
  route.stations.forEach((row,index)=>{
    const a=x(row.x),b=y(row.y);
    const entry=p('circle',{cx:a,cy:b,r:5,fill:index?'#36624d':'#976c42'});
    graph.append(entry,p('text',{x:a+7,y:b-9,fill:'#263e35'},(index+1)+' · '+row.name));
  });
  return graph;
}

export function railPlot(rail) {
  const width=700,height=270;
  const graph=svg(width,height,rail.label+'的挂装立面');
  const horizontal=(width-64)/rail.length;
  const vertical=(height-48)/Math.max(rail.height+.25,1);
  const x=raw=>32+Math.min(rail.length+.25,Math.max(-.25,raw))*horizontal;
  const y=raw=>height-22-Math.max(0,raw)*vertical;
  graph.append(p('rect',{x:32,y:17,width:width-64,height:height-38,fill:'#f0eee0'}));
  for(let i=0;i<=6;i++){
    const span=i*rail.length/6;
    graph.append(p('line',{x1:x(span),x2:x(span),y1:17,y2:height-22,stroke:'#d8ddcc'}),
      p('text',{x:x(span),y:height-5,'text-anchor':'middle',fill:'#6a7765'},fix(span,2)+'m'));
  }
  graph.append(p('line',{x1:x(0),x2:x(rail.length),y1:y(rail.height),y2:y(rail.height),stroke:'#25483b','stroke-width':4}));
  for(const row of rail.rows) {
    const hue=row.flags.length?'#a36b58':'#6a9473';
    const top=y(row.top),bottom=y(row.bottom);
    const left=x(row.start),right=x(row.end);
    graph.append(p('line',{x1:x(row.anchor),y1:y(rail.height),x2:x(row.anchor),y2:top,stroke:'#5c6458'}));
    const picture=p('rect',{x:left,y:top,width:Math.max(0,right-left),height:Math.max(0,bottom-top),
      rx:3,fill:hue,'fill-opacity':.36,stroke:hue,'stroke-width':2});
    picture.append(p('title',{},row.label+' · '+(row.flags.join('、')||'满足当前条件')));
    graph.append(picture);
    if(right-left>30)graph.append(p('text',{x:(left+right)/2,y:Math.min(top+18,bottom),'text-anchor':'middle'},row.name.slice(0,9)));
  }
  return graph;
}

export function energyPlot(model) {
  const width=720,height=250;
  const graph=svg(width,height,'每天照明耗电的运行与待机堆叠图');
  const max=Math.max(.02,...model.days.map(day=>day.kwh));
  const gap=(width-65)/model.days.length;
  const y=value=>height-31-value/max*(height-52);
  for(let i=0;i<=4;i++){
    const value=max*i/4;
    graph.append(p('line',{x1:47,x2:width-18,y1:y(value),y2:y(value),stroke:'#d0ddce'}),
      p('text',{x:39,y:y(value)+4,'text-anchor':'end',fill:'#456457'},fix(value,2)));
  }
  model.days.forEach((row,index)=>{
    const x=47+index*gap+gap*.14;
    for(const [top,base,color,name] of [[row.lit,0,'#61866d','点亮'],[row.kwh,row.lit,'#c5a46f','待机']]){
      const mark=p('rect',{x,y:y(top),width:gap*.72,height:y(base)-y(top),fill:color});
      mark.append(p('title',{},row.date+' · '+name+' '+fix(top-base)+' kWh'));
      graph.append(mark);
    }
    if(model.days.length<=8 || index%Math.ceil(model.days.length/8)===0) graph.append(p('text',{
      x:x+gap*.35,y:height-10,'text-anchor':'middle',fill:'#435c50'},row.date.slice(5)));
  });
  return graph;
}
