import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { test } from 'node:test';
import { createProjectServer } from '../src/server.js';

async function start(file) {
  const server = await createProjectServer(file);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const root = 'http://127.0.0.1:' + server.address().port;
  return {
    url: root,
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
    async api(route, method = 'GET', body) {
      const response = await fetch(root + '/api/' + route, {
        method,
        body: body ? JSON.stringify(body) : undefined
      });
      return { code: response.status, data: await response.json() };
    }
  };
}

test('HTTP preview applies a draft without saving, then checked save survives restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lightdose-'));
  const file = join(dir, 'project.json');
  let service;
  try {
    service = await start(file);
    const html = await fetch(service.url + '/');
    assert.equal(html.status, 200);
    assert.match(await html.text(), /<canvas id="floor"/);
    for (const name of ['styles.css', 'app.js', 'floor.js', 'edit.js', 'report.js']) {
      assert.equal((await fetch(service.url + '/' + name)).status, 200);
    }
    const original = (await service.api('project')).data;
    assert.equal(original.revision, 0);
    const draft = structuredClone(original);
    draft.plan.screens[0].transmission = 1;
    const date = '2026-12-07';
    const { code, data } = await service.api('preview', 'POST', { ...draft, date, minute: 720 });
    assert.equal(code, 200);
    assert.deepEqual(data.rows.filter(row => row.reallocate).map(row => row.id), ['paper']);
    assert.ok(Math.abs(data.rows.find(row => row.id === 'paper').delta - 1080) < 1e-8);
    assert.deepEqual((await service.api('project')).data, original);

    const invalid = structuredClone(draft);
    invalid.plan.screens[0].transmission = 1.01;
    assert.equal((await service.api('project', 'PUT', invalid)).code, 400);
    assert.deepEqual((await service.api('project')).data, original);
    const other = structuredClone(draft);
    other.plan.screens[0].transmission = .65;
    const results = await Promise.all([draft, other].map(body => service.api('project', 'PUT', body)));
    assert.deepEqual(results.map(result => result.code).sort(), [200, 409]);
    const winner = results.find(result => result.code === 200).data;
    assert.equal(winner.revision, 1);
    assert.equal((await service.api('preview', 'POST', { ...draft, date, minute: 720 })).code, 409);
    await service.close();
    service = null;

    service = await start(file);
    assert.deepEqual((await service.api('project')).data, winner);
  } finally {
    if (service) await service.close();
    await rm(dir, { recursive: true, force: true });
  }
});
