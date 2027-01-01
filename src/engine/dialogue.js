// Diálogos: grafo de nodos en data/world/dialogues.json.
// Nodo: {id, text, branches?, onEnter?, choices: [{text, requires?, effects?, next?, check?}]}.
// `branches` redirige al entrar (primer {requires, next} que se cumpla).
// check: {skill, dc, success: {effects, next, text}, failure: {effects, next, text}}.

import { getData } from './data.js';
import { rngFromState } from './rng.js';
import { applyEffects } from './effects.js';
import { checkRequirements, meetsRequirements } from './requirements.js';
import { skillCheck } from './rules.js';

const MAX_REDIRECTS = 10;

function resolveNode(state, nodeId) {
  const nodes = getData().dialogues;
  let id = nodeId;
  for (let i = 0; i < MAX_REDIRECTS; i++) {
    const node = nodes[id];
    if (!node) throw new Error(`Nodo de diálogo desconocido: ${id}`);
    const branch = (node.branches ?? []).find((b) => meetsRequirements(state, b.requires));
    if (!branch) return node;
    id = branch.next;
  }
  throw new Error(`Demasiadas redirecciones desde ${nodeId}`);
}

function enter(state, npcId, nodeId, rng) {
  const node = resolveNode(state, nodeId);
  const r = applyEffects({ ...structuredClone(state), dialogue: { npcId, nodeId: node.id } }, node.onEnter ?? [], { rng });
  if (r.state.combat) r.state.dialogue = null;
  return r;
}

/** Inicia la conversación con un PNJ. Errores: sin_pnj, combate_activo. */
export function startDialogue(state, npcId, ctx = {}) {
  const npc = getData().npcs[npcId];
  if (!npc) return { state, events: [], entries: [], error: 'sin_pnj' };
  if (state.combat) return { state, events: [], entries: [], error: 'combate_activo' };
  const own = !ctx.rng;
  const rng = ctx.rng ?? rngFromState(state);
  const r = enter(state, npcId, npc.dialogue, rng);
  if (own) r.state.rng = rng.getState();
  return { state: r.state, events: r.events, entries: r.entries, error: null };
}

/** Vista del nodo actual para la interfaz (o null si no hay diálogo). */
export function getDialogueView(state) {
  if (!state.dialogue) return null;
  const data = getData();
  const npc = data.npcs[state.dialogue.npcId];
  const node = data.dialogues[state.dialogue.nodeId];
  const name = state.player.name;
  const fill = (t) => String(t).replaceAll('{jugador}', name);
  const choices = [];
  (node.choices ?? []).forEach((c, index) => {
    const r = checkRequirements(state, c.requires);
    if (!r.met) return;
    const check = c.check ? { skill: c.check.skill, dc: c.check.dc } : null;
    choices.push({ index, text: fill(c.text), check, pending: r.pending });
  });
  return { npc, nodeId: node.id, speaker: node.speaker ?? npc.name, text: fill(node.text), choices };
}

export function endDialogue(state) {
  return { ...structuredClone(state), dialogue: null };
}

/**
 * Elige una opción (índice original del nodo). Devuelve
 * {state, events, entries, error, ended, resultText, check}.
 * Errores: sin_dialogo, opcion_invalida, requisitos.
 */
export function chooseOption(state, index, ctx = {}) {
  const fail = (error) => ({ state, events: [], entries: [], error, ended: false, resultText: null, check: null });
  if (!state.dialogue) return fail('sin_dialogo');
  const { npcId, nodeId } = state.dialogue;
  const node = getData().dialogues[nodeId];
  const choice = node.choices?.[index];
  if (!choice) return fail('opcion_invalida');
  const req = checkRequirements(state, choice.requires);
  if (!req.met) return fail('requisitos');

  const own = !ctx.rng;
  const rng = ctx.rng ?? rngFromState(state);
  const entries = [];
  let effects = choice.effects ?? [];
  let next = choice.next;
  let resultText = null;
  let check = null;
  if (choice.check) {
    check = skillCheck(state, choice.check.skill, choice.check.dc, { rng });
    entries.push(check);
    const branch = (check.success ? choice.check.success : choice.check.failure) ?? {};
    effects = [...effects, ...(branch.effects ?? [])];
    next = branch.next ?? choice.next;
    resultText = branch.text ?? null;
  }
  let r = applyEffects(state, effects, { rng });
  const events = [...r.events];
  entries.push(...r.entries);
  let ended = false;
  if (r.state.combat || !next) {
    r.state.dialogue = null;
    ended = true;
  } else {
    const e = enter(r.state, npcId, next, rng);
    r = e;
    events.push(...e.events);
    entries.push(...e.entries);
    if (r.state.combat) ended = true;
  }
  if (own) r.state.rng = rng.getState();
  return { state: r.state, events, entries, error: null, ended, resultText, check };
}
