import { defaultWalk, walkRoute } from '../optics/walk-route.js';
import { groundSample, lightMap } from '../optics/ground.js';
import { hangingPlan, seedHanging } from '../plan/hanging.js';
import { serviceDefaults, serviceReport } from '../calendar/maintenance.js';
import { dutiesCalendar, reportShifts, rosterDefaults } from '../calendar/duties.js';
import { energyForecast, powerCircuits, ratedInputs } from '../dose/power.js';
import { hangingSheet, powerSheet, rosterSheet, serviceSheet, walkSheet } from './site-paper.js';
import { handoffOverview, overviewCsv } from './field-handoff.js';
import { normalizePlan } from '../plan/plan.js';
import { RevisionConflict } from '../store/project-store.js';

const tools = {
  walk:{ seed:defaultWalk,compute:walkRoute,print:walkSheet },
  hanging:{ seed:seedHanging,compute:hangingPlan,print:hangingSheet },
  duties:{ seed:rosterDefaults,compute:reportShifts,print:rosterSheet },
  power:{ seed:ratedInputs,compute:energyForecast,print:powerSheet },
  maintenance:{ seed:serviceDefaults,compute:serviceReport,print:serviceSheet },
};

function bytes(response, status, body, mime, name) {
  const payload = Buffer.from(body);
  response.writeHead(status,{
    'Content-Type':mime+'; charset=utf-8','Content-Length':payload.length,
    'Content-Disposition':'attachment; filename="'+name+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
  });
  response.end(payload);
}

export async function fieldWork(projects,docs,request,response,path,json,payload) {
  if (request.method === 'GET' && (path === '/api/field/board' || path === '/api/field/board/csv')) {
    const data = handoffOverview(projects.snapshot(),docs,tools);
    if (path.endsWith('/csv')) bytes(response,200,overviewCsv(data),'text/csv','lightdose-site-overview.csv');
    else json(response,200,data);
    return true;
  }
  const match = /^\/api\/field\/(walk|hanging|duties|power|maintenance|heat|point)(?:\/(print|calendar|circuits))?$/.exec(path);
  if (!match) return false;
  const category = match[1], action = match[2];
  const tool = tools[category];
  if (!action && request.method === 'GET' && tool) {
    const project=projects.snapshot();
    const document=docs.read(category);
    json(response,200,{ version:document?.version??0, updated:document?.updated??null,
      planRevision:document?.planRevision??project.revision,
      revision:project.revision, data:document?.data??tool.seed(project.plan) });
    return true;
  }
  if (!['POST','PUT'].includes(request.method) || request.method==='PUT' && (!tool || action)) return false;
  const source=await payload(request);
  const current=projects.snapshot();
  if (source.revision!==current.revision) throw new RevisionConflict();
  const plan=source.plan ? normalizePlan(source.plan) : current.plan;
  if (category === 'heat' || category === 'point') {
    if (action) return false;
    const view = category === 'heat' ? lightMap(plan,source.data) : groundSample(plan,source.data);
    json(response,200,{ revision:current.revision, view });
    return true;
  }
  const view = tool.compute(plan,source.data);
  if (action === 'circuits' && category === 'power') {
    json(response,200,{ revision:current.revision,view:powerCircuits(view,source.circuit) });
    return true;
  }
  if (action === 'print') {
    bytes(response,200,tool.print(view),'text/html','lightdose-'+category+'.html');
  } else if (action === 'calendar' && category === 'duties') {
    bytes(response,200,dutiesCalendar(view),'text/calendar','lightdose-roster.ics');
  } else if (action) return false;
  else if (request.method === 'PUT') {
    if (source.plan) throw new RangeError('与草稿配套的工单应先保存展期计划。');
    json(response,200,await docs.write(category,source.version,current.revision,source.data));
  } else json(response,200,{ revision:current.revision, view });
  return true;
}
