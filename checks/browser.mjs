import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

async function until(predicate, description) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await predicate()) return;
    await delay(70);
  }
  throw new Error('Timed out: ' + description);
}

async function connect(child) {
  let info = '';
  let failure;
  child.stderr.on('data', chunk => { info += chunk; });
  child.once('error', error => { failure = error; });
  await until(() => {
    if (failure) throw failure;
    return info.includes('DevTools listening on ws://127.0.0.1:');
  }, 'local browser started');
  const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/.exec(info)[1];
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const socket = new WebSocket(tabs.find(item => item.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const result = JSON.parse(event.data);
    if (pending.has(result.id)) pending.get(result.id)(result);
  });
  async function send(method, params = {}) {
    const id = ++sequence;
    let timer;
    const reply = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Browser request timed out: ' + method)), 8_000);
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    }).finally(() => {
      clearTimeout(timer);
      pending.delete(id);
    });
    if (reply.error) throw new Error(reply.error.message);
    return reply.result;
  }
  return {
    close: () => socket.close(), send,
    async evaluate(action) {
      const outcome = await send('Runtime.evaluate', {
        expression: '(' + action.toString() + ')()', returnByValue: true, awaitPromise: true,
      });
      if (outcome.exceptionDetails) throw new Error(outcome.exceptionDetails.exception?.description ?? outcome.exceptionDetails.text);
      return outcome.result.value;
    },
  };
}

const directory = await mkdtemp(join(tmpdir(), 'lightdose-browser-'));
const server = spawn(process.execPath, ['src/server.js'], { stdio: ['ignore','pipe','pipe'],
  env: { ...process.env, LIGHTDOSE_FILE: join(directory, 'project.json'), HOST: '127.0.0.1', PORT: '0' } });
let log='', errors='';
server.stdout.on('data', chunk=>{log+=chunk;});
server.stderr.on('data', chunk=>{errors+=chunk;});
const serverClosed=new Promise(resolve=>server.once('close',resolve));
let browser, closed, page;
try {
  await until(()=>log.includes('Lightdose http://'),'local service');
  const origin=log.trim().split(' ').at(-1);
  browser=spawn(process.env.CHROMIUM_BIN??'chromium',[
    '--headless','--disable-gpu','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1',
    '--window-size=1280,960','--user-data-dir='+join(directory,'profile'),'about:blank',
  ],{stdio:['ignore','ignore','pipe']});
  closed=new Promise(resolve=>browser.once('close',resolve));
  page=await connect(browser);
  const evaluate=page.evaluate;
  await page.send('Page.navigate',{url:origin});
  await until(()=>evaluate(()=>document.querySelector('#plan-title').textContent==='河岸手稿展'),'current exhibit');
  await evaluate(()=>{
    window.room=document.querySelector('#field-tools-dialog');
    window.press=caption=>[...room.querySelectorAll('button')].find(item=>item.textContent===caption).click();
    window.tab=key=>room.querySelector('[data-tool="'+key+'"]').click();
    window.shows=word=>room.innerText.includes(word);
    window.write=(accessible,value)=>{
      const control=[...room.querySelectorAll('[aria-label]')].find(row=>row.getAttribute('aria-label')===accessible);
      control.value=value;
      control.dispatchEvent(new Event('input',{bubbles:true}));
    };
    document.querySelector('#field-tools').click();
  });
  await until(()=>evaluate(()=>shows('格内最大 lx')),'actual heatmap computed');
  await evaluate(()=>{
    const map=room.querySelector('canvas');
    const size=map.getBoundingClientRect();
    map.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:size.left+size.width*.48,clientY:size.top+size.height*.38}));
  });
  await until(()=>evaluate(()=>shows('即时照度')),'live point report contains total');
  await evaluate(()=>tab('walk'));
  await until(()=>evaluate(()=>!!room.querySelector('svg[aria-label="展厅巡场线路"]')),'clearance route');
  await evaluate(()=>tab('hanging'));
  await until(()=>evaluate(()=>shows('挂装校核')),'mount check');
  await evaluate(()=>{
    write('rail-a 额定 kg',4);
    press('核算挂装');
  });
  await until(()=>evaluate(()=>shows('此轨合计超过额定质量')),'overloaded mount indicated');
  await evaluate(()=>press('保存挂装工单'));
  await until(()=>evaluate(()=>shows('现场工单已独立保存为第 1 版')),'field document saved');
  await evaluate(()=>tab('board'));
  await until(()=>evaluate(()=>shows('已有待处理项')),'board sees current saved field plan');
  await evaluate(()=>tab('power'));
  await until(()=>evaluate(()=>shows('照明负载和耗电估算')),'estimated lighting schedule');
  await evaluate(()=>press('核对点亮负载'));
  await until(()=>evaluate(()=>shows('标称容量 × 使用比例')),'rated power check from original schedules');
  await evaluate(()=>tab('maintenance'));
  await until(()=>evaluate(()=>shows('灯具保养与排灯进度')),'operating hours checked');
  await evaluate(()=>press('关闭现场工具'));
  assert.equal(await evaluate(()=>document.querySelector('#revision').textContent),'版本 0');
  console.log('LightDose Edge PASS: actual heatmap and instant point, routes, overloaded rail, persistence and schedule diagnostics');
} catch(error) {
  if(page)console.error(await page.evaluate(()=>document.body.innerText));
  if(errors)console.error(errors);
  throw error;
} finally {
  page?.close();
  if(browser){browser.kill();await closed;}
  server.kill();await serverClosed;
  await rm(directory,{recursive:true,force:true,maxRetries:6,retryDelay:250});
}
