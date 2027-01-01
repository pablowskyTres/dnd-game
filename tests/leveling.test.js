import test from 'node:test';
import assert from 'node:assert/strict';
import { useData } from './helpers/data.js';
import { makeCharacter } from './helpers/chars.js';
import { awardXp, levelUp, applyAbilityImprovement, hasPendingAsi, LEVEL_CAP } from '../src/engine/leveling.js';
import { abilityModifier } from '../src/engine/rules.js';

const data = useData();

test('awardXp sin llegar al umbral no sube de nivel', () => {
  const r = awardXp(makeCharacter('fighter'), 299);
  assert.equal(r.character.level, 1);
  assert.deepEqual(r.levelsGained, []);
  assert.equal(r.character.xp, 299);
});

test('awardXp sube de nivel en los umbrales 300, 900, 2700 y 6500', () => {
  let ch = makeCharacter('fighter');
  const expected = [[300, 2], [900, 3], [2700, 4], [6500, 5]];
  for (const [xp, level] of expected) {
    const r = awardXp(ch, xp - ch.xp);
    ch = r.character;
    assert.equal(ch.level, level);
    assert.deepEqual(r.levelsGained, [level]);
  }
});

test('una gran cantidad de XP sube varios niveles y respeta el tope 5', () => {
  const r = awardXp(makeCharacter('wizard'), 100000);
  assert.equal(r.character.level, LEVEL_CAP);
  assert.deepEqual(r.levelsGained, [2, 3, 4, 5]);
  assert.equal(LEVEL_CAP, 5);
  assert.equal(levelUp(r.character).character.level, 5);
});

test('PG al subir: media del dado + mod. CON (mínimo 1 por nivel)', () => {
  const ch = makeCharacter('fighter'); // d10, CON 13 (+1): 6 + 1 = 7
  const r = levelUp(ch);
  assert.equal(r.hpGain, 7);
  assert.equal(r.character.maxHp, ch.maxHp + 7);
  assert.equal(r.character.hp, ch.hp + 7);
  const wiz = makeCharacter('wizard', { abilityMethod: 'roll', abilityScores: { str: 10, dex: 10, con: 3, int: 16, wis: 10, cha: 10 } });
  assert.ok(abilityModifier(wiz.abilityScores.con) <= -3);
  assert.equal(levelUp(wiz).hpGain, 1, 'mínimo 1 PG por nivel');
  const dwarf = makeCharacter('fighter', { speciesId: 'dwarf' });
  assert.equal(levelUp(dwarf).hpGain, 8, 'Dureza enana suma 1');
});

test('la subida de nivel actualiza competencia, rasgos y habilidades', () => {
  let ch = makeCharacter('monk');
  assert.equal(ch.abilities.length, 1);
  for (let i = 0; i < 4; i++) ch = levelUp(ch).character;
  assert.equal(ch.level, 5);
  assert.equal(ch.proficiencyBonus, 3);
  assert.ok(ch.features.includes('Ataque adicional'));
  assert.ok(ch.features.includes('Mejora de característica'));
  assert.ok(ch.abilities.some((a) => a.id === 'golpe_aturdidor'), 'habilidad de nivel 5');
});

test('nivel 4 deja una mejora de característica pendiente en el personaje', () => {
  let ch = makeCharacter('fighter');
  for (let i = 0; i < 2; i++) ch = levelUp(ch).character;
  assert.equal(hasPendingAsi(ch), false);
  const r = levelUp(ch);
  assert.deepEqual(r.pending, [{ type: 'asi', level: 4 }]);
  assert.deepEqual(r.character.pendingChoices, [{ type: 'asi', level: 4 }]);
  // Sobrevive a guardar y cargar a mitad de subida.
  const reloaded = JSON.parse(JSON.stringify(r.character));
  assert.equal(hasPendingAsi(reloaded), true);
  assert.equal(applyAbilityImprovement(reloaded, { increases: { str: 2 } }).ok, true);
});

function atLevel4(overrides = {}) {
  let ch = makeCharacter('fighter', overrides);
  for (let i = 0; i < 3; i++) ch = levelUp(ch).character;
  return ch;
}

test('applyAbilityImprovement: +2 a una o +1 a dos características', () => {
  const ch = atLevel4();
  const a = applyAbilityImprovement(ch, { increases: { str: 2 } });
  assert.equal(a.ok, true);
  assert.equal(a.character.abilityScores.str, ch.abilityScores.str + 2);
  assert.equal(hasPendingAsi(a.character), false);
  const b = applyAbilityImprovement(ch, { increases: { dex: 1, wis: 1 } });
  assert.equal(b.character.abilityScores.dex, ch.abilityScores.dex + 1);
  assert.equal(b.character.abilityScores.wis, ch.abilityScores.wis + 1);
});

test('applyAbilityImprovement valida la forma y el tope de 20', () => {
  const ch = atLevel4();
  assert.equal(applyAbilityImprovement(ch, { increases: { str: 3 } }).error, 'mejora_invalida');
  assert.equal(applyAbilityImprovement(ch, { increases: { str: 1 } }).error, 'mejora_invalida');
  assert.equal(applyAbilityImprovement(ch, { increases: { str: 1, dex: 1, con: 1 } }).error, 'mejora_invalida');
  assert.equal(applyAbilityImprovement(ch, { increases: { xyz: 2 } }).error, 'mejora_invalida');
  assert.equal(applyAbilityImprovement(ch, {}).error, 'mejora_invalida');
  const high = { ...ch, abilityScores: { ...ch.abilityScores, str: 19 } };
  assert.equal(applyAbilityImprovement(high, { increases: { str: 2 } }).error, 'tope_20');
  assert.equal(applyAbilityImprovement(high, { increases: { str: 1, dex: 1 } }).ok, true);
  const at20 = { ...ch, abilityScores: { ...ch.abilityScores, str: 20 } };
  assert.equal(applyAbilityImprovement(at20, { increases: { str: 1, dex: 1 } }).error, 'tope_20');
  assert.equal(applyAbilityImprovement(makeCharacter('fighter'), { increases: { str: 2 } }).error, 'sin_mejora_pendiente');
});

test('mejorar CON retroactivamente suma PG y mejorar DES recalcula la CA', () => {
  const ch = atLevel4({ abilityMethod: 'roll', abilityScores: { str: 10, dex: 13, con: 13, int: 10, wis: 10, cha: 10 }, backgroundBonus: { plus2: 'str', plus1: 'dex' } });
  const con = applyAbilityImprovement(ch, { increases: { con: 1, str: 1 } });
  assert.equal(con.character.maxHp, ch.maxHp + 4, 'CON 13 a 14: +1 por nivel (4)');
  const dex = applyAbilityImprovement(ch, { increases: { dex: 2 } });
  assert.ok(dex.character.ac >= ch.ac);
  assert.ok(data.progression.asiLevels.includes(4));
});
