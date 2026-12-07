import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { RevisionConflict } from './project-store.js';

function validState(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new RangeError('现场工单档案无效。');
  const result = new Map();
  for (const [name,row] of Object.entries(values)) {
    if (!['walk','hanging','duties','power','maintenance'].includes(name) || !row ||
        !Number.isSafeInteger(row.version) || row.version < 1 ||
        !Number.isSafeInteger(row.planRevision) || row.planRevision < 0 || typeof row.data !== 'object') {
      throw new RangeError('现场工单记录缺少有效的计划版本及内容。');
    }
    result.set(name,row);
  }
  return result;
}

export async function openFieldStore(file) {
  let documents = new Map();
  try { documents = validState(JSON.parse(await readFile(file,'utf8'))); }
  catch (error) { if (error.code!=='ENOENT') throw error; }
  let loading = Promise.resolve();
  function read(category) {
    const value = documents.get(category);
    return value ? structuredClone(value) : null;
  }
  function write(category, expected, planRevision, data) {
    if (!Number.isSafeInteger(expected) || expected < 0) throw new RangeError('需要明确工单版本。');
    const outcome = loading.then(async()=>{
      const current = documents.get(category);
      if ((current?.version??0)!==expected) throw new RevisionConflict();
      const next = { version:expected+1,planRevision,updated:new Date().toISOString(),data };
      const entries = new Map(documents);
      entries.set(category,next);
      const temp=file+'.'+randomUUID()+'.tmp';
      await mkdir(dirname(file),{recursive:true});
      try {
        await writeFile(temp,JSON.stringify(Object.fromEntries(entries),null,2)+'\n',{flag:'wx'});
        await rename(temp,file);
      } catch (error) {
        await rm(temp,{force:true});
        throw error;
      }
      documents=entries;
      return structuredClone(next);
    });
    loading=outcome.catch(()=>{});
    return outcome;
  }
  return { read,write };
}
