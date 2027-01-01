import test from 'node:test';
import assert from 'node:assert/strict';
import { useData } from './helpers/data.js';
import { makeCharacter, fakeRng } from './helpers/chars.js';
import { createRng } from '../src/engine/rng.js';
import {
  abilityModifier, proficiencyBonus, pointBuyCost, validatePointBuy, validateStandardArray, STANDARD_ARRAY,
  rollAbilityScores, xpForLevel, levelForXp, xpToNextLevel, skillCheck, POINT_BUY_COSTS, LEVEL_CAP,
} from '../src/engine/rules.js';

useData();

test('tabla de modificadores de característica', () => {
  const table = { 1: -5, 8: -1, 9: -1, 10: 0, 11: 0, 12: 1, 13: 1, 14: 2, 15: 2, 16: 3, 18: 4, 20: 5 };
  for (const [score, mod] of Object.entries(table)) assert.equal(abilityModifier(Number(score)), mod, `score ${score}`);
});

test('bonificador de competencia por nivel', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(proficiencyBonus), [2, 2, 2, 2, 3]);
});

test('coste de compra de puntos 8->0 ... 15->9', () => {
  assert.deepEqual(POINT_BUY_COSTS, { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 });
  assert.equal(pointBuyCost(8), 0);
  assert.equal(pointBuyCost(15), 9);
  assert.throws(() => pointBuyCost(16));
});

test('validatePointBuy: 27 puntos exactos, rango 8 a 15', () => {
  const ok = { str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 };
  const r = validatePointBuy(ok);
  assert.equal(r.total, 27);
  assert.equal(r.valid, true);
  assert.equal(r.remaining, 0);
  assert.equal(validatePointBuy({ str: 15, dex: 15, con: 15, int: 9, wis: 8, cha: 8 }).valid, false);
  assert.equal(validatePointBuy({ str: 16, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }).valid, false);
  assert.equal(validatePointBuy({ str: 7, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }).valid, false);
  assert.equal(validatePointBuy({ str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }).total, 0);
});

test('conjunto estándar y 4d6 descartando el menor', () => {
  assert.deepEqual(STANDARD_ARRAY, [15, 14, 13, 12, 10, 8]);
  assert.equal(validateStandardArray({ str: 8, dex: 10, con: 12, int: 13, wis: 14, cha: 15 }), true);
  assert.equal(validateStandardArray({ str: 8, dex: 10, con: 12, int: 13, wis: 14, cha: 14 }), false);
  const sets = rollAbilityScores(createRng(42));
  assert.equal(sets.length, 6);
  for (const s of sets) {
    assert.equal(s.rolls.length, 4);
    assert.equal(s.total, s.rolls.reduce((a, b) => a + b, 0) - Math.min(...s.rolls));
    assert.ok(s.total >= 3 && s.total <= 18);
  }
});

test('umbrales de XP 0/300/900/2700/6500 y tope de nivel 5', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(xpForLevel), [0, 300, 900, 2700, 6500]);
  assert.equal(levelForXp(0), 1);
  assert.equal(levelForXp(299), 1);
  assert.equal(levelForXp(300), 2);
  assert.equal(levelForXp(2700), 4);
  assert.equal(levelForXp(999999), LEVEL_CAP);
  assert.equal(xpToNextLevel(1), 300);
  assert.equal(xpToNextLevel(5), null);
});

test('skillCheck devuelve una entrada estructurada con competencia', () => {
  const ch = makeCharacter('fighter'); // soldado: Atletismo competente, FUE 15+2=17 -> +3, +2 comp.
  const entry = skillCheck(ch, 'athletics', 15, { rng: fakeRng([10]) });
  assert.equal(entry.modifier, 5);
  assert.equal(entry.total, 15);
  assert.equal(entry.success, true);
  assert.deepEqual(entry.rolls, [10]);
  assert.equal(entry.dc, 15);
  const fail = skillCheck(ch, 'athletics', 16, { rng: fakeRng([10]) });
  assert.equal(fail.success, false);
  const noProf = skillCheck(ch, 'arcana', 10, { rng: fakeRng([10]) });
  assert.equal(noProf.modifier, 1); // INT 12
});

test('skillCheck admite ventaja, características y salvaciones', () => {
  const ch = makeCharacter('fighter');
  const adv = skillCheck(ch, 'str', 10, { rng: fakeRng([3, 17]), advantage: true });
  assert.deepEqual(adv.rolls, [3, 17]);
  assert.equal(adv.natural, 17);
  const save = skillCheck(ch, 'save:con', 10, { rng: fakeRng([5]) });
  assert.equal(save.modifier, abilityModifier(ch.abilityScores.con) + 2);
  assert.throws(() => skillCheck(ch, 'str', 10, {}), /rng/);
});

test('skillCheck acepta el estado de partida', () => {
  const ch = makeCharacter('rogue');
  const entry = skillCheck({ player: ch }, 'stealth', 10, { rng: fakeRng([10]) });
  assert.ok(entry.success);
});
