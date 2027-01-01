import test from 'node:test';
import assert from 'node:assert/strict';
import { useData } from './helpers/data.js';
import { makeState, fakeRng } from './helpers/chars.js';
import {
  applyEffects, checkRequirement, checkRequirements, EFFECT_TYPES, EVENT_KEYS,
} from '../src/engine/effects.js';
import { questStatus, listQuests, currentObjective, startQuest, advanceQuest, completeQuest } from '../src/engine/quests.js';
import {
  travel, rest, interact, getExits, getPoints, describeScene, buyHere, sellHere, getShopStock, getSellList, newGame,
} from '../src/engine/world.js';
import { startDialogue, chooseOption, getDialogueView, endDialogue } from '../src/engine/dialogue.js';
import { getCount } from '../src/engine/inventory.js';
import { loadRaw } from '../scripts/lib/node-data.mjs';

const data = useData();
const E = (state, effects, ctx) => applyEffects(state, effects, ctx);

test('los efectos no modifican el estado original y devuelven eventos con clave', () => {
  const state = makeState('fighter');
  const copy = structuredClone(state);
  const r = E(state, [{ type: 'setFlag', flag: 'a' }, { type: 'giveItem', id: 'torch', qty: 2 }, { type: 'giveGold', gp: 1 }]);
  assert.deepEqual(state, copy);
  assert.equal(r.state.flags.a, true);
  assert.equal(getCount(r.state.player, 'torch'), 2);
  for (const ev of r.events) assert.ok(EVENT_KEYS.includes(ev.key), ev.key);
  assert.ok(r.state.rng !== undefined);
});

test('setFlag, clearFlag, giveItem, removeItem', () => {
  let s = makeState('fighter');
  s = E(s, [{ type: 'setFlag', flag: 'x' }, { type: 'setFlag', flag: 'n', value: 3 }]).state;
  assert.equal(s.flags.x, true);
  assert.equal(s.flags.n, 3);
  s = E(s, [{ type: 'clearFlag', flag: 'x' }]).state;
  assert.equal('x' in s.flags, false);
  s = E(s, [{ type: 'giveItem', id: 'pocion_curacion', qty: 3 }, { type: 'removeItem', id: 'pocion_curacion', qty: 2 }]).state;
  assert.equal(getCount(s.player, 'pocion_curacion'), 1);
  s = E(s, [{ type: 'removeItem', id: 'pocion_curacion', qty: 5 }]).state; // no falla si no hay suficientes
  assert.equal(getCount(s.player, 'pocion_curacion'), 1);
  assert.throws(() => E(s, [{ type: 'giveItem', id: 'no_existe' }]));
});

test('giveGold y takeGold trabajan en cobre entero', () => {
  let s = makeState('fighter');
  const base = s.player.cp;
  s = E(s, [{ type: 'giveGold', gp: 2, sp: 3, cp: 4 }]).state;
  assert.equal(s.player.cp, base + 234);
  s = E(s, [{ type: 'giveGold', cp: 7 }]).state;
  assert.equal(s.player.cp, base + 241);
  s = E(s, [{ type: 'takeGold', gp: 1 }]).state;
  assert.equal(s.player.cp, base + 141);
  s = E(s, [{ type: 'takeGold', gp: 9999 }]).state;
  assert.equal(s.player.cp, 0);
});

test('giveXp sube de nivel, avisa de la mejora pendiente y reescala al compañero', () => {
  const s = makeState('fighter');
  const r = E(s, [{ type: 'giveXp', amount: 2700 }]);
  assert.equal(r.state.player.level, 4);
  assert.equal(r.state.companion.level, 4);
  assert.equal(r.state.companion.maxHp, s.companion.maxHp + 5 * 3);
  const keys = r.events.map((e) => e.key);
  assert.ok(keys.includes('evento.xp_ganado') && keys.includes('evento.sube_nivel') && keys.includes('evento.mejora_pendiente'));
});

test('moveTo, heal, recruitCompanion, adjustCompanion, say', () => {
  let s = makeState('fighter');
  s = E(s, [{ type: 'moveTo', location: 'mercado' }]).state;
  assert.equal(s.location, 'mercado');
  assert.ok(s.visited.includes('mercado'));
  assert.throws(() => E(s, [{ type: 'moveTo', location: 'luna' }]));
  s.player.hp = 3;
  s.companion.hp = 1;
  const healed = E(s, [{ type: 'heal', amount: 4 }]).state;
  assert.equal(healed.player.hp, 7);
  assert.equal(E(s, [{ type: 'heal', full: true, companion: true }]).state.companion.hp, s.companion.maxHp);
  const recruited = E(s, [{ type: 'recruitCompanion', id: 'erudita' }]).state;
  assert.equal(recruited.companion.id, 'erudita');
  assert.equal(recruited.player.companionId, 'erudita');
  assert.equal(E(s, [{ type: 'adjustCompanion', hp: 3 }]).state.companion.hp, 4);
  assert.equal(E(s, [{ type: 'adjustCompanion', hp: -99 }]).state.companion.hp, 0);
  assert.deepEqual(E(s, [{ type: 'say', text: 'hola' }]).events, [{ key: 'evento.mensaje', params: { text: 'hola' } }]);
});

test('startCombat crea el combate y conserva onVictory; no reinicia uno activo', () => {
  let s = makeState('fighter');
  s = E(s, [{ type: 'startCombat', enemies: ['trasgo'], onVictory: [{ type: 'setFlag', flag: 'ok' }] }]).state;
  assert.equal(s.combat.status, 'active');
  assert.deepEqual(s.combat.onVictory, [{ type: 'setFlag', flag: 'ok' }]);
  const again = E(s, [{ type: 'startCombat', enemies: ['bandido'] }]).state;
  assert.equal(again.combat.combatants.filter((c) => c.side === 'enemy').length, 1);
  assert.equal(again.combat.combatants.find((c) => c.side === 'enemy').enemyId, 'trasgo');
});

test('efecto condicional if con then y else, y efectos desconocidos', () => {
  const s = makeState('fighter');
  const eff = [{ type: 'if', requires: [{ type: 'hasFlag', flag: 'f' }], then: [{ type: 'setFlag', flag: 'si' }], else: [{ type: 'setFlag', flag: 'no' }] }];
  assert.equal(E(s, eff).state.flags.no, true);
  assert.equal(E({ ...s, flags: { f: true } }, eff).state.flags.si, true);
  assert.throws(() => E(s, [{ type: 'explotar' }]), /Efecto desconocido/);
  assert.ok(EFFECT_TYPES.includes('giveXp'));
});

test('requisitos: flags, objetos, nivel, misiones, oro y compañero', () => {
  let s = makeState('fighter');
  const ok = (req) => checkRequirement(s, req).met;
  assert.equal(ok({ type: 'hasFlag', flag: 'z' }), false);
  assert.equal(ok({ type: 'notFlag', flag: 'z' }), true);
  s = E(s, [{ type: 'setFlag', flag: 'z' }, { type: 'giveItem', id: 'torch', qty: 2 }]).state;
  assert.equal(ok({ type: 'hasFlag', flag: 'z' }), true);
  assert.equal(ok({ type: 'notFlag', flag: 'z' }), false);
  assert.equal(ok({ type: 'hasItem', id: 'torch', qty: 2 }), true);
  assert.equal(ok({ type: 'hasItem', id: 'torch', qty: 3 }), false);
  assert.equal(ok({ type: 'minLevel', level: 1 }), true);
  assert.equal(ok({ type: 'minLevel', level: 2 }), false);
  assert.equal(ok({ type: 'hasGold', gp: 1 }), true);
  assert.equal(ok({ type: 'hasGold', gp: 99999 }), false);
  assert.equal(ok({ type: 'hasCompanion', id: 'lobo' }), true);
  assert.equal(ok({ type: 'hasCompanion', id: 'gato' }), false);
  assert.equal(ok({ type: 'questStatus', quest: 'gato_molinero', status: 'notStarted' }), true);
  s = E(s, [{ type: 'startQuest', id: 'gato_molinero' }]).state;
  assert.equal(ok({ type: 'questStage', quest: 'gato_molinero', stage: 0 }), true);
  assert.equal(ok({ type: 'questStage', quest: 'gato_molinero', stage: 1 }), false);
  assert.equal(ok({ type: 'questStatus', quest: 'gato_molinero', status: 'active' }), true);
  assert.throws(() => checkRequirement(s, { type: 'rara' }));
  assert.equal(checkRequirements(s, [{ type: 'hasFlag', flag: 'z' }, { type: 'minLevel', level: 9 }]).met, false);
  assert.equal(checkRequirements(s, undefined).met, true);
});

test('abilityCheck: solo tira cuando se pide y devuelve la entrada', () => {
  const s = makeState('fighter');
  const req = { type: 'abilityCheck', skill: 'athletics', dc: 15 };
  const dry = checkRequirement(s, req);
  assert.equal(dry.met, true);
  assert.deepEqual(dry.pending, { skill: 'athletics', dc: 15 });
  const win = checkRequirement(s, req, { roll: true, rng: fakeRng([15]) });
  assert.equal(win.met, true);
  assert.equal(win.entry.total, 15 + win.entry.modifier);
  const lose = checkRequirement(s, req, { roll: true, rng: fakeRng([1]) });
  assert.equal(lose.met, false);
  const viaIf = E(s, [{ type: 'if', requires: [req], then: [{ type: 'setFlag', flag: 'fuerte' }] }], { rng: fakeRng([20]) });
  assert.equal(viaIf.state.flags.fuerte, true);
  assert.equal(viaIf.entries.length, 1);
});

// --- Misiones ---

test('misión: inicio, avance, finalización y recompensas', () => {
  const s0 = makeState('fighter');
  let r = startQuest(s0, 'gato_molinero');
  assert.equal(r.state.quests.gato_molinero.status, 'active');
  assert.equal(startQuest(r.state, 'gato_molinero').state, r.state, 'iniciar dos veces no hace nada');
  r = advanceQuest(r.state, 'gato_molinero');
  assert.equal(r.state.quests.gato_molinero.stage, 1);
  assert.equal(currentObjective(r.state, 'gato_molinero'), data.quests.gato_molinero.stages[1].objective);
  const done = completeQuest(r.state, 'gato_molinero');
  assert.equal(done.state.quests.gato_molinero.status, 'completed');
  assert.deepEqual(done.effects.map((e) => e.type), ['giveXp', 'giveGold', 'giveItem']);
  assert.equal(advanceQuest(s0, 'gato_molinero').state, s0, 'sin iniciar no avanza');
});

function runFlags(state, flags) {
  let s = state;
  for (const flag of flags) s = E(s, [{ type: 'setFlag', flag }]).state;
  return s;
}

const MAIN = ['hablo_brenna_torre', 'torre_desbloqueada', 'boss_derrotado', 'luz_encendida'];
const SIDE = ['gato_encontrado', 'gato_devuelto'];

test('misión principal y secundaria: principal primero y luego la secundaria', () => {
  let s = E(makeState('fighter'), [{ type: 'startQuest', id: 'la_luz_apagada' }, { type: 'startQuest', id: 'gato_molinero' }]).state;
  const xp0 = s.player.xp;
  s = runFlags(s, MAIN);
  assert.equal(questStatus(s, 'la_luz_apagada'), 'completed');
  assert.equal(questStatus(s, 'gato_molinero'), 'active');
  assert.equal(getCount(s.player, 'espada_luz'), 1);
  assert.ok(s.player.xp >= xp0 + 400);
  assert.equal(s.player.level, 2);
  s = runFlags(s, SIDE);
  assert.equal(questStatus(s, 'gato_molinero'), 'completed');
  assert.equal(getCount(s.player, 'pocion_curacion'), 1);
});

test('misión secundaria primero y luego la principal', () => {
  let s = E(makeState('fighter'), [{ type: 'startQuest', id: 'gato_molinero' }, { type: 'startQuest', id: 'la_luz_apagada' }]).state;
  s = runFlags(s, SIDE);
  assert.equal(questStatus(s, 'gato_molinero'), 'completed');
  assert.equal(questStatus(s, 'la_luz_apagada'), 'active');
  assert.equal(s.quests.la_luz_apagada.stage, 0);
  s = runFlags(s, MAIN);
  assert.equal(questStatus(s, 'la_luz_apagada'), 'completed');
  assert.deepEqual(listQuests(s).map((q) => q.status), ['completed', 'completed']);
});

test('la misión secundaria puede completarse sin tocar la principal, y viceversa', () => {
  let s = E(makeState('fighter'), [{ type: 'startQuest', id: 'gato_molinero' }]).state;
  s = runFlags(s, SIDE);
  assert.equal(questStatus(s, 'la_luz_apagada'), 'notStarted');
  let t = E(makeState('fighter'), [{ type: 'startQuest', id: 'la_luz_apagada' }]).state;
  t = runFlags(t, MAIN);
  assert.equal(questStatus(t, 'gato_molinero'), 'notStarted');
});

test('las etapas se cumplen al instante si la condición ya se daba (objeto en mano)', () => {
  let s = E(makeState('fighter'), [{ type: 'giveItem', id: 'hierba_luna' }, { type: 'startQuest', id: 'hierbas_para_lira' }]).state;
  assert.equal(s.quests.hierbas_para_lira.stage, 1);
  s = E(s, [{ type: 'setFlag', flag: 'hierbas_entregadas' }]).state;
  assert.equal(questStatus(s, 'hierbas_para_lira'), 'completed');
  assert.equal(getCount(s.player, 'amuleto_bosque'), 1);
});

// --- Mundo y diálogos ---

const at = (state, location) => ({ ...state, location, visited: [...new Set([...state.visited, location])] });

test('mundo abierto: toda salida sin bandera de historia está siempre disponible', () => {
  const s = makeState('fighter');
  for (const loc of data.lists.locations) {
    const view = getExits(at(s, loc.id));
    for (const exit of loc.exits) {
      const gated = !!exit.requires?.length;
      const v = view.find((x) => x.to === exit.to);
      if (!gated) assert.equal(v?.available, true, `${loc.id} -> ${exit.to}`);
      else assert.equal(v === undefined || v.available === false, true);
    }
  }
  // Alcanzable sin ninguna bandera: todo menos la torre y la arboleda.
  const reach = new Set([s.location]);
  const queue = [s.location];
  while (queue.length) {
    const cur = queue.shift();
    for (const x of getExits(at(s, cur))) if (x.available && !reach.has(x.to)) { reach.add(x.to); queue.push(x.to); }
  }
  assert.deepEqual([...reach].sort(), ['camino_bosque', 'mercado', 'plaza', 'taberna']);
  // Con las banderas de historia se llega a todas.
  const full = { ...s, flags: { torre_desbloqueada: true, arboleda_descubierta: true } };
  const all = new Set(getExits(at(full, 'camino_bosque')).filter((x) => x.available).map((x) => x.to));
  assert.ok(all.has('torre') && all.has('arboleda'));
  assert.equal(data.lists.locations.length, 6);
});

test('la arboleda está oculta hasta descubrirla; la torre se ve bloqueada', () => {
  const s = at(makeState('fighter'), 'camino_bosque');
  const exits = getExits(s);
  assert.equal(exits.find((x) => x.to === 'arboleda'), undefined);
  const torre = exits.find((x) => x.to === 'torre');
  assert.equal(torre.available, false);
  assert.ok(torre.lockedText);
  assert.equal(travel(s, 'torre').error, 'salida_bloqueada');
  assert.equal(travel(s, 'taberna').error, 'sin_salida');
});

test('travel mueve al jugador, marca visitada y puede provocar un encuentro', () => {
  let s = makeState('fighter');
  let r = travel(s, 'plaza');
  assert.equal(r.state.location, 'plaza');
  assert.ok(r.state.visited.includes('plaza'));
  assert.equal(travel(r.state, 'camino_bosque', { rng: fakeRng([1, 1, 1]) }).state.combat.status, 'active', 'dado bajo: hay encuentro');
  const quiet = travel(r.state, 'camino_bosque', { rng: fakeRng([100]) });
  assert.equal(quiet.state.combat, null);
  assert.equal(quiet.encounter, null);
  // Con RNG real se dan ambos resultados en algunas semillas.
  let fights = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const st = { ...makeState('fighter', {}, seed), location: 'plaza' };
    if (travel(st, 'camino_bosque').state.combat) fights += 1;
  }
  assert.ok(fights > 5 && fights < 55, `encuentros: ${fights}`);
  assert.equal(travel(quiet.state, 'plaza', {}).error, null);
  assert.equal(travel({ ...s, combat: { status: 'active' } }, 'plaza').error, 'combate_activo');
});

test('descansar restaura PG, usos de habilidad y compañero; cuesta dinero en la taberna', () => {
  let s = makeState('wizard');
  s.player.hp = 1;
  s.player.abilities.find((a) => a.id === 'dardo_magico').uses = 0;
  s.companion.hp = 0;
  const r = rest(s);
  assert.equal(r.error, null);
  assert.equal(r.state.player.hp, r.state.player.maxHp);
  assert.equal(r.state.player.abilities.find((a) => a.id === 'dardo_magico').uses, 2);
  assert.equal(r.state.companion.hp, r.state.companion.maxHp);
  assert.equal(r.state.player.cp, s.player.cp - 50);
  assert.equal(r.state.day, 2);
  assert.equal(rest({ ...s, player: { ...s.player, cp: 10 } }).error, 'fondos_insuficientes');
  assert.equal(rest(at(s, 'plaza')).error, 'descanso_no_permitido');
  const free = rest(at(s, 'arboleda'));
  assert.equal(free.state.player.cp, s.player.cp);
});

test('puntos de interés: una vez, con prueba y reintento tras fallar', () => {
  let s = at(makeState('fighter'), 'camino_bosque');
  const first = interact(s, 'recoger_hierba');
  assert.equal(getCount(first.state.player, 'hierba_luna'), 1);
  const second = interact(first.state, 'recoger_hierba');
  assert.equal(second.error, 'ya_hecho');
  assert.equal(getCount(second.state.player, 'hierba_luna'), 1);
  assert.equal(interact(s, 'no_existe').error, 'sin_punto');
  assert.equal(interact(s, 'porton_forzar').error, 'requisitos', 'solo con la misión activa');
  s = E(s, [{ type: 'startQuest', id: 'la_luz_apagada' }]).state;
  const fail = interact(s, 'sendero_oculto', { rng: fakeRng([1]) });
  assert.equal(fail.check.success, false);
  assert.ok(!fail.state.flags.arboleda_descubierta);
  assert.equal(interact(fail.state, 'sendero_oculto', { rng: fakeRng([20]) }).state.flags.arboleda_descubierta, true, 'se puede reintentar');
  const door = interact(s, 'porton_forzar', { rng: fakeRng([1]) });
  assert.equal(door.check.success, false);
  assert.equal(interact(door.state, 'porton_forzar', { rng: fakeRng([20]) }).error, 'ya_hecho', 'la puerta no admite reintentos');
  assert.ok(getPoints(s).some((p) => p.id === 'porton_derribar' && p.check.dc === 15));
});

test('varias rutas para desbloquear la torre: forzar, derribar, pagar a Gorm, persuadir', () => {
  const base = E(at(makeState('fighter'), 'camino_bosque'), [{ type: 'startQuest', id: 'la_luz_apagada' }]).state;
  assert.equal(interact(base, 'porton_forzar', { rng: fakeRng([20]) }).state.flags.torre_desbloqueada, true);
  assert.equal(interact(base, 'porton_derribar', { rng: fakeRng([20]) }).state.flags.torre_desbloqueada, true);
  let s = at(base, 'mercado');
  s.player.cp = 3000;
  s = startDialogue(s, 'gorm').state;
  const view = getDialogueView(s);
  assert.equal(view.speaker, 'Gorm Yunque');
  assert.ok(view.choices.some((c) => c.text.includes('llave')));
  s = chooseOption(s, 0).state; // gorm_llave
  const pay = getDialogueView(s).choices.find((c) => c.text.startsWith('Pagar'));
  const paid = chooseOption(s, pay.index);
  assert.equal(paid.state.flags.torre_desbloqueada, true);
  assert.equal(getCount(paid.state.player, 'llave_torre'), 1);
  assert.equal(paid.state.player.cp, 1000);
  // Persuadir
  const pers = getDialogueView(s).choices.find((c) => c.check?.skill === 'persuasion');
  assert.deepEqual(pers.check, { skill: 'persuasion', dc: 13 });
  const won = chooseOption(s, pers.index, { rng: fakeRng([20]) });
  assert.equal(won.state.flags.torre_desbloqueada, true);
  assert.equal(won.check.success, true);
  const lost = chooseOption(s, pers.index, { rng: fakeRng([1]) });
  assert.ok(!lost.state.flags.torre_desbloqueada);
  assert.equal(lost.state.dialogue.nodeId, 'gorm_llave');
  assert.ok(lost.resultText);
  // Sin dinero no aparece la opción de pagar
  s.player.cp = 0;
  assert.ok(!getDialogueView(s).choices.some((c) => c.text.startsWith('Pagar')));
  assert.equal(chooseOption(s, 0).error, 'requisitos');
});

test('diálogos: ramas por estado de misión, efectos y fin de conversación', () => {
  let s = at(makeState('fighter'), 'plaza');
  s = startDialogue(s, 'ilda').state;
  let view = getDialogueView(s);
  assert.ok(view.text.includes('Forastero, Prueba'), '{jugador} se sustituye por el nombre');
  assert.equal(view.choices.length, 2);
  let r = chooseOption(s, view.choices[0].index);
  assert.equal(r.state.quests.la_luz_apagada.status, 'active');
  assert.equal(r.state.dialogue.nodeId, 'ilda_aceptada');
  assert.ok(r.events.some((e) => e.key === 'evento.mision_iniciada'));
  r = chooseOption(r.state, 1); // sin next: termina
  assert.equal(r.ended, true);
  assert.equal(r.state.dialogue, null);
  // Al volver, Ilda habla según la misión activa.
  s = startDialogue(r.state, 'ilda').state;
  assert.equal(s.dialogue.nodeId, 'ilda_activa');
  assert.equal(endDialogue(s).dialogue, null);
  assert.equal(startDialogue(s, 'nadie').error, 'sin_pnj');
  assert.equal(chooseOption(makeState('fighter'), 0).error, 'sin_dialogo');
  assert.equal(chooseOption(s, 9).error, 'opcion_invalida');
});

test('la misión del gato se completa entregando a Bigotes a Tomás', () => {
  let s = at(makeState('fighter'), 'plaza');
  s = chooseOption(startDialogue(s, 'tomas').state, 0).state;
  assert.equal(s.quests.gato_molinero.status, 'active');
  s = { ...s, dialogue: null, location: 'camino_bosque' };
  s = interact(s, 'buscar_gato', { rng: fakeRng([20]) }).state;
  assert.equal(s.quests.gato_molinero.stage, 1);
  s = startDialogue({ ...s, location: 'plaza' }, 'tomas').state;
  assert.equal(s.dialogue.nodeId, 'tomas_entrega');
  s = chooseOption(s, 0).state;
  assert.equal(questStatus(s, 'gato_molinero'), 'completed');
  assert.equal(s.dialogue.nodeId, 'tomas_gracias');
});

test('alternativa del gato: pescado seco como cebo', () => {
  let s = at(makeState('fighter'), 'camino_bosque');
  s = E(s, [{ type: 'startQuest', id: 'gato_molinero' }]).state;
  assert.equal(interact(s, 'cebo_pescado').error, 'requisitos');
  s = E(s, [{ type: 'giveItem', id: 'pescado_seco' }]).state;
  const r = interact(s, 'cebo_pescado');
  assert.equal(r.state.flags.gato_encontrado, true);
  assert.equal(getCount(r.state.player, 'pescado_seco'), 0);
  assert.equal(r.state.quests.gato_molinero.stage, 1);
});

test('jefe final: subir a la cima inicia el combate y la victoria fija boss_derrotado', () => {
  let s = at(makeState('fighter'), 'torre');
  s = E(s, [{ type: 'startQuest', id: 'la_luz_apagada' }, { type: 'setFlag', flag: 'hablo_brenna_torre' }, { type: 'setFlag', flag: 'torre_desbloqueada' }]).state;
  assert.equal(interact(s, 'encender_faro').error, 'requisitos');
  s = interact(s, 'subir_cima').state;
  assert.equal(s.combat.combatants.filter((c) => c.side === 'enemy').length, 2);
  assert.equal(s.combat.canFlee, true, 'Morvan no impide huir en el prototipo');
  assert.ok(s.combat.onVictory.some((e) => e.flag === 'boss_derrotado'));
  const done = E({ ...s, combat: null }, s.combat.onVictory);
  assert.equal(done.state.flags.boss_derrotado, true);
  assert.equal(done.state.quests.la_luz_apagada.stage, 3);
  const lit = interact(done.state, 'encender_faro');
  assert.equal(questStatus(lit.state, 'la_luz_apagada'), 'completed');
});

test('tienda del mercado: comprar, vender y listas', () => {
  let s = at(makeState('fighter'), 'mercado');
  assert.equal(describeScene(s).shop.name, 'Puesto de Pip');
  const stock = getShopStock(s);
  assert.ok(stock.find((x) => x.id === 'pocion_curacion').priceText === '50 po');
  const cp0 = s.player.cp;
  const bought = buyHere(s, 'torch', 3);
  assert.equal(bought.state.player.cp, cp0 - 3);
  assert.equal(buyHere(s, 'plate').error, 'no_en_tienda');
  const sold = sellHere(bought.state, 'flail');
  assert.equal(sold.state.player.cp, cp0 - 3 + 500);
  assert.ok(getSellList(s).some((x) => x.id === 'flail' && x.price === 500));
  assert.ok(!getSellList(s).some((x) => x.id === 'llave_torre'));
  assert.equal(buyHere(at(s, 'plaza'), 'torch').error, 'sin_tienda');
  assert.ok(bought.events[0].key === 'evento.compra');
});

test('newGame crea un estado JSON plano con compañero y ubicación inicial', () => {
  const s = makeState('bard', { companionId: 'gato' });
  assert.equal(s.location, 'taberna');
  assert.equal(s.companion.id, 'gato');
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.equal(makeState('bard', { companionId: undefined }).companion, null);
  assert.equal(newGame(s.player, { seed: 5 }).rng, 5);
});

test('datos del mundo: 6 ubicaciones, 6 PNJ, 3 misiones y enemigos con jefe', () => {
  const { raw } = loadRaw();
  assert.equal(raw.locations.length, 6);
  assert.equal(raw.npcs.length, 6);
  assert.equal(raw.quests.filter((q) => q.type === 'main')[0].stages.length, 4);
  assert.equal(raw.quests.filter((q) => q.type === 'side').length, 2);
  assert.equal(raw.enemies.filter((e) => e.boss).length, 1);
  assert.equal(raw.enemies.length, 5);
  assert.equal(raw.companions.filter((c) => c.kind === 'person').length, 3);
  assert.equal(raw.companions.filter((c) => c.kind === 'animal').length, 4);
  assert.ok(raw.npcs.every((n) => n.portrait === null && n.portraitSeed));
});
