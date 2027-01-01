import test from 'node:test';
import assert from 'node:assert/strict';
import { useData } from './helpers/data.js';
import { makeState } from './helpers/chars.js';
import {
  serialize, deserialize, migratePayload, createSaveManager, MemoryStorage, SAVE_VERSION, MIGRATIONS, SLOT_IDS,
} from '../src/engine/save.js';
import { applyEffects, combatStep } from '../src/engine/effects.js';
import { levelUp, applyAbilityImprovement } from '../src/engine/leveling.js';
import { interact } from '../src/engine/world.js';

useData();

test('serialize/deserialize devuelve un estado idéntico (incluido el RNG)', () => {
  let s = makeState('wizard', {}, 31337);
  s = applyEffects(s, [{ type: 'startQuest', id: 'gato_molinero' }, { type: 'giveXp', amount: 300 }]).state;
  const text = serialize(s);
  assert.equal(typeof text, 'string');
  assert.equal(JSON.parse(text).version, SAVE_VERSION);
  assert.deepEqual(deserialize(text), s);
  assert.equal(deserialize(text).rng, s.rng);
});

test('el RNG guardado reproduce las mismas tiradas tras cargar', () => {
  const s = { ...makeState('fighter', {}, 99), location: 'camino_bosque' };
  const loaded = deserialize(serialize(s));
  const a = interact(s, 'sendero_oculto');
  const b = interact(loaded, 'sendero_oculto');
  assert.deepEqual(a, b);
  assert.notEqual(a.state.rng, s.rng, 'el RNG avanzó y se guarda');
});

test('guardar en mitad de un combate y en mitad de una subida de nivel', () => {
  let s = makeState('fighter');
  s = applyEffects(s, [{ type: 'startCombat', enemies: ['trasgo', 'bandido'] }]).state;
  assert.deepEqual(deserialize(serialize(s)), s);
  const step = combatStep(deserialize(serialize(s)), { type: 'defend' });
  assert.equal(step.error, null);
  assert.deepEqual(step, combatStep(s, { type: 'defend' }));

  let lv = makeState('fighter');
  let ch = lv.player;
  for (let i = 0; i < 3; i++) ch = levelUp(ch).character;
  lv = { ...lv, player: ch };
  const restored = deserialize(serialize(lv));
  assert.equal(restored.player.pendingChoices.length, 1);
  assert.equal(applyAbilityImprovement(restored.player, { increases: { str: 2 } }).ok, true);
});

test('deserialize rechaza textos inválidos y versiones desconocidas', () => {
  assert.throws(() => deserialize('no json'), /JSON/);
  assert.throws(() => deserialize('{}'), /incompleto/);
  assert.throws(() => deserialize(JSON.stringify({ version: 1, state: { rng: 1 } })), /incompleto/);
  assert.throws(() => deserialize(JSON.stringify({ version: 999, state: makeState('fighter') })), /versión/i);
  assert.throws(() => deserialize(JSON.stringify({ version: 0, state: makeState('fighter') })), /versión/i);
});

test('la tabla de migraciones se aplica en orden y falla si falta un paso', () => {
  const table = { 1: (st) => ({ ...st, paso: 1 }), 2: (st) => ({ ...st, paso: st.paso + 1 }) };
  assert.equal(migratePayload({ version: 1, state: { x: 1 } }, 3, table).paso, 2);
  assert.equal(migratePayload({ version: 3, state: { x: 1 } }, 3, table).x, 1);
  assert.throws(() => migratePayload({ version: 1, state: {} }, 3, { 1: (st) => st }), /migración/);
  assert.throws(() => migratePayload({ version: 4, state: {} }, 3, table), /versión/i);
  assert.deepEqual(MIGRATIONS, {}, 'aún no hay migraciones: la versión 1 es la primera');
});

test('ranuras: listSlots, save, load, delete y autosave sobre un adaptador en memoria', () => {
  const storage = new MemoryStorage();
  const times = [1000, 2000, 3000];
  const mgr = createSaveManager(storage, { now: () => times.shift() });
  assert.deepEqual(mgr.listSlots().map((x) => x.slot), SLOT_IDS);
  assert.ok(mgr.listSlots().every((x) => x.empty));
  const s = makeState('cleric');
  mgr.save(1, s);
  mgr.autosave({ ...s, day: 4 });
  const slots = mgr.listSlots();
  assert.equal(slots[1].empty, false);
  assert.equal(slots[1].summary.name, 'Prueba');
  assert.equal(slots[1].summary.classId, 'cleric');
  assert.equal(slots[1].savedAt, 1000);
  assert.equal(slots[0].slot, 'auto');
  assert.equal(slots[0].summary.day, 4);
  assert.deepEqual(mgr.load(1), s);
  assert.equal(mgr.load(2), null);
  mgr.delete(1);
  assert.equal(mgr.load(1), null);
  assert.throws(() => mgr.save(9, s), /inválida/);
  storage.setItem('brumaceda:save:3', 'basura');
  assert.equal(mgr.listSlots()[3].corrupt, true);
  assert.throws(() => mgr.load(3));
});

test('MemoryStorage imita la interfaz del almacenamiento web', () => {
  const m = new MemoryStorage();
  assert.equal(m.getItem('a'), null);
  m.setItem('a', 5);
  assert.equal(m.getItem('a'), '5');
  m.removeItem('a');
  assert.equal(m.getItem('a'), null);
});

test('deserialize rechaza guardados que referencian datos inexistentes', () => {
  const base = makeState('fighter', {}, 5);
  const mutate = (fn) => { const s = structuredClone(base); fn(s); return serialize(s); };
  assert.doesNotThrow(() => deserialize(serialize(base)));
  assert.throws(() => deserialize(mutate((s) => { s.location = 'atlantida'; })), /ubicación desconocido|ubicación.*atlantida/);
  assert.throws(() => deserialize(mutate((s) => { s.player.inventory.push({ id: 'espada_fantasma', qty: 1 }); })), /objeto.*espada_fantasma/);
  assert.throws(() => deserialize(mutate((s) => { s.player.equipped.armor = 'armadura_fantasma'; })), /armadura_fantasma/);
  assert.throws(() => deserialize(mutate((s) => { s.quests.mision_fantasma = { status: 'active', stage: 0 }; })), /misión.*mision_fantasma/);
  assert.throws(() => deserialize(mutate((s) => { s.companion = { ...s.companion, id: 'dragon' }; })), /compañero.*dragon/);
});

test('la puerta de la torre no admite reintentos: un fallo deja el punto hecho', () => {
  let s = { ...makeState('wizard', {}, 3), location: 'camino_bosque' };
  s = applyEffects(s, [{ type: 'startQuest', id: 'la_luz_apagada' }]).state;
  const fakeRng = { int: () => 1, next: () => 0, pick: (a) => a[0], getState: () => 1, setState() {} };
  const first = interact(s, 'porton_forzar', { rng: fakeRng });
  assert.equal(first.check.success, false);
  assert.equal(first.state.flags['hecho:camino_bosque:porton_forzar'], true);
  assert.equal(interact(first.state, 'porton_forzar', { rng: fakeRng }).error, 'ya_hecho');
  assert.notEqual(first.state.flags.torre_desbloqueada, true);
});
