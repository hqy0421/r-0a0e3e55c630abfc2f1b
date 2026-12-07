import { bounded, fields, id, list, point, text, unique } from '../plan/field-values.js';

const tolerance = 1e-10;
const ring = ['入口','主要通道','折返点','设备位'];

function separation(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x-a.x)*dx + (p.y-a.y)*dy) / length)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function cross(a, b, point) {
  return (b.x-a.x)*(point.y-a.y) - (b.y-a.y)*(point.x-a.x);
}

function interleaved(a, b, c, d) {
  const areas = [cross(a,b,c), cross(a,b,d), cross(c,d,a), cross(c,d,b)];
  return areas[0] * areas[1] < 0 && areas[2] * areas[3] < 0;
}

export function gap(a, b, c, d) {
  if (interleaved(a,b,c,d)) return 0;
  return Math.min(separation(a,c,d), separation(b,c,d), separation(c,a,b), separation(d,a,b));
}

function station(raw, room) {
  fields(raw, ['id','name','x','y','kind'], '巡场位置');
  if (!ring.includes(raw.kind)) throw new RangeError('请选择位置用途。');
  return { id: id(raw.id), name: text(raw.name, 48, '位置名称'), kind: raw.kind,
    ...point({x:raw.x,y:raw.y}, room, '巡场位置') };
}

function barrier(raw, room) {
  fields(raw, ['id','name','a','b','band'], '地面围栏');
  const a = point(raw.a, room, '围栏一端'), b = point(raw.b, room, '围栏另一端');
  if (Math.hypot(a.x-b.x,a.y-b.y) < .05) throw new RangeError('围栏两端至少相距 0.05 米。');
  return { id: id(raw.id), name: text(raw.name, 48, '围栏名称'), a, b,
    band: bounded(raw.band, 0, 4, '围栏额外缓冲') };
}

function checkWall(room, a, b, radius) {
  const vertical = Math.min(a.x,b.x,room.width-a.x,room.width-b.x);
  const horizontal = Math.min(a.y,b.y,room.height-a.y,room.height-b.y);
  const distance = Math.min(vertical,horizontal);
  return distance + tolerance < radius ? { id:'wall', name:'展厅边界', distance, required:radius } : null;
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}

function checkpoints(plan, obstacles) {
  const works = plan.works.map(row => ({ id: row.id, name: row.label + ' 展品保护圈', a: row, b: row, band: .35 }));
  const screens = plan.screens.map(row => ({ id: row.id, name: row.label + ' 遮光片', a: row.a, b: row.b, band: .04 }));
  return [...works, ...screens, ...obstacles];
}

export function walkRoute(plan, raw) {
  fields(raw, ['caption','stations','fences','width','pace'], '巡场线路');
  const width = bounded(raw.width, .35, 3.6, '通行净宽');
  const pace = bounded(raw.pace, .15, 2, '步行速度');
  const radius = width / 2;
  const stations = [...unique(list(raw.stations, 22, '巡场点').map(row => station(row,plan.room)), '巡场点').values()];
  const fences = [...unique(list(raw.fences, 30, '围栏').map(row => barrier(row,plan.room)), '围栏').values()];
  if (stations.length < 2) throw new RangeError('请登记至少两个顺次巡场的位置。');
  const obstacles = checkpoints(plan,fences);
  const legs = [];
  let elapsed = 0;
  for (let index = 1; index < stations.length; index++) {
    const left = stations[index-1], right = stations[index];
    const length = Math.hypot(left.x-right.x,left.y-right.y);
    if (length < .05) throw new RangeError('相邻巡场点之间至少间隔 0.05 米。');
    const wall = checkWall(plan.room,left,right,radius);
    const hits = wall ? [wall] : [];
    for (const obstacle of obstacles) {
      const distance = gap(left,right,obstacle.a,obstacle.b);
      if (distance + tolerance < radius + obstacle.band) {
        hits.push({ id:obstacle.id, name:obstacle.name, distance:round(distance), required:round(radius + obstacle.band) });
      }
    }
    const seconds = length / pace;
    elapsed += seconds;
    legs.push({ from:left.id, to:right.id, length:round(length), time:round(seconds), finish:round(elapsed), blockers:hits });
  }
  return {
    title:text(raw.caption,75,'巡场线路名称'), room:plan.room, stations, fences:obstacles, width, pace, legs,
    seconds:round(elapsed), meters:round(legs.reduce((sum, row) => sum + row.length, 0)),
    blocked:legs.filter(row => row.blockers.length).length,
  };
}

export function defaultWalk(plan) {
  const maxX = plan.room.width, maxY = plan.room.height;
  return { caption:plan.title + '巡场', width:1.2, pace:.7, fences:[], stations:[
    { id:'entry', name:'入场点', x:Math.min(1.2,maxX), y:Math.min(1.2,maxY), kind:'入口' },
    { id:'turn', name:'内侧复核位', x:maxX-1, y:Math.min(1.2,maxY), kind:'折返点' },
    { id:'exit', name:'离场点', x:maxX-1, y:maxY-1, kind:'主要通道' },
  ] };
}
