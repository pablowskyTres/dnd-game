import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, hashSeed } from '../src/engine/rng.js';
import { parseDice, roll, rollD20, addToExpr, isValidDice } from '../src/engine/dice.js';

test('mulberry32 es determinista para la misma semilla', () => {
  const a = createRng(123);
  const b = createRng(123);
  const seqA = Array.from({ length: 20 }, () => a.next());
  const seqB = Array.from({ length: 20 }, () => b.next());
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, Array.from({ length: 20 }, () => createRng(124).next()));
});

test('getState/setState restauran la secuencia exacta', () => {
  const rng = createRng(99);
  rng.next(); rng.next();
  const saved = rng.getState();
  const expected = [rng.int(1, 20), rng.int(1, 20), rng.int(1, 6)];
  const other = createRng(1);
  other.setState(saved);
  assert.deepEqual([other.int(1, 20), other.int(1, 20), other.int(1, 6)], expected);
});

test('int respeta los límites y pick devuelve un elemento', () => {
  const rng = createRng(5);
  for (let i = 0; i < 500; i++) {
    const v = rng.int(3, 7);
    assert.ok(v >= 3 && v <= 7 && Number.isInteger(v));
  }
  assert.ok(['a', 'b', 'c'].includes(rng.pick(['a', 'b', 'c'])));
  assert.equal(rng.pick([]), undefined);
  assert.equal(hashSeed('abc'), hashSeed('abc'));
});

test('parseDice entiende NdM+K, dM y constantes', () => {
  assert.deepEqual(parseDice('2d6+3'), { count: 2, sides: 6, modifier: 3 });
  assert.deepEqual(parseDice('1d8-1'), { count: 1, sides: 8, modifier: -1 });
  assert.deepEqual(parseDice('d20'), { count: 1, sides: 20, modifier: 0 });
  assert.deepEqual(parseDice('4'), { count: 0, sides: 0, modifier: 4 });
  assert.throws(() => parseDice('hola'));
  assert.equal(isValidDice('3d4+3'), true);
  assert.equal(isValidDice('xd4'), false);
});

test('roll devuelve {expr, rolls, modifier, total} dentro de rango', () => {
  const rng = createRng(11);
  for (let i = 0; i < 300; i++) {
    const r = roll('3d6+2', rng);
    assert.equal(r.rolls.length, 3);
    assert.equal(r.modifier, 2);
    assert.equal(r.total, r.rolls.reduce((a, b) => a + b, 0) + 2);
    assert.ok(r.total >= 5 && r.total <= 20);
    assert.equal(r.expr, '3d6+2');
  }
});

test('un crítico duplica los dados pero no el modificador', () => {
  const r = roll('2d6+3', createRng(3), { crit: true });
  assert.equal(r.rolls.length, 4);
  assert.equal(r.modifier, 3);
});

test('d20 con ventaja, desventaja y ambas anuladas', () => {
  const rng = createRng(8);
  for (let i = 0; i < 100; i++) {
    const adv = rollD20(rng, { advantage: true });
    assert.equal(adv.rolls.length, 2);
    assert.equal(adv.natural, Math.max(...adv.rolls));
    const dis = rollD20(rng, { disadvantage: true });
    assert.equal(dis.natural, Math.min(...dis.rolls));
    const both = rollD20(rng, { advantage: true, disadvantage: true });
    assert.equal(both.rolls.length, 1);
    assert.equal(both.mode, 'normal');
  }
});

test('addToExpr suma al modificador', () => {
  assert.equal(addToExpr('1d8+2', 1), '1d8+3');
  assert.equal(addToExpr('1d6', 0), '1d6');
  assert.equal(addToExpr('1d6+1', -1), '1d6');
  assert.equal(addToExpr('2', 3), '5');
});
