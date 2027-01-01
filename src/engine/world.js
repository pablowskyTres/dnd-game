// Mundo abierto: partida nueva, ubicaciones, viajes, descanso, puntos de interés y tiendas.

import { getData } from './data.js';
import { rngFromState } from './rng.js';
import { scaleCompanion, restCompanion } from './companion.js';
import { applyEffects } from './effects.js';
import { meetsRequirements } from './requirements.js';
import { skillCheck } from './rules.js';
import { buyItem as buyFromShop, sellItem as sellToShop, buyPrice, sellPrice, spend, formatMoney } from './economy.js';
import { getItemDef } from './inventory.js';

export const STATE_VERSION = 1;

/** Crea el estado de una partida nueva con un personaje ya creado. */
export function newGame(character, { seed = 1 } = {}) {
  const data = getData();
  const start = data.lists.locations.find((l) => l.start) ?? data.lists.locations[0];
  const player = structuredClone(character);
  return {
    version: STATE_VERSION,
    rng: seed >>> 0,
    day: 1,
    player,
    companion: player.companionId ? scaleCompanion(player.companionId, player.level) : null,
    location: start.id,
    visited: [start.id],
    flags: {},
    quests: {},
    dialogue: null,
    combat: null,
    defeated: false,
  };
}

export function getLocation(state) {
  return getData().locations[state.location];
}

function present(state, entry) {
  const req = typeof entry === 'string' ? null : entry.requires;
  return !req || meetsRequirements(state, req);
}

/** Salidas de la ubicación actual: {to, name, available, locked}. Las salidas con `hidden` sin cumplir se omiten. */
export function getExits(state) {
  const data = getData();
  return getLocation(state).exits
    .filter((x) => !x.hidden || meetsRequirements(state, x.requires))
    .map((x) => {
      const available = meetsRequirements(state, x.requires);
      return { to: x.to, name: x.label ?? data.locations[x.to].name, available, locked: !available, lockedText: x.lockedText ?? null };
    });
}

export function getNpcsHere(state) {
  const npcs = getData().npcs;
  return getLocation(state).npcs?.filter((n) => present(state, n)).map((n) => npcs[typeof n === 'string' ? n : n.id]) ?? [];
}

const doneFlag = (state, pointId) => `hecho:${state.location}:${pointId}`;

/** Puntos de interés visibles en la ubicación actual. */
export function getPoints(state) {
  return (getLocation(state).points ?? [])
    .filter((p) => meetsRequirements(state, p.requires))
    .map((p) => {
      const done = !!state.flags[doneFlag(state, p.id)];
      const check = p.check ? { skill: p.check.skill, dc: p.check.dc } : null;
      return { id: p.id, name: p.name, description: p.description, done, available: !done || p.once === false, check };
    });
}

export function getShop(state) {
  return getLocation(state).shop ?? null;
}

export function describeScene(state) {
  const loc = getLocation(state);
  return {
    id: loc.id, name: loc.name, description: loc.description, canRest: !!loc.restAllowed, restCost: loc.restCost ?? 0,
    exits: getExits(state), npcs: getNpcsHere(state), points: getPoints(state), shop: getShop(state),
  };
}

function finish(state, rng, own) {
  if (own) state.rng = rng.getState();
  return state;
}

function pickWeighted(table, rng) {
  const total = table.reduce((n, t) => n + (t.weight ?? 1), 0);
  let r = rng.int(1, total);
  for (const t of table) {
    r -= t.weight ?? 1;
    if (r <= 0) return t;
  }
  return table[table.length - 1];
}

/**
 * Viaja por una salida de la ubicación actual. Aplica onFirstVisit/onEnter y puede
 * provocar un encuentro aleatorio. Devuelve {state, events, entries, error, encounter}.
 * Errores: combate_activo, sin_salida, salida_bloqueada.
 */
export function travel(state, to, ctx = {}) {
  if (state.combat) return { state, events: [], entries: [], error: 'combate_activo' };
  const exit = getLocation(state).exits.find((x) => x.to === to);
  if (!exit) return { state, events: [], entries: [], error: 'sin_salida' };
  if (!meetsRequirements(state, exit.requires)) return { state, events: [], entries: [], error: 'salida_bloqueada' };
  const own = !ctx.rng;
  const rng = ctx.rng ?? rngFromState(state);
  const dest = getData().locations[to];
  const first = !state.visited.includes(to);
  const effects = [{ type: 'moveTo', location: to }];
  if (first) effects.push(...(dest.onFirstVisit ?? []));
  effects.push(...(dest.onEnter ?? []));
  let r = applyEffects({ ...state, dialogue: null }, effects, { rng });
  const events = [...r.events];
  const entries = [...r.entries];
  let encounter = null;
  const enc = dest.encounter;
  if (enc && !r.state.combat && rng.int(1, 100) <= enc.chance) {
    encounter = pickWeighted(enc.table, rng);
    const started = applyEffects(r.state, [{ type: 'startCombat', enemies: encounter.enemies, onVictory: encounter.onVictory }], { rng });
    r = started;
    events.push({ key: 'evento.encuentro', params: { enemies: encounter.enemies.map((id) => getData().enemies[id].name).join(', ') } }, ...started.events);
  }
  return { state: finish(r.state, rng, own), events, entries, error: null, encounter };
}

/** Descansa: recupera PG, usos de habilidades y compañero. Errores: descanso_no_permitido, fondos_insuficientes, combate_activo. */
export function rest(state) {
  const loc = getLocation(state);
  if (state.combat) return { state, events: [], error: 'combate_activo' };
  if (!loc.restAllowed) return { state, events: [], error: 'descanso_no_permitido' };
  const next = structuredClone(state);
  if (loc.restCost) {
    const paid = spend(next.player, loc.restCost);
    if (!paid.ok) return { state, events: [], error: 'fondos_insuficientes' };
    next.player = paid.character;
  }
  next.player.hp = next.player.maxHp;
  for (const a of next.player.abilities) a.uses = a.maxUses;
  next.companion = restCompanion(next.companion);
  next.day += 1;
  next.defeated = false;
  return { state: next, events: [{ key: 'evento.descanso', params: { hp: next.player.hp } }], error: null };
}

/**
 * Interactúa con un punto de interés. Errores: sin_punto, requisitos, ya_hecho, combate_activo.
 * Devuelve {state, events, entries, error, check}.
 */
export function interact(state, pointId, ctx = {}) {
  const fail = (error) => ({ state, events: [], entries: [], error, check: null });
  if (state.combat) return fail('combate_activo');
  const point = (getLocation(state).points ?? []).find((p) => p.id === pointId);
  if (!point) return fail('sin_punto');
  if (!meetsRequirements(state, point.requires)) return fail('requisitos');
  const flag = doneFlag(state, pointId);
  if (state.flags[flag] && point.once !== false) return { ...fail('ya_hecho'), events: [{ key: 'evento.ya_hecho', params: {} }] };
  const own = !ctx.rng;
  const rng = ctx.rng ?? rngFromState(state);
  const entries = [];
  let list;
  let check = null;
  let finalOutcome = true;
  if (point.check) {
    check = skillCheck(state, point.check.skill, point.check.dc, { rng });
    entries.push(check);
    list = check.success ? point.check.success ?? [] : point.check.failure ?? [];
    finalOutcome = check.success || point.check.retry === false;
  } else {
    list = point.effects ?? [];
  }
  const effects = [...list];
  if (finalOutcome) effects.push({ type: 'setFlag', flag });
  const r = applyEffects(state, effects, { rng });
  const events = [{ key: check?.success === false ? 'evento.tirada_fallo' : check ? 'evento.tirada_exito' : 'evento.mensaje', params: { text: point.text ?? point.name, skill: check?.label, total: check?.total, dc: check?.dc } }, ...r.events];
  return { state: finish(r.state, rng, own), events, entries: [...entries, ...r.entries], error: null, check };
}

// --- Tiendas ---

/** Artículos en venta en la ubicación actual, con precio formateado. */
export function getShopStock(state) {
  const shop = getShop(state);
  if (!shop) return [];
  return shop.stock.map((s) => {
    const def = getItemDef(s.id);
    const price = buyPrice(shop, s.id);
    return { id: s.id, name: def.name, price, priceText: formatMoney(price), sellable: false };
  });
}

/** Objetos del jugador que la tienda compra, con su precio de venta. */
export function getSellList(state) {
  if (!getShop(state)) return [];
  return state.player.inventory
    .map((e) => ({ id: e.id, name: getItemDef(e.id).name, qty: e.qty, price: sellPrice(e.id) }))
    .filter((e) => e.price !== null && e.price > 0);
}

export function buyHere(state, itemId, qty = 1) {
  const shop = getShop(state);
  if (!shop) return { state, events: [], error: 'sin_tienda' };
  const r = buyFromShop(state.player, shop, itemId, qty);
  if (!r.ok) return { state, events: [], error: r.error };
  const next = { ...structuredClone(state), player: r.character };
  return { state: next, events: [{ key: 'evento.compra', params: { name: getItemDef(itemId).name, qty, cost: formatMoney(r.cost) } }], error: null };
}

export function sellHere(state, itemId, qty = 1) {
  if (!getShop(state)) return { state, events: [], error: 'sin_tienda' };
  const r = sellToShop(state.player, itemId, qty);
  if (!r.ok) return { state, events: [], error: r.error };
  const next = { ...structuredClone(state), player: r.character };
  return { state: next, events: [{ key: 'evento.venta', params: { name: getItemDef(itemId).name, qty, gained: formatMoney(r.gained) } }], error: null };
}
