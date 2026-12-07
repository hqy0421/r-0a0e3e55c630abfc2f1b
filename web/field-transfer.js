import { banner,button,call,card,el,file,group } from './field-controls.js';

const FORMAT='lightdose-field-order/v1';

export function isOrder(raw,category) {
  if (!raw || raw.format!==FORMAT || raw.category!==category ||
    !Number.isSafeInteger(raw.planRevision) || raw.planRevision<0 ||
    !raw.data || Array.isArray(raw.data) || typeof raw.data!=='object') {
    throw new Error('请选择为当前工单类别导出的 JSON 副本。');
  }
  return raw;
}

export function draftTransfer(category,selection,context,collect,accept) {
  const notice=el('p',null,{role:'status'});
  const choice=el('input',null,{type:'file',accept:'.json,application/json',hidden:''});
  const incoming=button('读取工单副本',()=>choice.click());
  const outgoing=button('下载当前工单 JSON',()=>{
    try {
      const object={format:FORMAT,category,planRevision:selection.version,created:new Date().toISOString(),data:collect()};
      const dump=JSON.stringify(object,null,2)+'\n';
      file(new Blob([dump],{type:'application/json'}),'lightdose-'+category+'-order.json');
      banner(notice,'已准备当前输入的副本，可在同类工单页重新载入。');
    } catch(error) { banner(notice,error.message,true); }
  });
  let stamp=0;
  choice.addEventListener('change',async()=>{
    const input=choice.files[0];
    choice.value='';
    if(!input)return;
    const current=++stamp;
    incoming.disabled=true;
    try {
      if(input.size>160000)throw new Error('工单副本不应超过 160 KB。');
      const found=isOrder(JSON.parse(await input.text()),category);
      if(found.planRevision!==selection.version && !confirm('这份副本来自照明版本 '+found.planRevision+
          '。使用当前场地图核算这份工单？'))return;
      const request={revision:selection.version,data:found.data,...(selection.dirty?{plan:selection.plan}:{})};
      const response=await call('/api/field/'+category,'POST',request);
      if(current!==stamp||!context.alive())return;
      accept(found.data,response.view);
      banner(notice,'工单副本已载入编辑区。请复核结果，确认后可保存。');
    }catch(error){
      if(current===stamp&&context.alive())banner(notice,error.message,true);
    }finally{incoming.disabled=false;}
  });
  return card('工单副本',group(incoming,outgoing,choice),notice);
}
