// Requisitos declarativos usados en datos (salidas, diálogos, misiones, puntos de interés).
// Forma: {"type": "hasFlag", "flag": "x"}. Una lista significa "todos".

import { skillCheck } from './rules.js';
import { getCount } from './inventory.js';

export const REQUIREMENT_TYPES = [
  'hasFlag', 'notFlag', 'hasItem', 'minLevel', 'questStage', 'questStatus', 'hasGold', 'hasCompanion', 'abilityCheck',
];

export function questStatus(state, id) {
  const q = state.quests?.[id];
  return q ? q.status : 'notStarted';
}

/**
 * Evalúa un requisito. abilityCheck solo tira con ctx.roll === true (y ctx.rng);
 * en otro caso cuenta como cumplido y se marca `pending` para que la interfaz muestre la CD.
 * Devuelve {met, entry?, pending?}.
 */
export function checkRequirement(state, req, ctx = {}) {
  switch (req.type) {
    case 'hasFlag':
      return { met: !!state.flags?.[req.flag] };
    case 'notFlag':
      return { met: !state.flags?.[req.flag] };
    case 'hasItem':
      return { met: getCount(state.player, req.id) >= (req.qty ?? 1) };
    case 'minLevel':
      return { met: state.player.level >= req.level };
    case 'questStage': {
      const q = state.quests?.[req.quest];
      return { met: !!q && q.status === 'active' && q.stage === req.stage };
    }
    case 'questStatus':
      return { met: questStatus(state, req.quest) === req.status };
    case 'hasGold':
      return { met: state.player.cp >= (req.cp ?? (req.gp ?? 0) * 100) };
    case 'hasCompanion':
      return { met: !!state.companion && (!req.id || state.companion.id === req.id) };
    case 'abilityCheck': {
      if (!ctx.roll) return { met: true, pending: { skill: req.skill, dc: req.dc } };
      const entry = skillCheck(state, req.skill, req.dc, { rng: ctx.rng });
      return { met: entry.success, entry };
    }
    default:
      throw new Error(`Requisito desconocido: ${req.type}`);
  }
}

/** Evalúa una lista de requisitos (todos deben cumplirse). Devuelve {met, entries, pending}. */
export function checkRequirements(state, list, ctx = {}) {
  const entries = [];
  const pending = [];
  let met = true;
  for (const req of list ?? []) {
    const r = checkRequirement(state, req, ctx);
    if (r.entry) entries.push(r.entry);
    if (r.pending) pending.push(r.pending);
    if (!r.met) met = false;
  }
  return { met, entries, pending };
}

export function meetsRequirements(state, list) {
  return checkRequirements(state, list).met;
}
