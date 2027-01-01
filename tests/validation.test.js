import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadRaw, ROOT } from '../scripts/lib/node-data.mjs';
import { validateData } from '../scripts/lib/validate.mjs';

const run = (script, args = []) => spawnSync(process.execPath, [join(ROOT, script), ...args], { cwd: ROOT, encoding: 'utf8' });
const freshRaw = () => structuredClone(loadRaw().raw);
const errorsOf = (mutate) => {
  const raw = freshRaw();
  mutate(raw);
  return validateData(raw).join('\n');
};

test('los datos reales superan la validación', () => {
  const { raw, errors } = loadRaw();
  assert.deepEqual(errors, []);
  assert.deepEqual(validateData(raw), []);
});

test('validate-data.mjs sale con 0 con los datos reales', () => {
  const r = run('scripts/validate-data.mjs');
  assert.equal(r.status, 0, r.stderr);
});

test('validate-data.mjs falla (código 1) con el fixture roto y lista los errores', () => {
  const r = run('scripts/validate-data.mjs', ['--override', join(ROOT, 'tests/fixtures/broken')]);
  assert.equal(r.status, 1);
  for (const needle of ['ciudad_fantasma', 'pnj_inexistente', 'objeto_inexistente', 'bandera_fantasma', 'no-existe.png', 'dialogo_inexistente']) {
    assert.ok(r.stderr.includes(needle), `falta "${needle}" en:\n${r.stderr}`);
  }
});

test('detecta referencias rotas en cada tipo de dato', () => {
  assert.match(errorsOf((d) => { d.dialogues[0].choices[0].next = 'nodo_fantasma'; }), /nodo_fantasma/);
  assert.match(errorsOf((d) => { d.dialogues[0].branches[0].next = 'rama_fantasma'; }), /rama_fantasma/);
  assert.match(errorsOf((d) => { d.quests[0].stages[0].complete = [{ type: 'hasFlag', flag: 'nunca_se_asigna' }]; }), /nunca_se_asigna/);
  assert.match(errorsOf((d) => { d.quests[0].rewards.items = [{ id: 'tesoro_falso' }]; }), /tesoro_falso/);
  assert.match(errorsOf((d) => { d.locations.find((l) => l.id === 'camino_bosque').encounter.table[0].enemies = ['dragon']; }), /dragon/);
  assert.match(errorsOf((d) => { d.locations[0].points[0].effects = [{ type: 'teletransportar' }]; }), /teletransportar/);
  assert.match(errorsOf((d) => { d.enemies[0].loot = [{ id: 'botin_falso', chance: 5 }]; }), /botin_falso/);
  assert.match(errorsOf((d) => { d.enemies[0].attack.damage = 'mucho'; }), /dados inválida/);
  assert.match(errorsOf((d) => { d.classes[0].equipmentOptions[0].items.push({ id: 'arma_falsa', qty: 1 }); }), /arma_falsa/);
  assert.match(errorsOf((d) => { d.backgrounds[0].gear.push({ id: 'cosa_falsa', qty: 1 }); }), /cosa_falsa/);
  assert.match(errorsOf((d) => { d.items[1].base = 'espada_falsa'; }), /espada_falsa/);
  assert.match(errorsOf((d) => { d.npcs[0].appearance.skin = 'verde'; }), /apariencia/);
  assert.match(errorsOf((d) => { d.quests[0].stages[0].complete = [{ type: 'questStage', quest: 'la_luz_apagada', stage: 42 }]; }), /fuera de rango/);
});

test('detecta ids duplicados, falta de ubicación inicial y claves i18n ausentes', () => {
  assert.match(errorsOf((d) => { d.npcs.push({ ...d.npcs[0] }); }), /duplicado/);
  assert.match(errorsOf((d) => { for (const l of d.locations) delete l.start; }), /ubicación inicial/);
  assert.match(errorsOf((d) => { delete d.i18n['evento.xp_ganado']; }), /evento\.xp_ganado/);
  assert.match(errorsOf((d) => { delete d.i18n['error.nombre_requerido']; }), /error\.nombre_requerido/);
  assert.match(errorsOf((d) => { delete d.i18n['damage.fire']; }), /damage\.fire/);
});

test('detecta retratos inexistentes y NPC huérfanos', () => {
  assert.match(errorsOf((d) => { d.npcs[0].portrait = 'retrato_que_no_existe.png'; }), /retrato_que_no_existe/);
  assert.match(errorsOf((d) => { for (const l of d.locations) l.npcs = l.npcs.filter((n) => n !== 'lira'); }), /no aparece en ninguna ubicación/);
});

test('build-check.mjs sale con 0', () => {
  const r = run('scripts/build-check.mjs');
  assert.equal(r.status, 0, r.stderr);
});

test('simulate-playthrough.mjs sale con 0 e imprime la transcripción esperada', () => {
  const r = run('scripts/simulate-playthrough.mjs');
  assert.equal(r.status, 0, r.stderr);
  for (const needle of ['Creación de personaje', 'Misión iniciada', 'attack:', 'contra CA', 'Subes a nivel', 'Guardado', 'ranura 1']) {
    assert.ok(r.stdout.includes(needle), `falta "${needle}"`);
  }
  // Determinista: dos ejecuciones dan la misma transcripción.
  assert.equal(run('scripts/simulate-playthrough.mjs').stdout, r.stdout);
});

test('el motor no toca el DOM ni usa almacenamiento global', () => {
  const dir = join(ROOT, 'src/engine');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const code = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\b(document|window|localStorage|sessionStorage|navigator)\b/, f);
    assert.doesNotMatch(code, /Math\.random|Date\.now|new Date/, `${f} debe ser determinista`);
  }
});

test('package.json: módulos ES, scripts del proyecto y cero dependencias', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.deepEqual(Object.keys(pkg.scripts).sort(), ['check', 'simulate', 'test', 'validate']);
  assert.equal(pkg.scripts.test, 'node --test tests/');
});

test('docs: atribución SRD con el aviso CC-BY-4.0 y README en español', () => {
  const attribution = readFileSync(join(ROOT, 'docs/ATTRIBUTION.md'), 'utf8');
  const notice = 'This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.';
  assert.ok(attribution.includes(notice));
  const i18n = JSON.parse(readFileSync(join(ROOT, 'data/i18n/es.json'), 'utf8'));
  assert.equal(i18n['ui.atribucion_srd'], notice, 'la pantalla de créditos usa el mismo aviso');
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  for (const word of ['Requisitos', 'Comandos', 'Alcance del prototipo', 'Hoja de ruta', 'Por qué JavaScript']) assert.ok(readme.includes(word), word);
  for (const f of ['ARCHITECTURE.md', 'CONTENT-GUIDE.md']) assert.ok(readFileSync(join(ROOT, 'docs', f), 'utf8').length > 1000);
});
