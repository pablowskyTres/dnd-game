// Experiencia, subida de nivel y mejora de característica (nivel 4).

import { getData } from './data.js';
import { ABILITIES, LEVEL_CAP, abilityModifier, levelForXp, proficiencyBonus } from './rules.js';
import { recomputeDerived } from './inventory.js';

export { LEVEL_CAP };

const clone = (x) => structuredClone(x);

function speciesExtraHp(character) {
  const species = getData().species[character.speciesId];
  return species.traits.reduce((n, t) => n + (t.effect?.extraHpPerLevel ?? 0), 0);
}

/**
 * Sube un nivel: PG (media del dado + mod. CON, mínimo 1), bonificador de competencia,
 * rasgos y habilidades de clase nuevos y, si toca, una mejora de característica pendiente.
 * Devuelve {character, hpGain, features, newAbilities, pending}.
 */
export function levelUp(character) {
  const data = getData();
  if (character.level >= LEVEL_CAP) return { character, hpGain: 0, features: [], newAbilities: [], pending: [] };
  const cls = data.classes[character.classId];
  const next = clone(character);
  next.level += 1;
  const conMod = abilityModifier(next.abilityScores.con);
  const hpGain = Math.max(1, Math.floor(cls.hitDie / 2) + 1 + conMod) + speciesExtraHp(next);
  next.maxHp += hpGain;
  next.hp += hpGain;
  next.proficiencyBonus = proficiencyBonus(next.level);
  const features = cls.features[String(next.level)] ?? [];
  next.features.push(...features);
  const newAbilities = cls.abilities.filter((a) => a.minLevel === next.level);
  for (const a of newAbilities) next.abilities.push({ id: a.id, uses: a.uses, maxUses: a.uses });
  const pending = [];
  if (data.progression.asiLevels.includes(next.level)) {
    const choice = { type: 'asi', level: next.level };
    next.pendingChoices.push(choice);
    pending.push(choice);
  }
  recomputeDerived(next);
  return { character: next, hpGain, features: [...features], newAbilities: newAbilities.map((a) => a.id), pending };
}

/** Suma XP y aplica todas las subidas de nivel que correspondan. */
export function awardXp(character, amount) {
  let c = clone(character);
  c.xp += Math.max(0, Math.floor(amount));
  const levelsGained = [];
  const details = [];
  const target = levelForXp(c.xp);
  while (c.level < target) {
    const r = levelUp(c);
    c = r.character;
    levelsGained.push(c.level);
    details.push({ level: c.level, hpGain: r.hpGain, features: r.features, newAbilities: r.newAbilities, pending: r.pending });
  }
  return { character: c, levelsGained, details };
}

export function hasPendingAsi(character) {
  return character.pendingChoices.some((p) => p.type === 'asi');
}

/**
 * Resuelve la mejora de característica pendiente.
 * choice = {increases: {str: 2}} o {increases: {str: 1, dex: 1}}.
 * Códigos de error: sin_mejora_pendiente, mejora_invalida, tope_20.
 */
export function applyAbilityImprovement(character, choice) {
  const fail = (error) => ({ ok: false, error, character });
  const idx = character.pendingChoices.findIndex((p) => p.type === 'asi');
  if (idx === -1) return fail('sin_mejora_pendiente');
  const inc = choice?.increases;
  if (!inc || typeof inc !== 'object') return fail('mejora_invalida');
  const entries = Object.entries(inc);
  if (!entries.every(([ab, n]) => ABILITIES.includes(ab) && Number.isInteger(n) && n > 0)) return fail('mejora_invalida');
  const values = entries.map(([, n]) => n).sort();
  const shapeOk = (entries.length === 1 && values[0] === 2) || (entries.length === 2 && values[0] === 1 && values[1] === 1);
  if (!shapeOk) return fail('mejora_invalida');
  if (entries.some(([ab, n]) => character.abilityScores[ab] + n > 20)) return fail('tope_20');

  const next = clone(character);
  const oldCon = abilityModifier(next.abilityScores.con);
  for (const [ab, n] of entries) next.abilityScores[ab] += n;
  const conDelta = abilityModifier(next.abilityScores.con) - oldCon;
  if (conDelta !== 0) {
    next.maxHp += conDelta * next.level;
    next.hp += conDelta * next.level;
    if (next.hp < 1) next.hp = 1;
  }
  next.pendingChoices.splice(idx, 1);
  recomputeDerived(next);
  return { ok: true, character: next };
}
