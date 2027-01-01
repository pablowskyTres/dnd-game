// Inventario, equipo, CA derivada y perfil de ataque. Todas las funciones son
// puras: devuelven personajes nuevos y no modifican el original.

import { getData } from './data.js';
import { abilityModifier, proficiencyBonus } from './rules.js';
import { roll } from './dice.js';

const clone = (x) => structuredClone(x);

export const SLOTS = ['mainHand', 'offHand', 'armor'];

export function getItemDef(id) {
  return getData().items[id];
}

export function getCount(character, id) {
  const entry = character.inventory.find((e) => e.id === id);
  return entry ? entry.qty : 0;
}

function equippedCount(character, id) {
  return SLOTS.filter((s) => character.equipped[s] === id).length;
}

function fail(character, error) {
  return { ok: false, error, character };
}

export function addItem(character, id, qty = 1) {
  if (!getItemDef(id)) return fail(character, 'objeto_desconocido');
  if (!Number.isInteger(qty) || qty < 1) return fail(character, 'cantidad_invalida');
  const next = clone(character);
  const entry = next.inventory.find((e) => e.id === id);
  if (entry) entry.qty += qty;
  else next.inventory.push({ id, qty });
  return { ok: true, character: next };
}

export function removeItem(character, id, qty = 1) {
  if (getCount(character, id) < qty || qty < 1) return fail(character, 'no_tienes_objeto');
  const next = clone(character);
  const entry = next.inventory.find((e) => e.id === id);
  entry.qty -= qty;
  if (entry.qty === 0) next.inventory = next.inventory.filter((e) => e.id !== id);
  // Si ya no quedan copias suficientes, se desequipa lo que sobre.
  while (equippedCount(next, id) > entry.qty) {
    const slot = SLOTS.find((s) => next.equipped[s] === id);
    next.equipped[slot] = null;
  }
  recomputeDerived(next);
  return { ok: true, character: next };
}

/** ¿Tiene la clase competencia con esta armadura o escudo? */
export function isProficientWithArmor(character, def) {
  const profs = getData().classes[character.classId]?.armorProf ?? [];
  return profs.includes(def.kind === 'shield' ? 'shield' : def.category);
}

function isTwoHanded(def) {
  return def.properties?.includes('two-handed');
}

function isLight(def) {
  return def.properties?.includes('light');
}

/**
 * Equipa un objeto. Ranuras: mainHand, offHand, armor.
 * Códigos de error: no_tienes_objeto, no_equipable, ranura_invalida, manos_ocupadas, arma_no_ligera, sin_competencia.
 * Las armaduras y escudos exigen competencia de clase (`armorProf`); sin ella no se equipan.
 */
export function equip(character, id, slot) {
  const def = getItemDef(id);
  if (!def || getCount(character, id) < 1) return fail(character, 'no_tienes_objeto');
  if ((def.kind === 'armor' || def.kind === 'shield') && !isProficientWithArmor(character, def)) return fail(character, 'sin_competencia');
  const next = clone(character);
  // Una copia ya equipada en otra ranura no cuenta como disponible.
  const inOtherSlot = SLOTS.filter((s) => next.equipped[s] === id && s !== slot).length;
  const target = slot ?? (def.kind === 'weapon' ? 'mainHand' : def.kind === 'shield' ? 'offHand' : def.kind === 'armor' ? 'armor' : null);

  if (def.kind === 'armor') {
    if (target !== 'armor') return fail(character, 'ranura_invalida');
    next.equipped.armor = id;
  } else if (def.kind === 'shield') {
    if (target !== 'offHand') return fail(character, 'ranura_invalida');
    const main = next.equipped.mainHand && getItemDef(next.equipped.mainHand);
    if (main && isTwoHanded(main)) return fail(character, 'manos_ocupadas');
    next.equipped.offHand = id;
  } else if (def.kind === 'weapon') {
    if (target !== 'mainHand' && target !== 'offHand') return fail(character, 'ranura_invalida');
    if (getCount(character, id) - inOtherSlot < 1) return fail(character, 'no_tienes_objeto');
    if (target === 'mainHand') {
      if (isTwoHanded(def) && next.equipped.offHand) return fail(character, 'manos_ocupadas');
      next.equipped.mainHand = id;
    } else {
      const main = next.equipped.mainHand && getItemDef(next.equipped.mainHand);
      if (isTwoHanded(def)) return fail(character, 'manos_ocupadas');
      if (!main || isTwoHanded(main)) return fail(character, 'manos_ocupadas');
      if (!isLight(def) || !isLight(main)) return fail(character, 'arma_no_ligera');
      next.equipped.offHand = id;
    }
  } else {
    return fail(character, 'no_equipable');
  }
  recomputeDerived(next);
  return { ok: true, character: next };
}

export function unequip(character, slot) {
  if (!SLOTS.includes(slot)) return fail(character, 'ranura_invalida');
  const next = clone(character);
  next.equipped[slot] = null;
  recomputeDerived(next);
  return { ok: true, character: next };
}

function dexContribution(dexMod, cap) {
  if (cap === null || cap === undefined) return dexMod;
  if (cap === 0) return 0;
  return Math.min(dexMod, cap);
}

/** Clase de armadura según armadura, escudo y defensa sin armadura. */
export function computeAc(character) {
  const data = getData();
  const dex = abilityModifier(character.abilityScores.dex);
  const armor = character.equipped.armor ? getItemDef(character.equipped.armor) : null;
  const offHand = character.equipped.offHand ? getItemDef(character.equipped.offHand) : null;
  const shield = offHand && offHand.kind === 'shield' ? offHand : null;
  let ac;
  if (armor) {
    ac = armor.acBase + dexContribution(dex, armor.dexCap) + (armor.bonus ?? 0);
  } else {
    const cls = data.classes[character.classId];
    const kind = cls?.unarmoredDefense;
    if (kind === 'barbarian') ac = 10 + dex + abilityModifier(character.abilityScores.con);
    else if (kind === 'monk' && !shield) ac = 10 + dex + abilityModifier(character.abilityScores.wis);
    else ac = 10 + dex;
  }
  if (shield) ac += shield.acBonus + (shield.bonus ?? 0);
  return ac;
}

/** Recalcula campos derivados (CA, bonificador de competencia) en el objeto recibido. */
export function recomputeDerived(character) {
  character.ac = computeAc(character);
  character.proficiencyBonus = proficiencyBonus(character.level);
  return character;
}

export function isProficientWithWeapon(character, weapon) {
  const cls = getData().classes[character.classId];
  const profs = cls.weaponProf;
  if (profs.includes(weapon.category)) return true;
  if (weapon.category === 'martial') {
    if (profs.includes('martial:light') && isLight(weapon)) return true;
    if (profs.includes('martial:finesseOrLight') && (isLight(weapon) || weapon.properties.includes('finesse'))) return true;
  }
  return false;
}

/**
 * Estadísticas de ataque del arma equipada (o desarmado).
 * Devuelve {weaponId, name, ability, attackBonus, damage, damageType, ranged, melee, properties, proficient}.
 */
export function getAttackProfile(character, slot = 'mainHand') {
  const mods = {
    str: abilityModifier(character.abilityScores.str),
    dex: abilityModifier(character.abilityScores.dex),
  };
  const pb = proficiencyBonus(character.level);
  const id = character.equipped[slot];
  const weapon = id ? getItemDef(id) : null;
  if (!weapon || weapon.kind !== 'weapon') {
    const monk = character.classId === 'monk';
    const ability = monk && mods.dex > mods.str ? 'dex' : 'str';
    const mod = mods[ability];
    const die = monk ? (character.level >= 5 ? '1d8' : '1d6') : null;
    let damage;
    if (die) damage = mod === 0 ? die : `${die}${mod > 0 ? '+' : '-'}${Math.abs(mod)}`;
    else damage = String(Math.max(1, 1 + mod));
    return {
      weaponId: null, name: 'Desarmado', ability, abilityMod: mod, proficient: true,
      attackBonus: mod + pb, damage, damageType: 'bludgeoning', ranged: false, melee: true, properties: [], bonus: 0,
    };
  }
  const ranged = weapon.type === 'ranged';
  const finesse = weapon.properties.includes('finesse');
  let ability = 'str';
  if (ranged) ability = 'dex';
  else if (finesse) ability = mods.dex > mods.str ? 'dex' : 'str';
  const mod = mods[ability];
  const proficient = isProficientWithWeapon(character, weapon);
  const bonus = weapon.bonus ?? 0;
  let dice = weapon.damage;
  if (weapon.versatile && slot === 'mainHand' && !character.equipped.offHand) dice = weapon.versatile;
  const flat = mod + bonus;
  const damage = flat === 0 ? dice : `${dice}${flat > 0 ? '+' : '-'}${Math.abs(flat)}`;
  return {
    weaponId: weapon.id, name: weapon.name, ability, abilityMod: mod, proficient,
    attackBonus: mod + (proficient ? pb : 0) + bonus, damage, damageType: weapon.damageType,
    ranged, melee: !ranged, properties: [...weapon.properties], bonus,
  };
}

/**
 * Usa un consumible. Aplica las curaciones y devuelve el resto de efectos
 * para que los interprete effects.js. Requiere rng.
 * Devuelve {ok, character, entries, effects, error}.
 */
export function useItem(character, id, rng) {
  const def = getItemDef(id);
  if (!def || getCount(character, id) < 1) return { ...fail(character, 'no_tienes_objeto'), entries: [], effects: [] };
  if (def.kind !== 'consumable') return { ...fail(character, 'no_consumible'), entries: [], effects: [] };
  const removed = removeItem(character, id, 1);
  const next = removed.character;
  const entries = [];
  const effects = [];
  for (const effect of def.effects ?? []) {
    if (effect.type === 'heal' && effect.dice) {
      const r = roll(effect.dice, rng);
      const before = next.hp;
      next.hp = Math.min(next.maxHp, next.hp + Math.max(0, r.total));
      entries.push({ type: 'heal', label: def.name, ...r, healed: next.hp - before, target: 'player' });
    } else {
      effects.push(effect);
    }
  }
  return { ok: true, character: next, entries, effects };
}
