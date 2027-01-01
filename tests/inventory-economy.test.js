import test from 'node:test';
import assert from 'node:assert/strict';
import { useData } from './helpers/data.js';
import { makeCharacter, fakeRng } from './helpers/chars.js';
import {
  addItem, removeItem, equip, unequip, getAttackProfile, useItem, getCount, computeAc, getItemDef,
} from '../src/engine/inventory.js';
import {
  parseCost, formatMoney, canAfford, spend, earn, buyItem, sellItem, sellPrice, buyPrice, toCopper,
} from '../src/engine/economy.js';
import { abilityModifier } from '../src/engine/rules.js';

useData();
const data = useData();

test('addItem apila cantidades y rechaza ids desconocidos', () => {
  let ch = makeCharacter('wizard');
  const before = getCount(ch, 'torch');
  ch = addItem(ch, 'torch', 3).character;
  ch = addItem(ch, 'torch', 2).character;
  assert.equal(getCount(ch, 'torch'), before + 5);
  assert.equal(ch.inventory.filter((e) => e.id === 'torch').length, 1);
  assert.equal(addItem(ch, 'no_existe').error, 'objeto_desconocido');
  assert.equal(addItem(ch, 'torch', 0).ok, false);
});

test('addItem y removeItem no modifican el personaje original', () => {
  const ch = makeCharacter('wizard');
  const copy = structuredClone(ch);
  addItem(ch, 'torch', 2);
  removeItem(ch, 'dagger', 1);
  assert.deepEqual(ch, copy);
});

test('removeItem valida cantidades y desequipa lo que sobra', () => {
  let ch = makeCharacter('fighter');
  assert.equal(removeItem(ch, 'torch', 1).error, 'no_tienes_objeto');
  assert.equal(ch.equipped.armor, 'chain_mail');
  ch = removeItem(ch, 'chain_mail', 1).character;
  assert.equal(ch.equipped.armor, null);
  assert.equal(ch.ac, 10 + abilityModifier(ch.abilityScores.dex));
  ch = addItem(ch, 'torch', 2).character;
  ch = removeItem(ch, 'torch', 2).character;
  assert.equal(getCount(ch, 'torch'), 0);
  assert.ok(!ch.inventory.some((e) => e.id === 'torch'));
});

test('armas a dos manos y escudos son incompatibles', () => {
  let ch = makeCharacter('fighter', { equipmentChoice: 'A' });
  ch = addItem(ch, 'shield').character;
  assert.equal(ch.equipped.mainHand, 'greatsword');
  assert.equal(equip(ch, 'shield').error, 'manos_ocupadas', 'el espadón bloquea el escudo');
  ch = addItem(ch, 'longsword').character;
  ch = equip(ch, 'longsword').character;
  ch = equip(ch, 'shield').character;
  assert.equal(ch.equipped.offHand, 'shield');
  assert.equal(equip(ch, 'greatsword').error, 'manos_ocupadas', 'no se puede equipar dos manos con escudo');
  assert.equal(equip(ch, 'greatsword', 'offHand').ok, false);
  ch = unequip(ch, 'offHand').character;
  assert.equal(equip(ch, 'greatsword').ok, true);
});

test('equipar valida ranuras y tipos', () => {
  let ch = makeCharacter('fighter');
  assert.equal(equip(ch, 'no_tienes').error, 'no_tienes_objeto');
  assert.equal(equip(ch, 'dungeoneers_pack').error, 'no_equipable');
  assert.equal(equip(ch, 'chain_mail', 'mainHand').error, 'ranura_invalida');
  assert.equal(equip(ch, 'flail', 'armor').error, 'ranura_invalida');
  assert.equal(unequip(ch, 'cabeza').error, 'ranura_invalida');
  ch = unequip(ch, 'armor').character;
  assert.equal(ch.ac, 12, 'sin armadura: 10 + DES 2');
  ch = equip(ch, 'chain_mail').character;
  assert.equal(ch.ac, 16);
});

test('arma secundaria solo si ambas son ligeras', () => {
  let ch = makeCharacter('rogue'); // dos dagas + espada corta
  ch = equip(ch, 'dagger').character;
  const dual = equip(ch, 'dagger', 'offHand');
  assert.equal(dual.ok, true, 'hay dos dagas');
  const bad = equip(dual.character, 'shortbow', 'offHand');
  assert.equal(bad.ok, false);
  const single = addItem(makeCharacter('rogue'), 'longsword').character;
  assert.equal(equip(equip(single, 'dagger').character, 'longsword', 'offHand').error, 'arma_no_ligera');
});

test('escudo y armadura mágica modifican la CA calculada', () => {
  let ch = makeCharacter('cleric');
  const ac = ch.ac;
  ch = unequip(ch, 'offHand').character;
  assert.equal(ch.ac, ac - 2);
  assert.equal(computeAc(ch), ch.ac);
});

test('getAttackProfile: sutil usa el mejor entre FUE y DES; a distancia usa DES', () => {
  let ch = makeCharacter('rogue', { abilityMethod: 'roll', abilityScores: { str: 12, dex: 16, con: 13, int: 10, wis: 10, cha: 8 }, backgroundBonus: { plus2: 'int', plus1: 'dex' }, backgroundId: 'criminal' });
  ch = equip(ch, 'dagger').character;
  const strMod = abilityModifier(ch.abilityScores.str);
  const dexMod = abilityModifier(ch.abilityScores.dex);
  const p = getAttackProfile(ch);
  assert.equal(p.ability, dexMod >= strMod ? 'dex' : 'str');
  assert.equal(p.attackBonus, Math.max(strMod, dexMod) + 2);
  const strong = { ...ch, abilityScores: { ...ch.abilityScores, str: 18, dex: 10 } };
  assert.equal(getAttackProfile(strong).ability, 'str');
  // a distancia: DES aunque FUE sea mayor
  const bow = equip(addItem(strong, 'shortbow').character, 'shortbow').character;
  const pb = getAttackProfile(bow);
  assert.equal(pb.ability, 'dex');
  assert.equal(pb.ranged, true);
});

test('getAttackProfile aplica competencia solo si la clase la tiene', () => {
  let wiz = addItem(makeCharacter('wizard'), 'longsword').character;
  wiz = equip(wiz, 'longsword').character;
  const pw = getAttackProfile(wiz);
  assert.equal(pw.proficient, false);
  assert.equal(pw.attackBonus, abilityModifier(wiz.abilityScores.str));
  let fighter = makeCharacter('fighter');
  fighter = equip(addItem(fighter, 'longsword').character, 'longsword').character;
  const pf = getAttackProfile(fighter);
  assert.equal(pf.proficient, true);
  assert.equal(pf.attackBonus, abilityModifier(fighter.abilityScores.str) + 2);
  assert.equal(pf.damage, `1d10+${abilityModifier(fighter.abilityScores.str)}`, 'versátil a dos manos sin escudo');
});

test('un arma +1 mágica suma al ataque y al daño', () => {
  let ch = makeCharacter('fighter');
  ch = addItem(ch, 'espada_luz').character;
  ch = equip(ch, 'espada_luz').character;
  const mod = abilityModifier(ch.abilityScores.str);
  const p = getAttackProfile(ch);
  assert.equal(p.weaponId, 'espada_luz');
  assert.equal(p.attackBonus, mod + 2 + 1);
  assert.equal(p.damage, `1d10+${mod + 1}`);
  assert.equal(getItemDef('espada_luz').kind, 'weapon');
});

test('desarmado y artes marciales del monje', () => {
  const fighter = { ...makeCharacter('fighter'), equipped: { mainHand: null, offHand: null, armor: null } };
  assert.equal(getAttackProfile(fighter).weaponId, null);
  assert.equal(getAttackProfile(fighter).damage, String(1 + abilityModifier(fighter.abilityScores.str)));
  const monk = unequip(makeCharacter('monk', { abilityMethod: 'roll', abilityScores: { str: 8, dex: 16, con: 13, int: 10, wis: 10, cha: 8 }, backgroundBonus: { plus2: 'dex', plus1: 'str' } }), 'mainHand').character;
  const p = getAttackProfile(monk);
  assert.equal(p.ability, 'dex');
  assert.ok(p.damage.startsWith('1d6'));
});

test('useItem: la poción cura con tirada estructurada y se consume', () => {
  let ch = addItem(makeCharacter('fighter'), 'pocion_curacion', 2).character;
  ch = { ...ch, hp: 1 };
  const r = useItem(ch, 'pocion_curacion', fakeRng([3, 4]));
  assert.equal(r.ok, true);
  assert.equal(r.entries[0].total, 3 + 4 + 2);
  assert.deepEqual(r.entries[0].rolls, [3, 4]);
  assert.equal(r.entries[0].modifier, 2);
  assert.equal(r.character.hp, 1 + 9);
  assert.equal(getCount(r.character, 'pocion_curacion'), 1);
  const capped = useItem({ ...ch, hp: ch.maxHp - 1 }, 'pocion_curacion', fakeRng([4, 4]));
  assert.equal(capped.character.hp, ch.maxHp);
  assert.equal(useItem(ch, 'flail', fakeRng()).error, 'no_consumible');
  assert.equal(useItem(makeCharacter('fighter'), 'pocion_curacion', fakeRng()).error, 'no_tienes_objeto');
});

// --- Economía ---

test('parseCost y conversión de monedas sin decimales', () => {
  assert.equal(parseCost('15 gp'), 1500);
  assert.equal(parseCost('5 sp'), 50);
  assert.equal(parseCost('7 cp'), 7);
  assert.throws(() => parseCost('mucho'));
  assert.equal(toCopper({ gp: 3, sp: 5, cp: 2 }), 352);
});

test('formatMoney en español: po, pp y pc', () => {
  assert.equal(formatMoney(352), '3 po 5 pp 2 pc');
  assert.equal(formatMoney(0), '0 pc');
  assert.equal(formatMoney(100), '1 po');
  assert.equal(formatMoney(1005), '10 po 5 pc');
  assert.equal(formatMoney(60), '6 pp');
});

test('gastar y ganar dinero', () => {
  const ch = { ...makeCharacter('fighter'), cp: 500 };
  assert.equal(canAfford(ch, 500), true);
  assert.equal(canAfford(ch, 501), false);
  const s = spend(ch, 120);
  assert.equal(s.character.cp, 380);
  assert.equal(ch.cp, 500);
  assert.equal(spend(ch, 501).error, 'fondos_insuficientes');
  assert.equal(earn(ch, 25).character.cp, 525);
});

test('tienda: compra al precio base y venta al 50 por ciento', () => {
  const shop = data.locations.mercado.shop;
  let ch = { ...makeCharacter('fighter'), cp: 10000 };
  assert.equal(buyPrice(shop, 'longsword'), 1500);
  const bought = buyItem(ch, shop, 'longsword');
  assert.equal(bought.ok, true);
  assert.equal(bought.character.cp, 8500);
  assert.equal(getCount(bought.character, 'longsword'), 1);
  assert.equal(buyItem(ch, shop, 'plate').error, 'no_en_tienda');
  assert.equal(buyItem({ ...ch, cp: 10 }, shop, 'longsword').error, 'fondos_insuficientes');
  assert.equal(sellPrice('longsword'), 750);
  const sold = sellItem(bought.character, 'longsword');
  assert.equal(sold.ok, true);
  assert.equal(sold.character.cp, 8500 + 750);
  assert.equal(sold.gained, 750);
  assert.equal(sellItem(ch, 'longsword').error, 'no_tienes_objeto');
  const many = buyItem(ch, shop, 'arrows', 20);
  assert.equal(many.cost, 100);
  assert.ok(Number.isInteger(sellItem(many.character, 'arrows', 3).character.cp));
});

test('los objetos de misión no se pueden vender', () => {
  const ch = addItem(makeCharacter('fighter'), 'llave_torre').character;
  assert.equal(sellItem(ch, 'llave_torre').error, 'no_vendible');
});

test('equip rechaza armadura y escudo sin competencia de clase', () => {
  let wiz = makeCharacter('wizard');
  wiz = addItem(addItem(addItem(wiz, 'plate').character, 'shield').character, 'leather').character;
  const plate = equip(wiz, 'plate', 'armor');
  assert.equal(plate.ok, false);
  assert.equal(plate.error, 'sin_competencia');
  assert.equal(plate.character.equipped.armor, wiz.equipped.armor);
  assert.equal(equip(wiz, 'shield', 'offHand').error, 'sin_competencia');
  assert.equal(equip(wiz, 'leather', 'armor').error, 'sin_competencia', 'el mago no tiene armadura ligera');

  let fighter = addItem(makeCharacter('fighter'), 'plate').character;
  const ok = equip(fighter, 'plate', 'armor');
  assert.equal(ok.ok, true);
  assert.equal(ok.character.ac, 18);
  let cleric = addItem(makeCharacter('cleric'), 'plate').character;
  assert.equal(equip(cleric, 'plate', 'armor').error, 'sin_competencia', 'el clérigo no usa armadura pesada');
});

test('armor.json no declara campos que el motor no lee', () => {
  const allowed = new Set(['id', 'name', 'category', 'acBase', 'dexCap', 'acBonus', 'cost', 'weight']);
  for (const a of data.raw.armor) {
    for (const key of Object.keys(a)) assert.ok(allowed.has(key), `${a.id}: campo sin efecto "${key}"`);
  }
});
