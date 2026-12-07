import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { test } from 'node:test';
import { createProjectServer } from '../src/server.js';

async function withServer(run){
  const home=await mkdtemp(join(tmpdir(),'lightdose-field-'));
  const filename=join(home,'project.json');
  let server;
  async function open() {
    if(server)await new Promise(done=>server.close(done));
    server=await createProjectServer(filename);
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
  }
  async function call(path, method='GET', source){
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+path,{
      method,body:source?JSON.stringify(source):undefined,
    });
    const mime=response.headers.get('content-type');
    return { status:response.status, data:mime.startsWith('application/json')?await response.json():await response.text() };
  }
  try { await open(); await run(call,open); }
  finally {
    if(server)await new Promise(done=>server.close(done));
    await rm(home,{recursive:true,force:true});
  }
}
test('point sampling reuses physical shielding and is absent when scheduled off',async()=>{
  await withServer(async call=>{
    const request={revision:0,data:{date:'2026-12-07',minute:720,x:6,y:3}};
    const {data:{view}}=await call('field/point','POST',request);
    const db=(await call('project')).data;
    const rows=(await call('preview','POST',{...db,date:request.data.date,minute:720})).data.rows;
    assert.equal(view.lux,Number(rows.find(row=>row.id==='paper').current.lux.toFixed(3)));
    assert.equal(view.sources.find(row=>row.id==='wash-east').screens[0],'screen-west');
    const {data:heat}=await call('field/heat','POST',{revision:0,data:{date:'2026-12-07',minute:30,step:.8,upper:70}});
    assert.equal(heat.view.stats.max,0);
    assert.ok(heat.view.cells.length);
  });
});
test('walk report rejects a physical crossing and printable version preserves stages',async()=>{
  await withServer(async call=>{
    const {data:entry}=await call('field/walk');
    entry.data.stations=[{id:'enter',name:'西侧入口',x:3,y:3,kind:'入口'},
      {id:'cross',name:'东侧出口',x:5,y:3,kind:'主要通道'}];
    const {data:result}=await call('field/walk','POST',{revision:0,data:entry.data});
    assert.equal(result.view.blocked,1);
    assert.equal(result.view.legs[0].blockers[0].id,'screen-west');
    const print=await call('field/walk/print','POST',{revision:0,data:entry.data});
    assert.match(print.data,/巡场线|遮光片/);
  });
});
test('independent work orders persist and get flagged after a new project revision',async()=>{
  await withServer(async(call,reopen)=>{
    const book=(await call('field/hanging')).data;
    book.data.rails[0].rating=4;
    const checked=await call('field/hanging','POST',{revision:0,data:book.data});
    assert.equal(checked.data.view.risk,3);
    const body={revision:0,version:0,data:book.data};
    assert.equal((await call('field/hanging','PUT',body)).data.version,1);
    assert.equal((await call('field/hanging','PUT',body)).status,409);
    await reopen();
    assert.equal((await call('field/hanging')).data.data.rails[0].rating,4);
    let board=(await call('field/board')).data;
    assert.equal(board.rooms.find(row=>row.category==='hanging').status,'已有待处理项');
    const current=(await call('project')).data;
    assert.equal((await call('project','PUT',current)).status,200);
    board=(await call('field/board')).data;
    assert.equal(board.rooms.find(row=>row.category==='hanging').status,'待按当前计划复核');
  });
});
test('calendar boundaries and maintenance use the saved plan time for diagnostics',async()=>{
  await withServer(async call=>{
    const {data:roster}=await call('field/duties');
    const start=roster.data.shifts[0];
    roster.data.shifts.push({...start,id:'overlap-duty',start:start.end-1,end:1440,focus:'展品留守复核'.repeat(10)});
    const {data:view}=await call('field/duties','POST',{revision:0,data:roster.data});
    assert.equal(view.view.overlaps.length,1);
    const calendar=await call('field/duties/calendar','POST',{revision:0,data:roster.data});
    assert.match(calendar.data,/DTEND:20261208T000000/);
    assert.ok(calendar.data.split('\r\n').every(row=>Buffer.byteLength(row)<=75));
    const {data:book}=await call('field/maintenance');
    book.data.lamps[0].serviceEvery=1;
    const due=(await call('field/maintenance','POST',{revision:0,data:book.data})).data.view;
    assert.equal(due.rows[0].urgency,'展期内到限');
    const {data:power}=await call('field/power');
    const circuit={amps:1,voltage:100,headroom:.35};
    const checked=await call('field/power/circuits','POST',{revision:0,data:power.data,circuit});
    assert.equal(checked.data.view.capacity,35);
    assert.ok(checked.data.view.over>0);
  });
});
