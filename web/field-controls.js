export function el(tag, text, attributes = {}) {
  const node=document.createElement(tag);
  if(text!=null) node.textContent=text;
  for(const [name,value] of Object.entries(attributes)) if(value!=null) node.setAttribute(name,value);
  return node;
}

export function group(...items) {
  const root=el('div',null,{class:'field-row'});
  root.append(...items);
  return root;
}

export function caption(name,control) {
  const label=el('label',name);
  label.append(control);
  return label;
}

export function input(type,value,extra={}) {
  const node=el('input',null,{type,...extra});
  if(type==='checkbox') node.checked=!!value;
  else if(value!=null) node.value=value;
  return node;
}

export function select(pairs,value) {
  const node=el('select');
  node.append(...pairs.map(([key,label])=>el('option',label,{value:key})));
  if(value!=null) node.value=value;
  return node;
}

export function button(label,run,selected='') {
  const node=el('button',label,{type:'button',class:selected});
  node.addEventListener('click',run);
  return node;
}

export function card(title,...items) {
  const node=el('section',null,{class:'field-card'});
  node.append(el('h3',title),...items);
  return node;
}

export function metric(name,value) {
  const node=el('div',null,{class:'field-metric'});
  node.append(el('small',name),el('strong',value));
  return node;
}

export function fix(number,size=3) {
  return number==null?'—':Number(number.toFixed(size)).toString();
}

export function table(columns,rows,none='暂无记录。') {
  if(!rows.length) return el('p',none);
  const container=el('div',null,{class:'field-overflow'});
  const book=el('table'),head=el('thead'),body=el('tbody');
  const names=el('tr');
  names.append(...columns.map(name=>el('th',name,{scope:'col'})));
  head.append(names);
  for(const values of rows) {
    const item=el('tr');
    for(const value of values) {
      const cell=el('td');
      if(value instanceof Node) cell.append(value);
      else cell.textContent=value??'—';
      item.append(cell);
    }
    body.append(item);
  }
  book.append(head,body);
  container.append(book);
  return container;
}

export function banner(node,text,error=false) {
  node.textContent=text;
  node.classList.toggle('error',error);
}

export async function call(path,method='GET',body,type='json') {
  const response=await fetch(path,body?{
    method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  }:{method});
  if(!response.ok) {
    const problem=await response.json().catch(()=>({}));
    const error=new Error(problem.error??'服务未完成请求');
    error.status=response.status;
    throw error;
  }
  return response[type]();
}

export function file(payload,name) {
  const url=URL.createObjectURL(payload);
  const anchor=el('a',null,{href:url,download:name});
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1600);
}

export function clock(minute) {
  if(minute==null) return '—';
  return String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
}

export function minutes(value) {
  const [h,m]=value.split(':').map(Number);
  return Number.isInteger(h)&&Number.isInteger(m)&&m<60&&h>=0&&h<=24 && (h<24||!m) ? 60*h+m : null;
}

export function formField(row,key,label,opts={}) {
  let node;
  if(opts.choices) node=select(opts.choices,row[key]);
  else node=input(opts.type??'text',row[key],{maxlength:opts.limit??80,min:opts.min,max:opts.max,step:opts.step});
  node.setAttribute('aria-label',label);
  node.addEventListener('input',()=>{
    if(opts.type==='number') row[key]=Number.isFinite(node.valueAsNumber)?node.valueAsNumber:null;
    else if(opts.type==='checkbox') row[key]=node.checked;
    else row[key]=node.value;
  });
  return opts.inline?node:caption(label,node);
}

export function newId(prefix,rows) {
  const used=new Set(rows.map(row=>row.id));
  let suffix=1;
  while(used.has(prefix+suffix)) suffix++;
  return prefix+suffix;
}

export function buttonStrip(label,index,rows,repaint) {
  return group(button('上移 '+label,()=>{
    if(!index) return;
    [rows[index-1],rows[index]]=[rows[index],rows[index-1]];
    repaint();
  }),button('下移 '+label,()=>{
    if(index+1>=rows.length) return;
    [rows[index+1],rows[index]]=[rows[index],rows[index+1]];
    repaint();
  }),button('删除 '+label,()=>{
    rows.splice(index,1);
    repaint();
  }));
}

export function plotTag(tag,attributes={},value) {
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [name,item] of Object.entries(attributes)) node.setAttribute(name,item);
  if(value!=null) node.textContent=value;
  return node;
}
