import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizePlan } from './plan/plan.js';
import { comparePlans } from './review/compare.js';
import { openStore, RevisionConflict } from './store/project-store.js';
import { fieldWork } from './review/site-service.js';
import { openFieldStore } from './store/field-tools.js';
import { validateClock } from './calendar/week.js';

const MAX_BODY = 256 * 1024;
const ASSETS = new Map([
  ['/', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/floor.js', ['floor.js', 'text/javascript']],
  ['/edit.js', ['edit.js', 'text/javascript']],
  ['/report.js', ['report.js', 'text/javascript']],
  ...['field','heat','walk','hanging','duties','power','maintenance','field-controls','field-plots','field-board','field-transfer'].map(name =>
    ['/' + name + '.js', [name + '.js', 'text/javascript']])
]);

function json(response, status, data) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(JSON.stringify(data));
}

async function payload(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > MAX_BODY) {
      request.resume();
      throw new RangeError('计划请求过大');
    }
    chunks.push(chunk);
  }
  const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!value || typeof value !== 'object' || !Number.isSafeInteger(value.revision) || value.revision < 0) {
    throw new RangeError('需要有效的计划版本');
  }
  return value;
}

async function respond(store, docs, request, response) {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (await fieldWork(store, docs, request, response, path, json, payload)) return;
  if (request.method === 'GET') {
    if (path === '/api/project') return json(response, 200, store.snapshot());
    const asset = ASSETS.get(path);
    if (asset) {
      const [filename, type] = asset;
      const body = await readFile(new URL('../web/' + filename, import.meta.url));
      response.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      return response.end(body);
    }
  }
  if (request.method === 'POST' && path === '/api/preview') {
    const input = await payload(request);
    const clock = { date: input.date, minute: input.minute };
    validateClock(clock.date, clock.minute);
    const snapshot = store.snapshot();
    if (snapshot.revision !== input.revision) throw new RevisionConflict();
    const rows = comparePlans(snapshot.plan, normalizePlan(input.plan), clock);
    return json(response, 200, { revision: snapshot.revision, rows });
  }
  if (request.method === 'PUT' && path === '/api/project') {
    const input = await payload(request);
    return json(response, 200, await store.replace(input.plan, input.revision));
  }
  return json(response, 404, { error: '找不到此页面或接口' });
}

export async function createProjectServer(file) {
  const seed = JSON.parse(await readFile(new URL('../fixtures/river-room.json', import.meta.url), 'utf8'));
  const store = await openStore(file, seed);
  const docs = await openFieldStore(file + '.field.json');
  return createServer(async (request, response) => {
    try {
      await respond(store, docs, request, response);
    } catch (error) {
      if (error instanceof RevisionConflict) return json(response, 409, { error: error.message });
      if (error instanceof SyntaxError || error instanceof RangeError) return json(response, 400, { error: error.message });
      console.error(error);
      return json(response, 500, { error: '无法处理当前计划' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const file = resolve(process.env.LIGHTDOSE_FILE || 'var/project.json');
  const server = await createProjectServer(file);
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 8080);
  server.listen(port, host, () => console.log('Lightdose http://' + host + ':' + server.address().port));
}
