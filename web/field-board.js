import { button,call,card,el,file,fix,group,metric,select,table } from './field-controls.js';

export async function handoffBoard(root,context) {
  const source=await call('/api/field/board');
  if(!context.alive())return;
  const view=el('div');
  const shape=el('div');
  const amount=el('div');
  const mode=select([['all','全部工单'],['work','未完成复核']]);
  const works=select([['all','全部展品'],['over','限额已超'],['near','剩余不足一成']]);
  const prompt=el('p','总览使用服务器当前保存的展期版本。');
  const print=button('下载现场总览 CSV',async()=>{
    try {
      const data=await call('/api/field/board/csv','GET',undefined,'blob');
      if(context.alive())file(data,'lightdose-site-overview.csv');
    }catch(error){context.report(error.message,true);}
  });
  if(source.revision!==context.selection.version) {
    prompt.textContent='服务器现用版本 '+source.revision+'。重开现场工具后可继续试算原有其他页。';
  }
  function workRows() {
    const subset=source.works.filter(row=>works.value==='all'||
      (works.value==='over'?row.remaining < -1e-7:row.remaining>=0&&row.remaining<=row.limit*.1));
    shape.replaceChildren(table(['展品','既往用量 lx·h','累计 lx·h','额度 lx·h','剩余 lx·h'],subset.map(row=>[
      row.label,fix(row.prior),fix(row.total),fix(row.limit),fix(row.remaining),
    ])));
  }
  function documentRows() {
    const needed=source.rooms.filter(row=>mode.value==='all'||row.status!=='已核算'||(row.findings??0)>0);
    view.replaceChildren(table(['工单','工单版本','所依照明版本','状态','到手待处理','最近保存'],needed.map(row=>[
      button(row.title,()=>context.jump(row.category)),row.version,row.sourceRevision,
      row.reason?row.status+'：'+row.reason:row.status,row.findings,row.updated,
    ])));
  }
  const items=source.lighting.map(row=>[row.name,fix(row.dose),row.works]);
  amount.replaceChildren(table(['光源','各展品计划剂量合计 lx·h','实际贡献的展品数'],items));
  const overview=group(metric('保存版','第 '+source.revision+' 版'),metric('展期日数',source.days),
    metric('展品数',source.workCount),metric('人工灯具数',source.lines));
  const label=el('label','显示哪些工单');
  label.append(mode);
  const workLabel=el('label','筛选展品');
  workLabel.append(works);
  root.replaceChildren(card(source.title+' · 现场交接',overview,prompt,group(print)),
    card('工单准备度',group(label),view),card('保存版展品额度',group(workLabel),shape),card('光源贡献总表',amount));
  mode.addEventListener('change',documentRows);
  works.addEventListener('change',workRows);
  workRows();
  documentRows();
}
