import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { normalizePlan } from '../plan/plan.js';

export class RevisionConflict extends Error {
  constructor() {
    super('服务器计划已有新版本。请先与新基线比较，再提交现有草稿。');
  }
}

export async function openStore(file, seed) {
  let snapshot = { revision: 0, plan: normalizePlan(seed) };
  try {
    const saved = JSON.parse(await readFile(file, 'utf8'));
    if (!Number.isSafeInteger(saved.revision) || saved.revision < 0) {
      throw new Error('无法读取保存计划的版本');
    }
    snapshot = { revision: saved.revision, plan: normalizePlan(saved.plan) };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  let tail = Promise.resolve();

  async function replace(plan, revision) {
    const normalized = normalizePlan(plan);
    const operation = tail.then(async () => {
      if (snapshot.revision !== revision) throw new RevisionConflict();
      const next = { revision: revision + 1, plan: normalized };
      await mkdir(dirname(file), { recursive: true });
      const temporary = file + '.' + randomUUID() + '.tmp';
      try {
        await writeFile(temporary, JSON.stringify(next, null, 2) + '\n', { flag: 'wx' });
        await rename(temporary, file);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
      snapshot = next;
      return structuredClone(snapshot);
    });
    tail = operation.catch(() => {});
    return operation;
  }

  return { snapshot: () => structuredClone(snapshot), replace };
}
