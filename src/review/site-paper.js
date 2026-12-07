function esc(value) {
  return String(value ?? '—').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
}

export function table(headers, rows) {
  function element(values, tag) {
    return '<tr>' + values.map(value => '<' + tag + '>' + esc(value) + '</' + tag + '>').join('') + '</tr>';
  }
  return '<table><thead>' + element(headers,'th') + '</thead><tbody>' + rows.map(row=>element(row,'td')).join('') + '</tbody></table>';
}

function html(title, body) {
  const style = 'body{margin:13mm;font:11pt system-ui;color:#29413a}h1{font-size:21pt}h2{font-size:14pt}table{' +
    'width:100%;border-collapse:collapse;margin:8px 0 14px}th,td{border:1px solid #708479;padding:5px 8px;text-align:left}' +
    'th{background:#e9eeeb}tr{break-inside:avoid}thead{display:table-header-group}.line{border-bottom:1px solid;padding-bottom:8px}' +
    '@media print{body{margin:0}}svg{width:min(100%,780px);height:auto}text{font:12px system-ui}';
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>' + esc(title) + '</title><style>' + style +
    '</style><body><h1>' + esc(title) + '</h1>' + body + '</body></html>';
}

function fix(value) {
  return value == null ? '—' : Number(value.toFixed(3));
}

function clock(minute) {
  if (minute == null) return '—';
  return String(Math.floor(minute/60)).padStart(2,'0') + ':' + String(minute%60).padStart(2,'0');
}

function pathGraphic(plan) {
  const width = 670;
  const height = 395;
  const scale=Math.min((width-62)/plan.room.width,(height-42)/plan.room.height);
  const map = row => [24+scale*row.x,20+scale*row.y];
  const edge = '<rect x="24" y="20" width="' + scale*plan.room.width + '" height="' + scale*plan.room.height +
    '" fill="#eef0e2" stroke="#82967e"/>';
  const drawn=[];
  const known=new Map(plan.stations.map(row=>[row.id,row]));
  const line=(a,b,ink)=> {
    const [x1,y1]=map(a),[x2,y2]=map(b);
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 +
      '" stroke="' + ink + '" stroke-width="2.4"/>';
  };
  for (const barrier of plan.fences) drawn.push(line(barrier.a,barrier.b,'#aa8a72'));
  for (const leg of plan.legs) drawn.push(line(known.get(leg.from),known.get(leg.to),leg.blockers.length?'#9e492c':'#416d52'));
  for (const row of plan.stations) {
    const [x,y]=map(row);
    drawn.push('<circle cx="' + x + '" cy="' + y + '" r="4.5" fill="#44674e"/><text x="' +
      (x+7) + '" y="' + (y-5) + '">' + esc(row.name) + '</text>');
  }
  return '<svg viewBox="0 0 670 395" role="img" aria-label="巡场线路">' + edge + drawn.join('') + '</svg>';
}

export function walkSheet(plan) {
  const legs = plan.legs.map(row => [
    row.from,row.to,row.length,row.time,row.finish,row.blockers.map(hit=>hit.name+' '+hit.distance+' m').join('、') || '净距合格',
  ]);
  const stations = plan.stations.map(row=>[row.id,row.name,row.kind,row.x,row.y]);
  return html(plan.title,'<p>巡场净宽 ' + plan.width + ' m，步速 ' + plan.pace + ' m/s，' + plan.blocked +
    ' 段场地需要复核。</p>' + pathGraphic(plan) + '<h2>需巡场位置</h2>' +
    table(['代号','位置','用途','横距 m','纵距 m'],stations) + '<h2>逐段线路</h2>' +
    table(['自','至','长度 m','预计用时 s','累计用时 s','阻挡'],legs) +
    '<p class=line>现场测定人 ____________________　入口复核 ____________________</p>');
}

export function hangingSheet(model) {
  const rows = model.layout.map(line=>{
    const details = line.rows.map(item=>[
      item.label,item.name,fix(item.anchor),fix(item.top),fix(item.bottom),fix(item.mass),item.pack,item.flags.join('；')||'正常',
    ]);
    return '<h2>' + esc(line.wall + ' · ' + line.label) + '</h2><p>检查负载 ' +
      fix(line.total) + ' / ' + fix(line.rating) + ' kg</p>' +
      table(['展品','挂牌名','挂钩距轨左端 m','框顶 m','框底 m','含框 kg','拆箱备注','需复核'],details);
  });
  return html(model.title,'<p>' + model.works + ' 项已登记，' + model.risk + ' 项需现场核对。</p>' +
    rows.join('') + '<h2>当前未设工单的展品</h2>' + table(['展品编号','名称'],model.pending.map(row=>[row.id,row.label])) +
    '<p class=line>收件 ____________________　安装复核 ____________________</p>');
}

export function rosterSheet(model) {
  const rows = model.shifts.map(row=>[row.date,row.from,row.to,row.area,row.type,row.person,row.active?'展期':'展期外',row.focus]);
  const collisions = model.overlaps.map(row=>[row.date,row.person,row.from,row.to,row.first,row.second]);
  return html(model.title,'<h2>值班位置与职责</h2>' + table(['日期','开始','结束','岗位','班次','人员','范围','交班检查'],rows) +
    '<h2>同一人员的交叉安排</h2>' + table(['日期','人员','碰撞自','至','班次一','班次二'],collisions));
}

export function powerSheet(model) {
  const daily=model.days.map(day=>[day.date,fix(day.lit),fix(day.standby),fix(day.kwh),fix(day.estimatedCost),fix(day.peak.watt),clock(day.peak.minute)]);
  const sources=model.sources.map(row=>[row.label,fix(row.full),fix(row.idle),fix(row.lit),fix(row.kwh),fix(row.idleKwh)]);
  return html(model.title, '<p>预计 ' + fix(model.kwh) + ' 千瓦时，按 ' + fix(model.price) + ' 元每千瓦时报价约 ' +
    fix(model.amount) + ' 元。</p><h2>各日等效</h2>' + table(['日期','运行 kWh','待机 kWh','总 kWh','估价 元','点亮峰值 W','时刻'],daily) +
    '<h2>按灯路分项</h2>' + table(['灯路','满亮 W','待机 W','点亮小时','运行 kWh','待机 kWh'],sources));
}

export function serviceSheet(model) {
  const rows = model.rows.map(row=>[row.name,row.location,row.last,row.contact,fix(row.meter),fix(row.expected),fix(row.used),
    fix(row.remaining),row.urgency,row.work,row.certificate]);
  const unseen = model.uncovered.map(row=>[row.id,row.name]);
  return html(model.title,'<p>展期内到限或之前已经到限的设备共 ' + model.needs + ' 路，近期限余 ' + model.soon +
    ' 路。</p><h2>按额定间隔复核</h2>' + table(['灯具','柜位','末次保养','经手','已运行 h','展期点亮 h','预计用量 h',
    '余量 h','状态','维护事项','凭证'],rows) + '<h2>未登记设备</h2>' + table(['编号','名称'],unseen) +
    '<p class=line>场务确认 ____________________　电工确认 ____________________</p>');
}
