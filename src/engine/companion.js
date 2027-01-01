// Compañeros (personas y animales). Se escalan con el nivel del jugador.

import { getData } from './data.js';
import { proficiencyBonus } from './rules.js';
import { addToExpr } from './dice.js';

export function getCompanionDef(id) {
  return getData().companions[id];
}

export function listCompanions(kind) {
  const all = getData().lists.companions;
  return kind ? all.filter((c) => c.kind === kind) : all;
}

/**
 * Crea el compañero en tiempo de ejecución para un nivel de jugador.
 * Escalado: PG = baseHp + hpPerLevel x (nivel-1); el ataque sube con la competencia
 * y +1 al daño cada dos niveles.
 */
export function scaleCompanion(companion, playerLevel) {
  const def = typeof companion === 'string' ? getCompanionDef(companion) : companion;
  if (!def) throw new Error(`Compañero desconocido: ${companion}`);
  const level = Math.max(1, playerLevel);
  const maxHp = def.baseHp + def.hpPerLevel * (level - 1);
  const flatDamage = Math.floor((level - 1) / 2);
  const attack = {
    ...def.attack,
    toHit: def.attack.toHit + (proficiencyBonus(level) - proficiencyBonus(1)),
    damage: addToExpr(def.attack.damage, flatDamage),
  };
  const special = def.special ? { ...def.special, uses: def.special.uses ?? null } : null;
  return {
    id: def.id,
    name: def.name,
    kind: def.kind,
    description: def.description,
    level,
    maxHp,
    hp: maxHp,
    ac: def.ac,
    attack,
    special,
    specialUses: special ? special.uses : null,
    portraitSeed: def.portraitSeed,
    appearance: def.appearance ?? null,
    animal: def.animal ?? null,
    portrait: def.portrait ?? null,
  };
}

/** Reescala conservando la proporción de PG (si no está caído). */
export function rescaleCompanion(companion, playerLevel) {
  const fresh = scaleCompanion(companion.id, playerLevel);
  const ratio = companion.maxHp > 0 ? companion.hp / companion.maxHp : 0;
  fresh.hp = companion.hp <= 0 ? 0 : Math.max(1, Math.round(fresh.maxHp * ratio));
  fresh.specialUses = companion.specialUses;
  return fresh;
}

export function isKnockedOut(companion) {
  return !!companion && companion.hp <= 0;
}

export function restCompanion(companion) {
  if (!companion) return companion;
  const fresh = scaleCompanion(companion.id, companion.level);
  return { ...companion, hp: companion.maxHp, specialUses: fresh.specialUses };
}
