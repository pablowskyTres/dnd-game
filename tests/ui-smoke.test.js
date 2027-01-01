import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useData } from './helpers/data.js';
import {
  FakeDocument, click, hasButton, buttons, textOf, typeInto, input, svgCount, findAll,
} from './helpers/fake-dom.js';
import { setDocument } from '../src/ui/dom.js';
import { setTable } from '../src/ui/i18n.js';
import { createApp } from '../src/ui/app.js';
import { MemoryStorage } from '../src/engine/save.js';
import { applyEffects } from '../src/engine/effects.js';
import { formatRoll, renderRoll } from '../src/ui/dice.js';
import { createRng } from '../src/engine/rng.js';
import { rollAbilityScores } from '../src/engine/rules.js';
import { CREATION_STEPS, describeChoices } from '../src/engine/character.js';
import { makeState } from './helpers/chars.js';
import { readFile } from 'node:fs/promises';
import { loadData } from '../src/engine/data.js';
import { loadI18n } from '../src/ui/i18n.js';

const data = useData();

function makeApp(storage = new MemoryStorage()) {
  const doc = new FakeDocument();
  setDocument(doc);
  setTable(data.i18n);
  const root = doc.createElement('div');
  const app = createApp({ root, storage, now: () => 1700000000000, seedFn: () => 4242, schedule: null });
  return { app, root, doc };
}

/** Recorre todo el asistente con clics simulados y devuelve la aplicación con la partida creada. */
function createViaWizard(ctx, { method = 'pointbuy' } = {}) {
  const { app, root } = ctx;
  app.go('title');
  assert.ok(hasButton(root, 'Nueva partida'));
  assert.ok(buttons(root).find((b) => /Continuar/.test(b.textContent)).disabled, 'sin guardados no se puede continuar');
  click(root, 'Nueva partida');

  const seen = [];
  const title = () => findAll(root, (n) => n.tagName === 'H1')[0].textContent;
  // name
  seen.push(title());
  click(root, 'Siguiente');
  assert.match(textOf(root), /nombre/i, 'el nombre es obligatorio');
  typeInto(input(root), 'Aldara');
  click(root, 'Siguiente');
  // species
  seen.push(title());
  const species = describeChoices('species').options.find((o) => o.id === 'elf');
  assert.ok(textOf(root).includes(species.description), 'se muestra la descripción de la especie');
  assert.ok(buttons(root).find((b) => /Siguiente/.test(b.textContent)).disabled);
  click(root, species.name);
  click(root, 'Siguiente');
  // class
  seen.push(title());
  click(root, data.classes.fighter.name);
  click(root, 'Siguiente');
  // background
  seen.push(title());
  click(root, data.backgrounds.soldier.name);
  click(root, 'Siguiente');
  // abilities
  seen.push(title());
  if (method === 'pointbuy') {
    assert.match(textOf(root), /27/);
    click(root, /Subir Fuerza/);
    click(root, /Subir Fuerza/);
    assert.match(textOf(root), /Puntos restantes: 25/, 'los puntos restantes bajan al subir una característica');
    click(root, /Bajar Fuerza/);
    click(root, /Subir Destreza/);
    for (let i = 0; i < 20; i++) {
      const up = buttons(root).find((b) => /Subir Constitución/.test(b.attributes['aria-label'] ?? '') && !b.disabled);
      if (!up) break;
      up.click();
    }
  } else if (method === 'standard') {
    click(root, 'Conjunto estándar');
    assert.ok(textOf(root).includes('15'));
    const first = buttons(root).find((b) => /cambiar valor/.test(b.attributes['aria-label'] ?? ''));
    first.click();
  } else {
    click(root, 'Tirar 4d6 (');
    click(root, 'Tirar 4d6');
    assert.ok(findAll(root, (n) => /\bdie\b/.test(n.className)).length >= 24, 'se dibujan los 24 dados');
    click(root, /Tirar otra vez/);
  }
  click(root, 'Siguiente');
  // skills
  seen.push(title());
  const skills = describeChoices('skills', { classId: 'fighter', backgroundId: 'soldier' });
  for (const s of skills.options.slice(0, skills.count)) click(root, s.name);
  click(root, 'Siguiente');
  // equipment
  seen.push(title());
  click(root, 'Equipo de la clase');
  click(root, 'Siguiente');
  // companion
  seen.push(title());
  assert.ok(svgCount(root) >= 7, 'vista previa con retrato de cada compañero');
  click(root, data.companions.lobo.name);
  click(root, 'Siguiente');
  // appearance
  seen.push(title());
  assert.equal(svgCount(root), 1, 'retrato en vivo');
  const before = findAll(root, (n) => n.html)[0].html;
  click(root, /Aleatorio/);
  assert.notEqual(findAll(root, (n) => n.html)[0].html, before, 'Aleatorio cambia el retrato');
  click(root, /Siguiente Peinado/);
  click(root, 'Siguiente');
  // confirm
  seen.push(title());
  assert.ok(textOf(root).includes('Aldara'));
  assert.equal(seen.length, CREATION_STEPS.length);
  click(root, 'Confirmar');
  return seen;
}

test('el asistente de creación recorre todos los pasos y crea el personaje', () => {
  const ctx = makeApp();
  const seen = createViaWizard(ctx);
  assert.equal(new Set(seen).size, CREATION_STEPS.length, 'cada paso tiene su propio título');
  const { app, root } = ctx;
  assert.equal(app.screen, 'explore');
  assert.equal(app.game.player.name, 'Aldara');
  assert.equal(app.game.player.classId, 'fighter');
  assert.equal(app.game.player.speciesId, 'elf');
  assert.equal(app.game.companion.id, 'lobo');
  assert.ok(app.game.player.appearance && app.game.player.portraitSeed);
  assert.ok(textOf(root).includes(data.locations[app.game.location].name));
  assert.ok(!app.saves.listSlots()[0].empty, 'autoguardado al empezar');
});

test('el asistente funciona con el conjunto estándar y con 4d6', () => {
  for (const method of ['standard', 'roll']) {
    const ctx = makeApp();
    createViaWizard(ctx, { method });
    assert.equal(ctx.app.screen, 'explore', method);
    assert.equal(ctx.app.game.player.name, 'Aldara');
  }
});

test('barra superior, navegación inferior y botones con etiquetas en español', () => {
  const ctx = makeApp();
  createViaWizard(ctx);
  const { root } = ctx;
  for (const label of ['Explorar', 'Personaje', 'Inventario', 'Diario', 'Menú']) assert.ok(hasButton(root, label), label);
  assert.match(textOf(root), /Aldara/);
  assert.match(textOf(root), /PG \d+\/\d+/);
  assert.equal(findAll(root, (n) => n.attributes.role === 'progressbar').length, 1);
});

test('exploración, diálogo con retrato y pruebas con CD visible', () => {
  const ctx = makeApp();
  createViaWizard(ctx);
  const { app, root } = ctx;
  const exits = buttons(root).filter((b) => /^Ir a/.test(b.textContent));
  assert.ok(exits.length > 0, 'hay salidas');
  click(root, /Ir a .*Plaza/);
  assert.equal(app.game.location, 'plaza');
  assert.ok(!app.saves.listSlots()[0].empty);
  click(root, 'Hablar con Ilda Vellón');
  assert.equal(app.screen, 'dialogue');
  assert.ok(svgCount(root) >= 1, 'retrato del interlocutor');
  assert.match(textOf(root), /Ilda/);
  const choices = buttons(root).filter((b) => /choice/.test(b.className));
  assert.ok(choices.length > 0);
  choices[0].click();
  assert.ok(app.game.quests.la_luz_apagada, 'la misión se acepta con un clic');
  click(root, 'Diario');
  assert.match(textOf(root), /La Luz Apagada/);
  // Diálogo con prueba: se ve la CD en el botón.
  const node = Object.values(data.dialogues).find((n) => (n.choices ?? []).some((c) => c.check && !c.requires));
  assert.ok(node, 'algún diálogo tiene pruebas');
  app.game = { ...app.game, dialogue: { npcId: 'ilda', nodeId: node.id } };
  app.go('dialogue');
  assert.match(textOf(root), /CD \d+/);
});

test('pantalla de combate: turnos, acciones, tiradas con dados y final', () => {
  const ctx = makeApp();
  createViaWizard(ctx);
  const { app, root } = ctx;
  const started = applyEffects(app.game, [{ type: 'startCombat', enemies: ['trasgo', 'trasgo'] }]);
  app.commit(started);
  assert.equal(app.screen, 'combat');
  for (const label of ['Atacar', 'Habilidad', 'Objeto', 'Defender', 'Huir']) assert.ok(hasButton(root, label), label);
  assert.ok(findAll(root, (n) => n.tagName === 'OL').length === 1, 'tira de iniciativa');
  assert.ok(svgCount(root) >= 3, 'retratos de enemigos y aliados');
  assert.ok(app.game.portraits && Object.keys(app.game.portraits).length >= 1, 'aspecto del segundo trasgo guardado en el estado');
  click(root, 'Habilidad');
  assert.ok(buttons(root).some((b) => /sub/.test(b.className)), 'submenú de habilidades');
  click(root, 'Defender');
  assert.match(textOf(root), /d20 \(\d+\)/);
  for (let i = 0; i < 80 && app.screen === 'combat'; i++) click(root, 'Atacar');
  assert.ok(['combatEnd'].includes(app.screen), `fin de combate, pantalla ${app.screen}`);
  assert.match(textOf(root), /Victoria|Derrota|huido/i);
  assert.match(textOf(ctx.root) + app.log.map((l) => l.text ?? formatRoll(l.entry)).join(' '), /vs CA \d+: (Impacto|Fallo|Crítico)/);
  click(root, /Seguir|Continuar/i);
  assert.equal(app.screen, 'explore');
});

test('inventario, hoja de personaje, diario, menú, tienda y créditos se dibujan', () => {
  const ctx = makeApp();
  createViaWizard(ctx);
  const { app, root } = ctx;
  click(root, 'Inventario');
  assert.match(textOf(root), /Mochila/);
  assert.ok(buttons(root).some((b) => /Mano principal|Equipar/.test(b.textContent)));
  click(root, 'Personaje');
  assert.match(textOf(root), /Salvaciones/);
  assert.ok(svgCount(root) >= 2, 'retrato del jugador y del compañero');
  click(root, 'Diario');
  assert.match(textOf(root), /misiones/i);
  click(root, 'Menú');
  assert.match(textOf(root), /Exportar/);
  click(root, 'Créditos');
  assert.match(textOf(root), /SRD/);
  click(root, 'Volver');
  // Tienda del mercado.
  const state = { ...app.game, location: 'mercado', visited: [...app.game.visited, 'mercado'] };
  app.game = state;
  app.go('explore');
  click(root, 'Tienda');
  assert.ok(buttons(root).some((b) => /Comprar|·/.test(b.textContent)));
  const buy = buttons(root).find((b) => /Pescado/.test(b.textContent));
  const gold = app.game.player.cp;
  buy.click();
  assert.ok(app.game.player.cp < gold, 'comprar descuenta oro');
});

test('guardar en ranura, continuar desde el título y descartar guardados corruptos', () => {
  const storage = new MemoryStorage();
  const one = makeApp(storage);
  createViaWizard(one);
  click(one.root, 'Menú');
  const saveButtons = buttons(one.root).filter((b) => b.textContent === 'Guardar');
  saveButtons[0].click();
  assert.ok(!one.app.saves.listSlots()[1].empty);
  const two = makeApp(storage);
  two.app.go('title');
  click(two.root, 'Continuar');
  assert.equal(two.app.screen, 'explore');
  assert.equal(two.app.game.player.name, 'Aldara');
  storage.setItem('brumaceda:save:1', '{no es json');
  two.app.go('title');
  assert.ok(two.app.saves.listSlots()[1].empty);
});

test('subida de nivel: pantalla de mejora de característica', () => {
  const ctx = makeApp();
  const { app, root } = ctx;
  const base = makeState('fighter');
  const res = applyEffects(base, [{ type: 'giveXp', amount: 2700 }]);
  app.game = base;
  app.go('explore');
  app.commit(res);
  assert.match(textOf(root), /mejora de característica pendiente/i);
  click(root, /mejora de característica pendiente/i);
  assert.equal(app.screen, 'levelup');
  click(root, /^Fuerza/);
  click(root, /\+2 a Fuerza/);
  assert.ok(!app.game.player.pendingChoices.some((p) => p.type === 'asi'));
  assert.equal(app.screen, 'sheet');
});

test('formatRoll muestra el cálculo completo de una tirada', () => {
  setTable(data.i18n);
  const attack = { type: 'attack', expr: '1d20', rolls: [14], natural: 14, modifier: 5, total: 19, ac: 13, hit: true, crit: false, damage: 7 };
  assert.match(formatRoll(attack), /^d20 \(14\) \+ 5 = 19 vs CA 13: Impacto/);
  assert.match(formatRoll({ ...attack, hit: false }), /Fallo/);
  assert.match(formatRoll({ type: 'check', expr: '1d20', rolls: [3], natural: 3, modifier: -1, total: 2, dc: 12, success: false }), /d20 \(3\) - 1 = 2 vs CD 12: Fallo/);
  const rolled = rollAbilityScores(createRng(1));
  assert.equal(rolled.length, 6);
});

test('arranque como en el navegador: loadData y loadI18n con fetchJson', async () => {
  const fetchJson = async (path) => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'));
  const bundle = await loadData(fetchJson);
  await loadI18n(fetchJson);
  assert.equal(Object.keys(bundle.classes).length, 12);
  const doc = new FakeDocument();
  setDocument(doc);
  const root = doc.createElement('div');
  const app = createApp({ root, storage: new MemoryStorage(), seedFn: () => 1 });
  app.go('title');
  assert.match(textOf(root), /Brumaceda/);
  click(root, 'Créditos');
  assert.match(textOf(root), /System Reference Document/);
  click(root, 'Volver');
  assert.equal(app.screen, 'title');
});

test('la animación del dado termina en el resultado y se omite con movimiento reducido', () => {
  setDocument(new FakeDocument());
  setTable(data.i18n);
  const entry = { type: 'check', label: 'Atletismo', expr: '1d20', rolls: [17], natural: 17, modifier: 3, total: 20, dc: 15, success: true };
  const queue = [];
  const node = renderRoll(entry, { animate: true, schedule: (fn) => queue.push(fn), reduced: false });
  assert.match(node.className, /rolling/);
  while (queue.length) queue.shift()();
  assert.doesNotMatch(node.className, /rolling/);
  assert.equal(findAll(node, (n) => /\bdie\b/.test(n.className))[0].textContent, '17');
  assert.match(node.textContent, /Atletismo: d20 \(17\) \+ 3 = 20 vs CD 15: Éxito/);
  const still = [];
  const calm = renderRoll(entry, { animate: true, schedule: (fn) => still.push(fn), reduced: true });
  assert.equal(still.length, 0);
  assert.doesNotMatch(calm.className, /rolling/);
});

test('un guardado con datos inexistentes no sustituye la partida ni deja la pantalla en blanco', () => {
  const ctx = makeApp();
  const { app, root } = ctx;
  app.startNew(makeState('fighter').player);
  const good = app.game;
  const bad = JSON.stringify({ version: 1, meta: {}, state: { ...structuredClone(good), location: 'atlantida' } });
  assert.throws(() => app.importText(bad), /atlantida/);
  assert.equal(app.game, good);
  assert.equal(app.screen, 'explore');
  assert.ok(textOf(root).length > 0);
  // Un estado que falla al dibujarse se revierte y deja un aviso.
  const realRender = app.render;
  let calls = 0;
  app.render = function render() {
    if (calls++ === 0) throw new Error('fallo de dibujo');
    return realRender.call(app);
  };
  assert.throws(() => app.loadState(structuredClone(good)), /fallo de dibujo/);
  assert.equal(app.game, good);
  assert.match(app.notice, /No se pudo cargar/);
  assert.ok(textOf(root).length > 0);
});

test('no se autoguarda durante un combate', () => {
  const { app } = makeApp();
  app.startNew(makeState('fighter').player);
  const before = app.saves.listSlots()[0].summary.location;
  const s = applyEffects(app.game, [{ type: 'startCombat', enemies: ['trasgo'] }]).state;
  app.game = s;
  app.saves.autosave = () => { throw new Error('no debería guardar'); };
  assert.doesNotThrow(() => app.autosave());
  assert.ok(before);
});
