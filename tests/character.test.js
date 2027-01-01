import test from 'node:test';
import assert from 'node:assert/strict';
import { useData } from './helpers/data.js';
import { makeDraft, makeCharacter, SCORES } from './helpers/chars.js';
import {
  createCharacter, validateCharacterDraft, describeChoices, CREATION_STEPS, getSaves, getSkills, APPEARANCE_SCHEMA,
  validateAppearance, randomAppearance,
} from '../src/engine/character.js';
import { abilityModifier } from '../src/engine/rules.js';

const data = useData();

test('hay 12 clases, 9 especies, 4 trasfondos y 18 habilidades', () => {
  assert.equal(data.lists.classes.length, 12);
  assert.equal(data.lists.species.length, 9);
  assert.equal(data.lists.backgrounds.length, 4);
  assert.equal(data.lists.skills.length, 18);
});

for (const cls of data.lists.classes) {
  test(`createCharacter: ${cls.id} (PG, CA, salvaciones, competencias)`, () => {
    const ch = makeCharacter(cls.id);
    const con = abilityModifier(ch.abilityScores.con);
    assert.equal(ch.maxHp, cls.hitDie + con);
    assert.equal(ch.hp, ch.maxHp);
    assert.equal(ch.level, 1);
    assert.equal(ch.xp, 0);
    assert.deepEqual(ch.saveProficiencies, cls.saves);
    const saves = getSaves(ch);
    for (const ab of Object.keys(saves)) assert.equal(saves[ab].proficient, cls.saves.includes(ab));
    const bgSkills = data.backgrounds.soldier.skills;
    for (const s of [...bgSkills, ...makeDraft(cls.id).skillChoices]) assert.ok(ch.skillProficiencies.includes(s), `${cls.id} sabe ${s}`);
    assert.equal(ch.skillProficiencies.length, bgSkills.length + cls.skillChoices.count);
    assert.ok(ch.ac >= 10);
    assert.ok(ch.inventory.length > 0);
    assert.equal(ch.cp, (cls.equipmentOptions[0].gp + data.backgrounds.soldier.gp) * 100);
    assert.ok(ch.abilities.length >= 1 && ch.abilities.every((a) => a.maxUses === a.uses));
    assert.ok(ch.appearance && validateAppearance(ch.appearance));
    JSON.parse(JSON.stringify(ch)); // JSON plano
    assert.deepEqual(JSON.parse(JSON.stringify(ch)), ch);
  });
}

test('todas las especies y trasfondos producen un personaje válido', () => {
  for (const sp of data.lists.species) {
    for (const bg of data.lists.backgrounds) {
      const ch = createCharacter(makeDraft('fighter', { speciesId: sp.id, backgroundId: bg.id }));
      assert.equal(ch.speciesId, sp.id);
      assert.equal(ch.backgroundId, bg.id);
      assert.equal(ch.size, sp.size);
    }
  }
});

test('rasgos de especie: enano con visión en la oscuridad, resistencia y PG extra', () => {
  const human = makeCharacter('fighter');
  const dwarf = makeCharacter('fighter', { speciesId: 'dwarf' });
  assert.equal(dwarf.maxHp, human.maxHp + 1);
  assert.equal(dwarf.darkvision, 120);
  assert.ok(dwarf.resistances.includes('poison'));
  assert.equal(human.darkvision, 0);
  assert.ok(makeCharacter('fighter', { speciesId: 'tiefling' }).resistances.includes('fire'));
});

test('Bárbaro: defensa sin armadura 10 + DES + CON', () => {
  const ch = makeCharacter('barbarian');
  assert.equal(ch.equipped.armor, null);
  const dex = abilityModifier(ch.abilityScores.dex);
  const con = abilityModifier(ch.abilityScores.con);
  assert.equal(ch.ac, 10 + dex + con);
  assert.equal(ch.ac, 13);
});

test('Monje: defensa sin armadura 10 + DES + SAB', () => {
  const ch = makeCharacter('monk', { abilityScores: { str: 8, dex: 15, con: 13, int: 10, wis: 14, cha: 12 } });
  assert.equal(ch.equipped.armor, null);
  const dex = abilityModifier(ch.abilityScores.dex);
  const wis = abilityModifier(ch.abilityScores.wis);
  assert.equal(ch.ac, 10 + dex + wis);
});

test('CA con armadura: cota de mallas (16) del guerrero y paladín con escudo', () => {
  assert.equal(makeCharacter('fighter').ac, 16);
  assert.equal(makeCharacter('fighter').equipped.armor, 'chain_mail');
  const pal = makeCharacter('paladin');
  assert.equal(pal.equipped.offHand, 'shield');
  assert.equal(pal.ac, 18);
});

test('bonificación del trasfondo: +2/+1 por defecto, elegible, o +1 a las tres', () => {
  const base = SCORES;
  const def = makeCharacter('fighter'); // soldado: str +2, dex +1
  assert.equal(def.abilityScores.str, base.str + 2);
  assert.equal(def.abilityScores.dex, base.dex + 1);
  assert.equal(def.abilityScores.con, base.con);
  const custom = makeCharacter('fighter', { backgroundBonus: { plus2: 'con', plus1: 'str' } });
  assert.equal(custom.abilityScores.con, base.con + 2);
  assert.equal(custom.abilityScores.str, base.str + 1);
  const all = makeCharacter('fighter', { backgroundBonus: { all: true } });
  assert.deepEqual([all.abilityScores.str - base.str, all.abilityScores.dex - base.dex, all.abilityScores.con - base.con], [1, 1, 1]);
  const capped = makeCharacter('fighter', { abilityMethod: 'roll', abilityScores: { str: 18, dex: 18, con: 18, int: 8, wis: 8, cha: 8 } });
  assert.equal(capped.abilityScores.str, 20);
});

test('opción de equipo B: oro en lugar de objetos de clase', () => {
  const ch = makeCharacter('fighter', { equipmentChoice: 'B' });
  assert.equal(ch.cp, (155 + 14) * 100);
  assert.equal(ch.equipped.armor, null);
  assert.ok(!ch.inventory.some((e) => e.id === 'chain_mail'));
  assert.ok(ch.inventory.some((e) => e.id === 'spear')); // objetos del trasfondo
});

test('métodos de puntuaciones: compra de puntos, conjunto estándar y tirada', () => {
  assert.doesNotThrow(() => makeCharacter('fighter', { abilityMethod: 'pointbuy', abilityScores: { str: 15, dex: 14, con: 13, int: 8, wis: 8, cha: 8 } }));
  assert.throws(() => makeCharacter('fighter', { abilityMethod: 'pointbuy', abilityScores: { str: 15, dex: 15, con: 15, int: 15, wis: 8, cha: 8 } }));
  assert.throws(() => makeCharacter('fighter', { abilityMethod: 'standard', abilityScores: { str: 15, dex: 15, con: 13, int: 12, wis: 10, cha: 8 } }));
  assert.doesNotThrow(() => makeCharacter('fighter', { abilityMethod: 'roll', abilityScores: { str: 16, dex: 12, con: 14, int: 9, wis: 7, cha: 11 } }));
});

test('validateCharacterDraft devuelve códigos de error en español', () => {
  assert.deepEqual(validateCharacterDraft(makeDraft('wizard')), []);
  const errs = validateCharacterDraft({ name: '  ', classId: 'x', speciesId: 'y', backgroundId: 'z', abilityMethod: 'pointbuy', abilityScores: {}, skillChoices: [], equipmentChoice: 'Q' });
  for (const code of ['nombre_requerido', 'especie_invalida', 'clase_invalida', 'trasfondo_invalido', 'puntuaciones_invalidas']) assert.ok(errs.includes(code), code);
  assert.ok(validateCharacterDraft(makeDraft('wizard', { skillChoices: ['arcana'] })).includes('habilidades_invalidas'));
  assert.ok(validateCharacterDraft(makeDraft('wizard', { skillChoices: ['history', 'investigation'], backgroundId: 'sage' })).includes('habilidad_duplicada'));
  assert.ok(validateCharacterDraft(makeDraft('wizard', { equipmentChoice: 'Z' })).includes('equipo_invalido'));
  assert.ok(validateCharacterDraft(makeDraft('wizard', { companionId: 'dragon' })).includes('companero_invalido'));
  assert.ok(validateCharacterDraft(makeDraft('wizard', { name: 'x'.repeat(50) })).includes('nombre_demasiado_largo'));
  assert.ok(validateCharacterDraft(makeDraft('wizard', { appearance: { skin: 'azul' } })).includes('apariencia_invalida'));
  assert.ok(validateCharacterDraft(makeDraft('wizard', { backgroundBonus: { plus2: 'int', plus1: 'str' } })).includes('bonificacion_invalida'));
  assert.ok(validateCharacterDraft(makeDraft('wizard', { abilityMethod: 'magia' })).includes('metodo_invalido'));
  assert.throws(() => createCharacter({ name: '' }), (e) => Array.isArray(e.codes));
});

test('describeChoices lista las opciones de cada paso del asistente en orden', () => {
  assert.deepEqual(CREATION_STEPS, ['name', 'species', 'class', 'background', 'abilities', 'skills', 'equipment', 'companion', 'appearance', 'confirm']);
  for (const step of CREATION_STEPS) assert.equal(describeChoices(step, { classId: 'rogue', backgroundId: 'criminal' }).id, step);
  assert.equal(describeChoices('species').options.length, 9);
  assert.equal(describeChoices('class').options.length, 12);
  assert.equal(describeChoices('background').options.length, 4);
  assert.ok(describeChoices('class').options.every((o) => o.name && o.description));
  const ab = describeChoices('abilities', { backgroundId: 'soldier' });
  assert.deepEqual(ab.methods.map((m) => m.id), ['pointbuy', 'standard', 'roll']);
  assert.deepEqual(ab.backgroundBonus.options, ['str', 'dex', 'con']);
  const skills = describeChoices('skills', { classId: 'rogue', backgroundId: 'criminal' });
  assert.equal(skills.count, 4);
  assert.ok(!skills.options.some((o) => skills.fixed.includes(o.id)));
  assert.equal(describeChoices('companion').options.length, 7);
  assert.deepEqual(describeChoices('appearance').schema, APPEARANCE_SCHEMA);
  assert.throws(() => describeChoices('nada'));
});

test('apariencia aleatoria reproducible y válida; habilidades derivadas', () => {
  assert.deepEqual(randomAppearance('semilla'), randomAppearance('semilla'));
  assert.ok(validateAppearance(randomAppearance(5)));
  const skills = getSkills(makeCharacter('rogue', { backgroundId: 'criminal' }));
  assert.equal(Object.keys(skills).length, 18);
  assert.ok(skills.stealth.proficient);
});
