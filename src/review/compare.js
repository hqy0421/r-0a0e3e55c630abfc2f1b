import { evaluateDose } from '../dose/exposure.js';

const EPSILON = 1e-7;

function state(previous, current) {
  if (!current) return 'removed';
  const wasOver = previous && previous.remaining < -EPSILON;
  const isOver = current.remaining < -EPSILON;
  if (!wasOver && isOver) return 'new-over';
  if (!wasOver && !isOver) return 'within';
  if (!isOver) return 'resolved';
  return current.remaining < previous.remaining - EPSILON ? 'worse' : 'still-over';
}

export function comparePlans(saved, draft, clock) {
  const baseline = new Map(evaluateDose(saved).map(row => [row.id, row]));
  const current = new Map(evaluateDose(draft, clock).map(row => [row.id, row]));
  const ids = new Set([...current.keys(), ...baseline.keys()]);
  return [...ids].map(id => {
    const previous = baseline.get(id) ?? null;
    const next = current.get(id) ?? null;
    const status = state(previous, next);
    return {
      id,
      label: next?.label ?? previous.label,
      previous: previous && { total: previous.total, remaining: previous.remaining },
      current: next,
      delta: previous && next ? next.total - previous.total : null,
      status,
      reallocate: ['new-over', 'worse', 'still-over'].includes(status)
    };
  });
}
