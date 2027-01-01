// Combate por turnos como máquina de estados pura. El estado es JSON plano.
// Cada tirada devuelve una entrada estructurada {type, label, expr, rolls, modifier, total, ...}.

import { getData } from './data.js';
import { roll, rollD20 } from './dice.js';
import { abilityModifier, proficiencyBonus, skillCheck } from './rules.js';
import { getAttackProfile, useItem, getItemDef, getCount } from './inventory.js';

export const COMBAT_EVENT_KEYS = [
  'combate.derrotado', 'combate.defiende', 'combate.huye', 'combate.huida_fallida', 'combate.victoria',
  'combate.derrota', 'combate.companero_cae', 'combate.usa_habilidad', 'combate.estado_aplicado',
];

const MAX_AI_STEPS = 200;

const byId = (c, id) => c.combatants.find((x) => x.id === id);
const livingSide = (c, side) => c.combatants.filter((x) => x.side === side && !x.down);
const playerOf = (c) => byId(c, 'player');

export function getCombatant(combat, id) {
  return byId(combat, id);
}

export function currentActor(combat) {
  return byId(combat, combat.order[combat.turnIndex]);
}

export function isPlayerTurn(combat) {
  return combat.status === 'active' && currentActor(combat)?.id === 'player';
}

export function effectiveAc(combatant) {
  return combatant.ac + combatant.statuses.reduce((n, s) => n + (s.acBonus ?? 0), 0);
}

function emit(out, item) {
  out.log.push(item);
}

function event(out, key, params = {}) {
  emit(out, { type: 'event', key, params });
}

function rollEntry(type, label, r, extra = {}) {
  return { type, label, expr: r.expr, rolls: r.rolls, modifier: r.modifier, total: r.total, ...extra };
}

/** Tira iniciativa (d20 + bonificador) de cada combatiente. Devuelve las entradas. */
export function rollInitiative(combatants, rng) {
  const entries = [];
  for (const c of combatants) {
    const d = rollD20(rng);
    c.initiative = d.natural + c.initiativeBonus;
    entries.push({ type: 'initiative', label: c.name, actor: c.id, expr: '1d20', rolls: d.rolls, natural: d.natural, modifier: c.initiativeBonus, total: c.initiative });
  }
  return entries;
}

function playerCombatant(character) {
  return {
    id: 'player', name: character.name, side: 'player', kind: 'player', hp: character.hp, maxHp: character.maxHp, ac: character.ac,
    initiativeBonus: abilityModifier(character.abilityScores.dex), initiative: 0, defending: false, statuses: [],
    resistances: [...(character.resistances ?? [])], down: character.hp <= 0, specialUses: null,
    portraitSeed: character.portraitSeed, appearance: character.appearance,
  };
}

function companionCombatant(comp) {
  return {
    id: 'companion', name: comp.name, side: 'player', kind: 'companion', companionId: comp.id, hp: comp.hp, maxHp: comp.maxHp, ac: comp.ac,
    initiativeBonus: 2, initiative: 0, defending: false, statuses: [], resistances: [], down: comp.hp <= 0,
    attack: comp.attack, special: comp.special, specialUses: comp.specialUses, portraitSeed: comp.portraitSeed, appearance: comp.appearance,
    animal: comp.animal, companionKind: comp.kind,
  };
}

function enemyCombatant(def, instanceId, name) {
  return {
    id: instanceId, name, side: 'enemy', kind: 'enemy', enemyId: def.id, hp: def.hp, maxHp: def.hp, ac: def.ac,
    initiativeBonus: def.initiativeBonus ?? 0, initiative: 0, defending: false, statuses: [], resistances: [...(def.resistances ?? [])],
    down: false, attack: def.attack, special: def.special ?? null, specialUses: def.special ? (def.special.uses === undefined ? 1 : def.special.uses) : null,
    xp: def.xp ?? 0, cp: def.cp ?? 0, loot: def.loot ?? [], boss: !!def.boss, noFlee: !!def.noFlee,
    portraitSeed: def.portraitSeed, appearance: def.appearance ?? null, portrait: def.portrait ?? null,
  };
}

/**
 * Crea el combate a partir del estado de partida. `opts` admite onVictory/onDefeat/onFlee
 * (listas de efectos) y canFlee. Si el primero en actuar no es el jugador, los enemigos
 * actúan hasta que le toque al jugador.
 */
export function startCombat(state, enemyIds, rng, opts = {}) {
  const data = getData();
  const combatants = [playerCombatant(state.player)];
  if (state.companion) combatants.push(companionCombatant(state.companion));
  const counts = {};
  for (const id of enemyIds) counts[id] = (counts[id] ?? 0) + 1;
  const seen = {};
  for (const id of enemyIds) {
    const def = data.enemies[id];
    if (!def) throw new Error(`Enemigo desconocido: ${id}`);
    seen[id] = (seen[id] ?? 0) + 1;
    const name = counts[id] > 1 ? `${def.name} ${seen[id]}` : def.name;
    combatants.push(enemyCombatant(def, `${id}_${seen[id]}`, name));
  }
  const initiative = rollInitiative(combatants, rng);
  const sideRank = (x) => (x.side === 'player' ? 0 : 1);
  const order = combatants
    .map((x, i) => ({ x, i }))
    .sort((a, b) => b.x.initiative - a.x.initiative || b.x.initiativeBonus - a.x.initiativeBonus || sideRank(a.x) - sideRank(b.x) || a.i - b.i)
    .map(({ x }) => x.id);
  const canFlee = opts.canFlee ?? !combatants.some((x) => x.noFlee);
  const combat = {
    round: 1, turnIndex: 0, order, combatants, log: [...initiative], status: 'active', rewards: null,
    character: structuredClone(state.player), canFlee,
    onVictory: opts.onVictory ?? [], onDefeat: opts.onDefeat ?? [], onFlee: opts.onFlee ?? [],
  };
  const out = { log: [] };
  runAi(combat, rng, out);
  combat.log.push(...out.log);
  return combat;
}

function splitLog(out) {
  return {
    entries: out.log.filter((x) => x.type !== 'event'),
    events: out.log.filter((x) => x.type === 'event').map(({ key, params }) => ({ key, params })),
    log: out.log,
  };
}

function resisted(target, amount, damageType) {
  const all = [...target.resistances, ...target.statuses.flatMap((s) => s.resist ?? [])];
  return damageType && all.includes(damageType) ? Math.floor(amount / 2) : amount;
}

function applyDamage(c, target, raw, damageType, out) {
  const applied = Math.max(0, resisted(target, raw, damageType));
  target.hp = Math.max(0, target.hp - applied);
  if (target.hp === 0 && !target.down) {
    target.down = true;
    event(out, target.kind === 'companion' ? 'combate.companero_cae' : 'combate.derrotado', { name: target.name });
  }
  if (target.id === 'player') c.character.hp = target.hp;
  return applied;
}

function damageBonusOf(actor) {
  return actor.statuses.reduce((n, s) => n + (s.damageBonus ?? 0), 0);
}

/**
 * Resuelve un ataque con tirada contra la CA. spec = {name, bonus, damage, damageType, melee, extra:[{expr, damageType}], autoHit}.
 */
function attackRoll(c, attacker, target, spec, rng, out) {
  let entry = null;
  let crit = false;
  let hit = true;
  if (!spec.autoHit) {
    const d = rollD20(rng, { disadvantage: target.defending });
    const ac = effectiveAc(target);
    const total = d.natural + spec.bonus;
    crit = d.natural === 20;
    hit = crit || (d.natural !== 1 && total >= ac);
    entry = {
      type: 'attack', label: `${attacker.name}: ${spec.name}`, actor: attacker.id, target: target.id,
      expr: '1d20', rolls: d.rolls, natural: d.natural, mode: d.mode, modifier: spec.bonus, total, ac, hit, crit,
      damage: 0, damageType: spec.damageType,
    };
    emit(out, entry);
    if (!hit) return entry;
  }
  const parts = [];
  const main = roll(spec.damage, rng, { crit });
  if (spec.melee) {
    const bonus = damageBonusOf(attacker);
    main.modifier += bonus;
    main.total += bonus;
  }
  parts.push({ r: main, type: spec.damageType });
  for (const ex of spec.extra ?? []) parts.push({ r: roll(ex.expr, rng, { crit }), type: ex.damageType ?? spec.damageType });
  let applied = 0;
  let raw = 0;
  for (const p of parts) {
    const amount = Math.max(0, p.r.total);
    raw += amount;
    const dealt = applyDamage(c, target, amount, p.type, out);
    applied += dealt;
    emit(out, rollEntry('damage', `${attacker.name}: ${spec.name}`, p.r, { actor: attacker.id, target: target.id, damageType: p.type, crit, autoHit: !!spec.autoHit, damage: dealt }));
  }
  if (entry) {
    entry.damage = applied;
    entry.rawDamage = raw;
  }
  return entry ?? { type: 'damage', damage: applied };
}

function healRoll(c, healer, target, label, expr, rng, out) {
  const r = roll(expr, rng);
  const before = target.hp;
  target.hp = Math.min(target.maxHp, target.hp + Math.max(0, r.total));
  if (target.hp > 0) target.down = false;
  if (target.id === 'player') c.character.hp = target.hp;
  emit(out, rollEntry('heal', label, r, { actor: healer.id, target: target.id, healed: target.hp - before }));
}

function checkEnd(c, rng, out) {
  if (c.status !== 'active') return true;
  if (playerOf(c).hp <= 0) {
    c.status = 'defeat';
    event(out, 'combate.derrota');
    return true;
  }
  if (livingSide(c, 'enemy').length === 0) {
    c.status = 'victory';
    const enemies = c.combatants.filter((x) => x.side === 'enemy');
    const items = [];
    for (const e of enemies) {
      for (const drop of e.loot) {
        if (rng.int(1, 100) <= (drop.chance ?? 100)) items.push({ id: drop.id, qty: drop.qty ?? 1 });
      }
    }
    c.rewards = { xp: enemies.reduce((n, e) => n + e.xp, 0), cp: enemies.reduce((n, e) => n + e.cp, 0), items };
    event(out, 'combate.victoria');
    return true;
  }
  return false;
}

function tickStatuses(actor) {
  actor.statuses = actor.statuses
    .map((s) => (s.rounds === null || s.rounds === undefined ? s : { ...s, rounds: s.rounds - 1 }))
    .filter((s) => s.rounds === null || s.rounds === undefined || s.rounds > 0);
}

function endTurn(c) {
  tickStatuses(currentActor(c));
  c.turnIndex += 1;
  if (c.turnIndex >= c.order.length) {
    c.turnIndex = 0;
    c.round += 1;
  }
}

function pickLowestHp(list) {
  return list.reduce((best, x) => (best === null || x.hp < best.hp ? x : best), null);
}

/** `specialUses: null` significa usos ilimitados (igual que `uses: null` en las habilidades del jugador). */
function hasUses(actor) {
  return actor.specialUses === null || actor.specialUses > 0;
}

function aiAct(c, actor, rng, out) {
  if (actor.side === 'enemy') {
    const target = pickLowestHp(livingSide(c, 'player'));
    if (!target) return;
    let spec = { name: actor.attack.name, bonus: actor.attack.toHit, damage: actor.attack.damage, damageType: actor.attack.damageType, melee: true };
    if (actor.special && hasUses(actor)) {
      if (actor.specialUses !== null) actor.specialUses -= 1;
      const s = actor.special;
      spec = { name: s.name, bonus: s.toHit, damage: s.damage, damageType: s.damageType, melee: true };
    }
    attackRoll(c, actor, target, spec, rng, out);
    return;
  }
  // Compañero
  const player = playerOf(c);
  const sp = actor.special;
  if (sp && sp.kind === 'heal' && hasUses(actor) && player.hp * 2 <= player.maxHp) {
    if (actor.specialUses !== null) actor.specialUses -= 1;
    healRoll(c, actor, player, sp.name, sp.dice, rng, out);
    return;
  }
  const target = pickLowestHp(livingSide(c, 'enemy'));
  if (!target) return;
  let spec = { name: actor.attack.name, bonus: actor.attack.toHit, damage: actor.attack.damage, damageType: actor.attack.damageType, melee: true };
  if (sp && sp.kind === 'attack' && hasUses(actor)) {
    if (actor.specialUses !== null) actor.specialUses -= 1;
    spec = { name: sp.name, bonus: sp.toHit, damage: sp.damage, damageType: sp.damageType, melee: true };
  }
  attackRoll(c, actor, target, spec, rng, out);
}

/** Avanza turnos automáticos hasta que le toque al jugador o termine el combate. */
function runAi(c, rng, out) {
  for (let i = 0; i < MAX_AI_STEPS && c.status === 'active'; i++) {
    if (checkEnd(c, rng, out)) return;
    const actor = currentActor(c);
    if (actor.down) {
      endTurn(c);
      continue;
    }
    actor.defending = false;
    if (actor.id === 'player') return;
    aiAct(c, actor, rng, out);
    if (checkEnd(c, rng, out)) return;
    endTurn(c);
  }
}

function abilityLevelDamage(def, level) {
  let dmg = def.damage;
  for (const [lv, expr] of Object.entries(def.damageAtLevel ?? {})) if (level >= Number(lv)) dmg = expr;
  return dmg;
}

function abilityEntry(character, id) {
  return character.abilities.find((a) => a.id === id);
}

/** Acciones disponibles para un combatiente (solo tiene sentido para el jugador en su turno). */
export function getAvailableActions(combat, actorId) {
  if (combat.status !== 'active' || actorId !== 'player' || !isPlayerTurn(combat)) return [];
  const data = getData();
  const ch = combat.character;
  const cls = data.classes[ch.classId];
  const enemies = livingSide(combat, 'enemy').map((x) => x.id);
  const allies = combat.combatants.filter((x) => x.side === 'player' && x.hp < x.maxHp).map((x) => x.id);
  const actions = [{ type: 'attack', targets: enemies }];
  for (const def of cls.abilities) {
    const have = abilityEntry(ch, def.id);
    if (!have) continue;
    const enabled = have.uses === null || have.uses > 0;
    const targets = def.kind === 'heal' ? allies : def.kind === 'buff' ? ['player'] : enemies;
    actions.push({ type: 'ability', abilityId: def.id, name: def.name, kind: def.kind, usesLeft: have.uses, maxUses: have.maxUses, enabled, targets });
  }
  for (const entry of ch.inventory) {
    const def = getItemDef(entry.id);
    if (def?.kind === 'consumable') actions.push({ type: 'useItem', itemId: entry.id, name: def.name, qty: entry.qty });
  }
  actions.push({ type: 'defend' });
  actions.push({ type: 'flee', enabled: combat.canFlee });
  return actions;
}

function firstEnemy(c) {
  return livingSide(c, 'enemy')[0];
}

function resolveAbility(c, actor, action, rng, out) {
  const data = getData();
  const ch = c.character;
  const def = data.classes[ch.classId].abilities.find((a) => a.id === action.abilityId);
  const have = def && abilityEntry(ch, def.id);
  if (!def || !have || def.minLevel > ch.level) return 'habilidad_desconocida';
  if (have.uses !== null && have.uses <= 0) return 'sin_usos';
  const target = action.targetId ? byId(c, action.targetId) : null;

  if (def.kind === 'attack' || def.kind === 'weaponStrike') {
    const foe = target ?? firstEnemy(c);
    if (!foe || foe.side !== 'enemy' || foe.down) return 'objetivo_invalido';
    let spec;
    if (def.kind === 'attack') {
      const mod = abilityModifier(ch.abilityScores[def.ability ?? 'int']);
      spec = { name: def.name, bonus: mod + proficiencyBonus(ch.level), damage: abilityLevelDamage(def, ch.level), damageType: def.damageType, melee: false, autoHit: !!def.autoHit };
    } else {
      const p = getAttackProfile(ch);
      if (def.weaponReq === 'finesseOrRanged' && !(p.ranged || p.properties.includes('finesse'))) return 'arma_no_valida';
      const die = /^(\d+)d(\d+)$/.exec(def.bonusDice);
      const n = def.scaling === 'halfLevel' ? Math.ceil(ch.level / 2) : parseInt(die[1], 10);
      spec = {
        name: def.name, bonus: p.attackBonus, damage: p.damage, damageType: p.damageType, melee: p.melee,
        extra: [{ expr: `${n}d${die[2]}`, damageType: def.bonusDamageType ?? p.damageType }],
      };
    }
    if (have.uses !== null) have.uses -= 1;
    event(out, 'combate.usa_habilidad', { name: def.name });
    attackRoll(c, actor, foe, spec, rng, out);
    return null;
  }
  if (def.kind === 'heal') {
    const who = target ?? actor;
    if (who.side !== 'player') return 'objetivo_invalido';
    let expr = def.dice;
    let extra = 0;
    if (def.addAbility) extra += abilityModifier(ch.abilityScores[def.addAbility]);
    if (def.plusLevel) extra += ch.level;
    if (extra) expr = `${expr}${extra > 0 ? '+' : '-'}${Math.abs(extra)}`;
    if (have.uses !== null) have.uses -= 1;
    event(out, 'combate.usa_habilidad', { name: def.name });
    healRoll(c, actor, who, def.name, expr, rng, out);
    return null;
  }
  if (def.kind === 'buff') {
    if (have.uses !== null) have.uses -= 1;
    actor.statuses = actor.statuses.filter((s) => s.id !== def.status.id);
    actor.statuses.push({ ...def.status, rounds: def.status.rounds ?? null });
    event(out, 'combate.usa_habilidad', { name: def.name });
    event(out, 'combate.estado_aplicado', { name: def.name });
    return null;
  }
  return 'habilidad_desconocida';
}

/**
 * Ejecuta la acción del jugador y luego los turnos automáticos.
 * action = {type:'attack'|'ability'|'useItem'|'defend'|'flee', targetId?, abilityId?, itemId?}.
 * Devuelve {combat, entries, events, log, error}; si hay error el combate no cambia.
 * Errores: combate_terminado, no_es_tu_turno, objetivo_invalido, habilidad_desconocida,
 * sin_usos, arma_no_valida, accion_invalida, no_tienes_objeto, no_consumible, no_huir.
 */
export function performAction(combat, action, rng) {
  const refuse = (error) => ({ combat, entries: [], events: [], log: [], error });
  if (combat.status !== 'active') return refuse('combate_terminado');
  if (!isPlayerTurn(combat)) return refuse('no_es_tu_turno');
  const c = structuredClone(combat);
  const out = { log: [] };
  const actor = playerOf(c);

  switch (action?.type) {
    case 'attack': {
      const foe = action.targetId ? byId(c, action.targetId) : firstEnemy(c);
      if (!foe || foe.side !== 'enemy' || foe.down) return refuse('objetivo_invalido');
      const p = getAttackProfile(c.character);
      attackRoll(c, actor, foe, { name: p.name, bonus: p.attackBonus, damage: p.damage, damageType: p.damageType, melee: p.melee }, rng, out);
      break;
    }
    case 'ability': {
      const err = resolveAbility(c, actor, action, rng, out);
      if (err) return refuse(err);
      break;
    }
    case 'useItem': {
      if (getCount(c.character, action.itemId) < 1) return refuse('no_tienes_objeto');
      const r = useItem(c.character, action.itemId, rng);
      if (!r.ok) return refuse(r.error);
      c.character = r.character;
      actor.hp = c.character.hp;
      for (const e of r.entries) emit(out, { ...e, actor: 'player' });
      break;
    }
    case 'defend':
      actor.defending = true;
      event(out, 'combate.defiende', { name: actor.name });
      break;
    case 'flee': {
      if (!c.canFlee) return refuse('no_huir');
      const dc = 10 + livingSide(c, 'enemy').length;
      const check = skillCheck(c.character, 'dex', dc, { rng, label: 'Huir' });
      emit(out, { ...check, type: 'flee', actor: 'player' });
      if (check.success) {
        c.status = 'fled';
        event(out, 'combate.huye', { name: actor.name });
      } else {
        event(out, 'combate.huida_fallida', { name: actor.name });
      }
      break;
    }
    default:
      return refuse('accion_invalida');
  }

  if (c.status === 'active' && !checkEnd(c, rng, out)) {
    endTurn(c);
    runAi(c, rng, out);
  }
  c.log.push(...out.log);
  return { combat: c, ...splitLog(out), error: null };
}
