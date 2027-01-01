// Intérprete de efectos declarativos. Cada efecto es un objeto {"type": ..., ...}
// y el resultado es un estado nuevo más eventos para la interfaz ({key, params}).
// Los requisitos viven en requirements.js y se reexportan aquí.

import { getData } from './data.js';
import { rngFromState } from './rng.js';
import { addItem, removeItem, getItemDef, recomputeDerived } from './inventory.js';
import { earn, toCopper, formatMoney } from './economy.js';
import { awardXp } from './leveling.js';
import { startCombat, performAction } from './combat.js';
import { scaleCompanion, rescaleCompanion } from './companion.js';
import * as quests from './quests.js';
import { checkRequirements } from './requirements.js';

export { checkRequirement, checkRequirements, meetsRequirements, REQUIREMENT_TYPES } from './requirements.js';

export const EFFECT_TYPES = [
  'setFlag', 'clearFlag', 'giveItem', 'removeItem', 'giveGold', 'takeGold', 'giveXp', 'startQuest', 'advanceQuest',
  'completeQuest', 'startCombat', 'moveTo', 'heal', 'recruitCompanion', 'adjustCompanion', 'if', 'say',
];

/** Claves i18n de los eventos que generan los efectos (se validan contra data/i18n/es.json). */
export const EVENT_KEYS = [
  'evento.objeto_ganado', 'evento.objeto_perdido', 'evento.oro_ganado', 'evento.oro_perdido', 'evento.xp_ganado',
  'evento.sube_nivel', 'evento.mejora_pendiente', 'evento.mision_iniciada', 'evento.mision_avanzada',
  'evento.mision_completada', 'evento.combate_inicia', 'evento.viaje', 'evento.curacion', 'evento.companero_se_une',
  'evento.companero_cura', 'evento.mensaje', 'evento.descanso', 'evento.compra', 'evento.venta', 'evento.encuentro',
  'evento.tirada_exito', 'evento.tirada_fallo', 'evento.ya_hecho', 'evento.derrota', 'evento.combate_termina',
];

const event = (out, key, params = {}) => out.events.push({ key, params });

function itemName(id) {
  return getItemDef(id)?.name ?? id;
}

function goldOf(e) {
  return e.cp !== undefined && e.gp === undefined && e.sp === undefined ? e.cp : toCopper(e);
}

function giveXpTo(ref, amount, out) {
  const r = awardXp(ref.s.player, amount);
  ref.s.player = r.character;
  event(out, 'evento.xp_ganado', { amount });
  for (const d of r.details) {
    event(out, 'evento.sube_nivel', { level: d.level, hp: d.hpGain });
    if (d.pending.length) event(out, 'evento.mejora_pendiente', { level: d.level });
  }
  if (r.levelsGained.length && ref.s.companion) ref.s.companion = rescaleCompanion(ref.s.companion, ref.s.player.level);
}

function applyOne(ref, e, ctx, out) {
  const s = ref.s;
  switch (e.type) {
    case 'setFlag':
      s.flags[e.flag] = e.value === undefined ? true : e.value;
      break;
    case 'clearFlag':
      delete s.flags[e.flag];
      break;
    case 'giveItem': {
      const qty = e.qty ?? 1;
      const r = addItem(s.player, e.id, qty);
      if (!r.ok) throw new Error(`giveItem: ${r.error} (${e.id})`);
      s.player = r.character;
      event(out, 'evento.objeto_ganado', { name: itemName(e.id), qty });
      break;
    }
    case 'removeItem': {
      const qty = e.qty ?? 1;
      const r = removeItem(s.player, e.id, qty);
      if (r.ok) {
        s.player = r.character;
        event(out, 'evento.objeto_perdido', { name: itemName(e.id), qty });
      }
      break;
    }
    case 'giveGold': {
      const cp = goldOf(e);
      s.player = earn(s.player, cp).character;
      event(out, 'evento.oro_ganado', { amount: formatMoney(cp) });
      break;
    }
    case 'takeGold': {
      const cp = Math.min(goldOf(e), s.player.cp);
      s.player = { ...s.player, cp: s.player.cp - cp };
      event(out, 'evento.oro_perdido', { amount: formatMoney(cp) });
      break;
    }
    case 'giveXp':
      giveXpTo(ref, e.amount, out);
      break;
    case 'startQuest':
    case 'advanceQuest':
    case 'completeQuest': {
      const fn = { startQuest: quests.startQuest, advanceQuest: quests.advanceQuest, completeQuest: quests.completeQuest }[e.type];
      const r = e.type === 'advanceQuest' ? fn(s, e.id, e.stage) : fn(s, e.id);
      ref.s = r.state;
      for (const ev of r.events) out.events.push(ev);
      applyList(ref, r.effects, ctx, out);
      break;
    }
    case 'startCombat': {
      if (s.combat && s.combat.status === 'active') break;
      s.combat = startCombat(s, e.enemies, ctx.rng, { onVictory: e.onVictory, onDefeat: e.onDefeat, onFlee: e.onFlee, canFlee: e.canFlee });
      const names = e.enemies.map((id) => getData().enemies[id].name).join(', ');
      event(out, 'evento.combate_inicia', { enemies: names });
      break;
    }
    case 'moveTo':
      if (!getData().locations[e.location]) throw new Error(`moveTo: ubicación desconocida ${e.location}`);
      s.location = e.location;
      if (!s.visited.includes(e.location)) s.visited.push(e.location);
      event(out, 'evento.viaje', { location: getData().locations[e.location].name });
      break;
    case 'heal': {
      const p = s.player;
      const amount = e.full ? p.maxHp : e.amount ?? 0;
      const before = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + amount);
      event(out, 'evento.curacion', { amount: p.hp - before });
      if (e.companion && s.companion) s.companion.hp = Math.min(s.companion.maxHp, s.companion.hp + (e.full ? s.companion.maxHp : amount));
      break;
    }
    case 'recruitCompanion':
      s.companion = scaleCompanion(e.id, s.player.level);
      s.player.companionId = e.id;
      event(out, 'evento.companero_se_une', { name: s.companion.name });
      break;
    case 'adjustCompanion':
      if (s.companion) {
        s.companion.hp = Math.max(0, Math.min(s.companion.maxHp, s.companion.hp + (e.hp ?? 0)));
        if (e.hp > 0) event(out, 'evento.companero_cura', { name: s.companion.name, amount: e.hp });
      }
      break;
    case 'if': {
      const r = checkRequirements(s, e.requires, { roll: true, rng: ctx.rng });
      out.entries.push(...r.entries);
      applyList(ref, r.met ? e.then ?? [] : e.else ?? [], ctx, out);
      break;
    }
    case 'say':
      event(out, 'evento.mensaje', { text: e.text });
      break;
    default:
      throw new Error(`Efecto desconocido: ${e.type}`);
  }
}

function applyList(ref, list, ctx, out) {
  for (const e of list ?? []) applyOne(ref, e, ctx, out);
}

function settleQuests(ref, ctx, out) {
  for (let i = 0; i < 20; i++) {
    const r = quests.findAutoAdvance(ref.s);
    if (!r) return;
    ref.s = r.state;
    for (const ev of r.events) out.events.push(ev);
    applyList(ref, r.effects, ctx, out);
  }
}

/**
 * Aplica una lista de efectos sin modificar el estado recibido.
 * ctx.rng es opcional: si falta se usa state.rng y se guarda el nuevo estado del RNG.
 * Devuelve {state, events, entries} (entries son tiradas de comprobaciones internas).
 */
export function applyEffects(state, effects, ctx = {}) {
  const ref = { s: structuredClone(state) };
  const own = !ctx.rng;
  const c = { ...ctx, rng: ctx.rng ?? rngFromState(ref.s) };
  const out = { events: [], entries: [] };
  applyList(ref, Array.isArray(effects) ? effects : [effects], c, out);
  settleQuests(ref, c, out);
  if (own) ref.s.rng = c.rng.getState();
  return { state: ref.s, events: out.events, entries: out.entries };
}

export function applyEffect(state, effect, ctx = {}) {
  return applyEffects(state, [effect], ctx);
}

/**
 * Cierra un combate terminado: vuelca PG y usos en el personaje, entrega recompensas
 * (XP, oro, botín) y aplica onVictory/onDefeat/onFlee. Sin combate terminado no hace nada.
 */
export function resolveCombat(state, ctx = {}) {
  const combat = state.combat;
  if (!combat || combat.status === 'active') return { state, events: [], entries: [] };
  const ref = { s: structuredClone(state) };
  const own = !ctx.rng;
  const c = { ...ctx, rng: ctx.rng ?? rngFromState(ref.s) };
  const out = { events: [], entries: [] };
  const player = combat.combatants.find((x) => x.id === 'player');
  const comp = combat.combatants.find((x) => x.id === 'companion');
  ref.s.player = structuredClone(combat.character);
  ref.s.player.hp = player.hp;
  if (comp && ref.s.companion) {
    ref.s.companion.hp = comp.hp;
    ref.s.companion.specialUses = comp.specialUses;
  }
  ref.s.combat = null;
  event(out, 'evento.combate_termina', { status: combat.status });
  if (combat.status === 'victory') {
    if (ref.s.companion && ref.s.companion.hp <= 0) ref.s.companion.hp = 1;
    const r = combat.rewards;
    if (r.cp) {
      ref.s.player = earn(ref.s.player, r.cp).character;
      event(out, 'evento.oro_ganado', { amount: formatMoney(r.cp) });
    }
    for (const it of r.items) applyList(ref, [{ type: 'giveItem', id: it.id, qty: it.qty }], c, out);
    if (r.xp) giveXpTo(ref, r.xp, out);
    applyList(ref, combat.onVictory, c, out);
  } else if (combat.status === 'fled') {
    applyList(ref, combat.onFlee, c, out);
  } else if (combat.status === 'defeat') {
    ref.s.defeated = true;
    event(out, 'evento.derrota');
    applyList(ref, combat.onDefeat, c, out);
  }
  recomputeDerived(ref.s.player);
  settleQuests(ref, c, out);
  if (own) ref.s.rng = c.rng.getState();
  return { state: ref.s, events: out.events, entries: out.entries };
}

/**
 * Acción del jugador en combate a nivel de partida: ejecuta performAction, guarda el
 * RNG y, si el combate terminó, lo resuelve. Devuelve {state, entries, events, error, over, combat}; `combat` es el combate tras la acción
 * (con `rewards` y `status` finales si terminó).
 */
export function combatStep(state, action, ctx = {}) {
  if (!state.combat) return { state, entries: [], events: [], error: 'sin_combate', over: false, combat: null };
  const rng = ctx.rng ?? rngFromState(state);
  const r = performAction(state.combat, action, rng);
  if (r.error) return { state, entries: [], events: [], error: r.error, over: false, combat: state.combat };
  let next = { ...structuredClone(state), combat: r.combat };
  let events = [...r.events];
  let entries = [...r.entries];
  let over = false;
  if (r.combat.status !== 'active') {
    const res = resolveCombat(next, { rng });
    next = res.state;
    events = events.concat(res.events);
    entries = entries.concat(res.entries);
    over = true;
  }
  if (!ctx.rng) next.rng = rng.getState();
  return { state: next, entries, events, error: null, over, combat: r.combat };
}
