// Reglas base del SRD 5.2: modificadores, competencia, compra de puntos, XP y pruebas.

import { getData } from './data.js';
import { rollD20, roll } from './dice.js';

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const LEVEL_CAP = 5;
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
export const POINT_BUY_BUDGET = 27;
export const POINT_BUY_MIN = 8;
export const POINT_BUY_MAX = 15;
export const POINT_BUY_COSTS = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };

export function abilityModifier(score) {
  return Math.floor((score - 10) / 2);
}

export function proficiencyBonus(level) {
  const table = getData().progression.proficiencyBonus;
  const idx = Math.min(Math.max(level, 1), table.length) - 1;
  return table[idx];
}

export function pointBuyCost(score) {
  const cost = POINT_BUY_COSTS[score];
  if (cost === undefined) throw new Error(`Puntuación fuera del rango de compra de puntos: ${score}`);
  return cost;
}

/** Valida una distribución por compra de puntos. Devuelve {valid, total, remaining, errors}. */
export function validatePointBuy(scores) {
  const errors = [];
  let total = 0;
  for (const ab of ABILITIES) {
    const v = scores?.[ab];
    if (!Number.isInteger(v) || v < POINT_BUY_MIN || v > POINT_BUY_MAX) {
      errors.push(`puntuacion_fuera_de_rango:${ab}`);
    } else {
      total += POINT_BUY_COSTS[v];
    }
  }
  if (total > POINT_BUY_BUDGET) errors.push('presupuesto_excedido');
  return { valid: errors.length === 0, total, remaining: POINT_BUY_BUDGET - total, errors };
}

export function validateStandardArray(scores) {
  const values = ABILITIES.map((ab) => scores?.[ab]).sort((a, b) => b - a);
  return values.length === 6 && values.every((v, i) => v === STANDARD_ARRAY[i]);
}

/** Tira 4d6 y descarta el menor, seis veces. Devuelve [{rolls, dropped, total}]. */
export function rollAbilityScores(rng) {
  const out = [];
  for (let i = 0; i < 6; i++) {
    const r = roll('4d6', rng);
    const sorted = [...r.rolls].sort((a, b) => a - b);
    const dropped = sorted[0];
    out.push({ rolls: r.rolls, dropped, total: r.total - dropped });
  }
  return out;
}

export function xpForLevel(level) {
  const t = getData().progression.xpThresholds;
  return t[Math.min(Math.max(level, 1), t.length) - 1];
}

export function levelForXp(xp) {
  const t = getData().progression.xpThresholds;
  let level = 1;
  for (let i = 0; i < t.length; i++) if (xp >= t[i]) level = i + 1;
  return Math.min(level, LEVEL_CAP);
}

/** XP necesaria para el siguiente nivel, o null en el nivel máximo. */
export function xpToNextLevel(level) {
  return level >= LEVEL_CAP ? null : xpForLevel(level + 1);
}

function asCharacter(stateOrCharacter) {
  return stateOrCharacter.player ?? stateOrCharacter;
}

export function skillBonus(character, key) {
  const data = getData();
  const pb = proficiencyBonus(character.level);
  if (key.startsWith('save:')) {
    const ab = key.slice(5);
    const prof = character.saveProficiencies.includes(ab);
    return abilityModifier(character.abilityScores[ab]) + (prof ? pb : 0);
  }
  if (ABILITIES.includes(key)) return abilityModifier(character.abilityScores[key]);
  const skill = data.skills[key];
  if (!skill) throw new Error(`Habilidad desconocida: ${key}`);
  const prof = character.skillProficiencies.includes(key);
  return abilityModifier(character.abilityScores[skill.ability]) + (prof ? pb : 0);
}

/**
 * Prueba de habilidad, característica ('str'...) o salvación ('save:dex').
 * `state` puede ser el estado de partida o un personaje. Requiere opts.rng.
 * Devuelve una entrada de registro estructurada.
 */
export function skillCheck(state, key, dc, { rng, advantage = false, disadvantage = false, label } = {}) {
  if (!rng) throw new Error('skillCheck requiere opts.rng');
  const character = asCharacter(state);
  const modifier = skillBonus(character, key);
  const d = rollD20(rng, { advantage, disadvantage });
  const total = d.natural + modifier;
  const skill = getData().skills[key];
  return {
    type: 'check',
    label: label ?? (skill ? skill.name : key),
    key,
    expr: '1d20',
    rolls: d.rolls,
    natural: d.natural,
    mode: d.mode,
    modifier,
    total,
    dc,
    success: total >= dc,
  };
}
