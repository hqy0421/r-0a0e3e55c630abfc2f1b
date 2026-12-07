import { banner,button,call,card,el,file,group } from './field-controls.js';
import { handoffBoard } from './field-board.js';
import { draftTransfer } from './field-transfer.js';
import { heatRoom } from './heat.js';
import { walkDesk } from './walk.js';
import { hangingDesk } from './hanging.js';
import { rosterDesk } from './duties.js';
import { maintenanceDesk } from './maintenance.js';
import { powerDesk } from './power.js';

const panels = {
  heat:['照度平面',heatRoom],
  board:['工单总览',handoffBoard],
  walk:['巡场净距',walkDesk],
  hanging:['挂装工单',hangingDesk],
  duties:['值守安排',rosterDesk],
  power:['用电估算',powerDesk],
  maintenance:['灯具保养',maintenanceDesk],
};
const names = {walk:'巡场净距',hanging:'挂装',duties:'值守',power:'用电',maintenance:'灯具保养'};

export function showFieldTools(dialog,selection) {
  const top=el('header');
  const outcome=el('p',null,{role:'status'});
  const body=el('div',null,{class:'field-content'});
  const nav=el('nav',null,{'aria-label':'现场工具'});
  const tabs=new Map();
  const version=el('p','基线版本 '+selection.version + (selection.dirty ? ' · 当前草稿仅用于试算' : ' · 当前为保存版'));
  top.append(el('div'),button('关闭现场工具',()=>dialog.close()));
  top.firstElementChild.append(el('h2','展厅现场工具'),version);
  let visible='heat';
  let generation=0;
  for(const [key,[label]] of Object.entries(panels)) {
    const tab=button(label,()=>{
      visible=key;
      open();
    });
    tab.dataset.tool=key;
    nav.append(tab);
    tabs.set(key,tab);
  }
  dialog.replaceChildren(top,nav,outcome,body);
  if(!dialog.open)dialog.showModal();
  dialog.addEventListener('close',()=>{ generation++; },{once:true});
  async function open() {
    const mark=++generation;
    const scope=el('div');
    const alive=()=>dialog.open&&generation===mark;
    for(const [key,tab] of tabs)tab.setAttribute('aria-pressed',String(key===visible));
    body.replaceChildren(scope);
    banner(outcome,'');
    const context={ alive,selection,clock:selection.clock,jump(key){if(alive()){visible=key;open();}},report:(txt,error)=>{if(alive())banner(outcome,txt,error);} };
    scope.append(el('p','读取现场数据…'));
    try {
      if(visible==='heat'||visible==='board')return await panels[visible][1](scope,context);
      const panel=visible;
      const base='/api/field/'+panel;
      const response=await call(base);
      if(!alive())return;
      context.document=response;
      const view=el('div');
      const commands=el('div');
      const messages=el('p',null,{role:'status'});
      const shown=el('div');
      scope.replaceChildren(commands,messages,view,shown);
      let registration;
      function showDocument(data) {
        view.replaceChildren();
        registration=panels[panel][1](view,selection.plan,structuredClone(data),context);
      }
      showDocument(response.data);
      scope.append(draftTransfer(panel,selection,context,()=>registration.get(),(data,results)=>{
        showDocument(data);
        shown.replaceChildren(registration.render(results));
      }));
      if(response.planRevision!==selection.version) {
        context.report('这份工单按版本 '+response.planRevision+' 保存。请对照当前计划再核算。');
      }
      function query(data) {
        return {revision:selection.version,data,...(selection.dirty?{plan:selection.plan}:{})};
      }
      let busy=false;
      async function run(label,action) {
        if(busy)return;
        busy=true;
        for(const node of commands.querySelectorAll('button'))node.disabled=true;
        try { await action(registration.get()); }
        catch(error) { if(alive())banner(messages,error.message,true); }
        finally {
          busy=false;
          for(const node of commands.querySelectorAll('button'))node.disabled=node.dataset.save==='true'&&selection.dirty;
        }
      }
      const verify=button('核算'+names[panel],()=>run('preview',async data=>{
        const measured=await call(base,'POST',query(data));
        if(!alive())return;
        shown.replaceChildren(registration.render(measured.view));
        banner(messages,'已按当前展厅内容核算。');
      }),'primary');
      const print=button('下载'+names[panel]+'单',()=>run('print',async data=>{
        const received=await call(base+'/print','POST',query(data),'blob');
        if(!alive())return;
        file(received,'lightdose-'+panel+'.html');
        banner(messages,'可打印的现场用单已生成。');
      }));
      const save=button('保存'+names[panel]+'工单',()=>run('save',async data=>{
        const result=await call(base,'PUT',{revision:selection.version,version:response.version,data});
        if(!alive())return;
        response.version=result.version;
        banner(messages,'现场工单已独立保存为第 '+result.version+' 版。');
      }));
      save.dataset.save='true';
      save.disabled=selection.dirty;
      const additional=panel==='duties'?[button('下载值班日历',()=>run('calendar',async data=>{
        const received=await call(base+'/calendar','POST',query(data),'blob');
        if(alive())file(received,'lightdose-duties.ics');
      }))]:[];
      commands.append(group(verify,save,print,...additional));
      if(selection.dirty)commands.append(el('p','保存照明计划后，才能保存配套的现场工单。'));
      verify.click();
    } catch(error) {
      if(alive())scope.replaceChildren(card('暂时打不开现场工具',el('p',error.message)));
    }
  }
  open();
}
