#!/usr/bin/env node
// Partida simulada sin interfaz, con semilla fija. Imprime una transcripción y
// termina con código distinto de cero si falla alguna comprobación.
import assert from 'node:assert/strict';
import { loadDataFromDisk } from './lib/node-data.mjs';
import { registerData, translate } from '../src/engine/data.js';
import { createCharacter, describeChoices } from '../src/engine/character.js';
import { newGame, travel, interact, buyHere, getLocation, rest } from '../src/engine/world.js';
import { startDialogue, chooseOption, getDialogueView } from '../src/engine/dialogue.js';
import { applyEffects, combatStep } from '../src/engine/effects.js';
import { applyAbilityImprovement, hasPendingAsi } from '../src/engine/leveling.js';
import { listQuests } from '../src/engine/quests.js';
import { createSaveManager, MemoryStorage } from '../src/engine/save.js';
import { formatMoney } from '../src/engine/economy.js';
import { equip, getItemDef } from '../src/engine/inventory.js';

registerData(loadDataFromDisk());

const say = (text = '') => console.log(text);
const section = (title) => say(`\n== ${title} ==`);
const fmtEvents = (events) => events.forEach((e) => say(`  * ${translate(e.key, e.params)}`));
function fmtEntry(e) {
  const rolls = e.rolls.length ? `[${e.rolls.join(', ')}]` : '';
  const mod = e.modifier ? (e.modifier > 0 ? ` +${e.modifier}` : ` ${e.modifier}`) : '';
  let line = `  ${e.type}: ${e.label} ${e.expr ?? ''} ${rolls}${mod} = ${e.total}`;
  if (e.type === 'attack') line += ` contra CA ${e.ac}: ${e.crit ? 'CRÍTICO' : e.hit ? 'impacto' : 'fallo'}${e.hit ? `, daño ${e.damage}` : ''}`;
  if (e.type === 'check') line += ` contra CD ${e.dc}: ${e.success ? 'éxito' : 'fallo'}`;
  if (e.type === 'heal') line += ` (cura ${e.healed})`;
  return line;
}
const fmtEntries = (entries) => entries.forEach((e) => say(fmtEntry(e)));

// 1. Creación de personaje
section('Creación de personaje');
const wizardSteps = ['name', 'species', 'class', 'background', 'abilities', 'skills', 'equipment', 'companion', 'appearance', 'confirm'];
for (const step of wizardSteps) say(`  paso "${step}": ${describeChoices(step, { classId: 'fighter', backgroundId: 'soldier' }).type}`);
const character = createCharacter({
  name: 'Aldara', classId: 'fighter', speciesId: 'human', backgroundId: 'soldier',
  abilityMethod: 'pointbuy', abilityScores: { str: 15, dex: 12, con: 14, int: 8, wis: 10, cha: 8 },
  skillChoices: ['perception', 'survival'], equipmentChoice: 'A', companionId: 'lobo',
});
say(`  ${character.name}, guerrera humana nivel ${character.level}: PG ${character.maxHp}, CA ${character.ac}, oro ${formatMoney(character.cp)}`);
assert.equal(character.level, 1);
assert.ok(character.maxHp > 0 && character.ac >= 10);

let state = newGame(character, { seed: 2024 });
assert.equal(state.companion.id, 'lobo');
say(`  Compañero: ${state.companion.name} (${state.companion.hp} PG)`);

// 2. Plaza y misiones
section('Viaje y conversaciones');
let r = travel(state, 'plaza');
assert.equal(r.error, null);
state = r.state;
say(`  Llegas a: ${getLocation(state).name}`);

r = startDialogue(state, 'ilda');
state = r.state;
say(`  Ilda: ${getDialogueView(state).text.slice(0, 90)}...`);
r = chooseOption(state, 0);
state = r.state;
fmtEvents(r.events);
assert.equal(state.quests.la_luz_apagada.status, 'active');

r = startDialogue(state, 'tomas');
state = r.state;
r = chooseOption(state, 0);
state = r.state;
fmtEvents(r.events);
assert.equal(state.quests.gato_molinero.status, 'active');
state = { ...state, dialogue: null };

// 3. Taberna y mercado
r = travel(state, 'taberna');
state = r.state;
r = startDialogue(state, 'brenna');
state = r.state;
r = chooseOption(state, 0);
state = r.state;
fmtEvents(r.events);
assert.equal(state.quests.la_luz_apagada.stage, 1, 'la misión principal avanza tras hablar con Brenna');
state = { ...state, dialogue: null };

r = travel(state, 'plaza');
state = r.state;
r = travel(state, 'mercado');
state = r.state;
const before = state.player.cp;
r = buyHere(state, 'pescado_seco');
assert.equal(r.error, null);
state = r.state;
fmtEvents(r.events);
assert.equal(state.player.cp, before - 50);
say(`  Oro restante: ${formatMoney(state.player.cp)}`);

// 4. Camino del bosque: abrir el portón (ruta de fuerza bruta) y buscar al gato
section('Camino del bosque');
r = travel(state, 'plaza');
state = r.state;
let rngSeed = 0;
for (;;) {
  r = travel(state, 'camino_bosque');
  state = r.state;
  if (!state.combat) break;
  // Encuentro aleatorio: se resuelve atacando.
  say('  Encuentro aleatorio en el camino.');
  for (let i = 0; i < 60 && state.combat; i++) {
    const step = combatStep(state, { type: 'attack' });
    assert.equal(step.error, null);
    fmtEntries(step.entries);
    state = step.state;
  }
  state = travel(state, 'plaza').state;
  if (++rngSeed > 10) break;
}
assert.ok(!state.combat, 'no debe quedar un combate abierto');
assert.equal(state.location, 'camino_bosque');

for (let i = 0; i < 30 && !state.flags.torre_desbloqueada; i++) {
  r = interact(state, 'porton_derribar');
  if (r.error) break;
  state = r.state;
  fmtEntries(r.entries);
}
assert.ok(state.flags.torre_desbloqueada, 'el portón se abre con Atletismo');
for (let i = 0; i < 30 && !state.flags.gato_encontrado; i++) {
  r = interact(state, 'buscar_gato');
  if (r.error) break;
  state = r.state;
}
assert.ok(state.flags.gato_encontrado);
assert.equal(state.quests.gato_molinero.stage, 1);

// 5. Combate con tiradas registradas
section('Combate');
r = applyEffects(state, [{ type: 'startCombat', enemies: ['trasgo', 'bandido'] }]);
state = r.state;
assert.ok(state.combat);
say(`  Orden de iniciativa: ${state.combat.order.join(' > ')}`);
let rolled = 0;
for (let i = 0; i < 80 && state.combat; i++) {
  const step = combatStep(state, { type: 'attack' });
  assert.equal(step.error, null);
  for (const e of step.entries) {
    assert.ok(Array.isArray(e.rolls) && typeof e.total === 'number' && typeof e.modifier === 'number', 'cada tirada lleva rolls, modifier y total');
    rolled += 1;
  }
  fmtEntries(step.entries);
  state = step.state;
  if (step.over) fmtEvents(step.events);
}
assert.ok(!state.combat && !state.defeated, 'el combate termina en victoria');
assert.ok(rolled > 0);

// 6. Devolver al gato y subir de nivel
section('Misiones y nivel');
state = travel(state, 'plaza').state;
r = startDialogue(state, 'tomas');
state = r.state;
r = chooseOption(state, 0);
state = r.state;
fmtEvents(r.events);
assert.equal(state.quests.gato_molinero.status, 'completed');
say(`  Misiones: ${listQuests(state).map((q) => `${q.title} (${q.status})`).join(', ')}`);

r = applyEffects(state, [{ type: 'giveXp', amount: 2700 }]);
state = r.state;
fmtEvents(r.events);
assert.equal(state.player.level, 4);
assert.ok(hasPendingAsi(state.player));
const asi = applyAbilityImprovement(state.player, { increases: { str: 2 } });
assert.ok(asi.ok);
state = { ...state, player: asi.character };
say(`  Mejora de característica aplicada: FUE ${state.player.abilityScores.str}`);
assert.ok(!hasPendingAsi(state.player));

// 7. Guardar, cargar y comprobar igualdad profunda
section('Guardado');
const manager = createSaveManager(new MemoryStorage());
manager.save(1, state);
const loaded = manager.load(1);
assert.deepEqual(loaded, state);
say(`  Guardado y recargado en la ranura 1: ${JSON.stringify(manager.listSlots()[1].summary)}`);

// La partida recargada debe comportarse igual que la original (RNG incluido).
const a = interact(state, 'recoger_hierba');
const b = interact(loaded, 'recoger_hierba');
assert.deepEqual(a.state, b.state);
const z = rest(travel(travel(state, 'plaza').state, 'taberna').state);
assert.equal(z.error, null);
assert.equal(z.state.player.hp, z.state.player.maxHp);
void equip; void getItemDef;

say('\nSimulación completada correctamente.');
