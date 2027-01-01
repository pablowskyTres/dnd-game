// Misiones: máquina de estados sobre data/world/quests.json.
// Estado: state.quests[id] = {status: 'active'|'completed', stage: n}.
// Las funciones son puras y devuelven {state, effects, events}; `effects` son
// efectos de seguimiento (recompensas, onEnter) que aplica effects.js.

import { getData } from './data.js';
import { questStatus, meetsRequirements } from './requirements.js';

export { questStatus };

export function getQuest(id) {
  return getData().quests[id];
}

export function currentStage(state, id) {
  const q = state.quests?.[id];
  const def = getQuest(id);
  if (!q || q.status !== 'active' || !def) return null;
  return def.stages[q.stage] ?? null;
}

export function currentObjective(state, id) {
  const stage = currentStage(state, id);
  return stage ? stage.objective : null;
}

/** Lista para el diario: {id, title, type, status, stage, objective}. */
export function listQuests(state) {
  return Object.entries(state.quests ?? {}).map(([id, q]) => {
    const def = getQuest(id);
    return { id, title: def.title, type: def.type, status: q.status, stage: q.stage, objective: currentObjective(state, id) };
  });
}

function noop(state) {
  return { state, effects: [], events: [] };
}

export function startQuest(state, id) {
  const def = getQuest(id);
  if (!def) throw new Error(`Misión desconocida: ${id}`);
  if (questStatus(state, id) !== 'notStarted') return noop(state);
  const next = structuredClone(state);
  next.quests[id] = { status: 'active', stage: 0 };
  return {
    state: next,
    effects: def.stages[0]?.onEnter ?? [],
    events: [{ key: 'evento.mision_iniciada', params: { title: def.title } }],
  };
}

export function completeQuest(state, id) {
  const def = getQuest(id);
  if (!def) throw new Error(`Misión desconocida: ${id}`);
  if (questStatus(state, id) === 'completed') return noop(state);
  const next = structuredClone(state);
  next.quests[id] = { status: 'completed', stage: def.stages.length };
  const effects = [];
  const r = def.rewards ?? {};
  if (r.xp) effects.push({ type: 'giveXp', amount: r.xp });
  if (r.gp || r.sp || r.cp) effects.push({ type: 'giveGold', gp: r.gp ?? 0, sp: r.sp ?? 0, cp: r.cp ?? 0 });
  for (const it of r.items ?? []) effects.push({ type: 'giveItem', id: it.id, qty: it.qty ?? 1 });
  effects.push(...(def.onComplete ?? []));
  return { state: next, effects, events: [{ key: 'evento.mision_completada', params: { title: def.title } }] };
}

/** Avanza a la siguiente etapa (o a la indicada). Pasar de la última etapa completa la misión. */
export function advanceQuest(state, id, toStage) {
  const def = getQuest(id);
  if (!def) throw new Error(`Misión desconocida: ${id}`);
  const q = state.quests?.[id];
  if (!q || q.status !== 'active') return noop(state);
  const target = toStage ?? q.stage + 1;
  if (target >= def.stages.length) return completeQuest(state, id);
  const next = structuredClone(state);
  next.quests[id].stage = target;
  return {
    state: next,
    effects: def.stages[target].onEnter ?? [],
    events: [{ key: 'evento.mision_avanzada', params: { title: def.title, objective: def.stages[target].objective } }],
  };
}

/**
 * Busca una misión activa cuya etapa actual ya cumpla `complete` y la avanza.
 * Devuelve el primer avance encontrado o null.
 */
export function findAutoAdvance(state) {
  for (const [id, q] of Object.entries(state.quests ?? {})) {
    if (q.status !== 'active') continue;
    const stage = currentStage(state, id);
    if (stage?.complete?.length && meetsRequirements(state, stage.complete)) return advanceQuest(state, id);
  }
  return null;
}
