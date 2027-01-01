import { useData } from './data.js';
import { createCharacter } from '../../src/engine/character.js';
import { newGame } from '../../src/engine/world.js';

export const SCORES = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };

/** Borrador válido para una clase (habilidades elegidas entre las no cubiertas por el trasfondo). */
export function makeDraft(classId = 'fighter', overrides = {}) {
  const data = useData();
  const cls = data.classes[classId];
  const bg = data.backgrounds[overrides.backgroundId ?? 'soldier'];
  return {
    name: 'Prueba', classId, speciesId: 'human', backgroundId: bg.id, abilityMethod: 'standard', abilityScores: { ...SCORES },
    skillChoices: cls.skillChoices.options.filter((s) => !bg.skills.includes(s)).slice(0, cls.skillChoices.count),
    equipmentChoice: 'A', companionId: 'lobo', ...overrides,
  };
}

export function makeCharacter(classId = 'fighter', overrides = {}) {
  return createCharacter(makeDraft(classId, overrides));
}

export function makeState(classId = 'fighter', overrides = {}, seed = 7) {
  return newGame(makeCharacter(classId, overrides), { seed });
}

/** RNG falso: devuelve los enteros de la cola (ajustados al rango) y luego el mínimo. */
export function fakeRng(queue = []) {
  const q = [...queue];
  return {
    int(min, max) {
      const v = q.length ? q.shift() : min;
      return Math.min(max, Math.max(min, v));
    },
    next() { return 0; },
    pick(a) { return a[0]; },
    getState() { return 1; },
    setState() {},
  };
}
