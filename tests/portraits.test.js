import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useData } from './helpers/data.js';
import {
  generatePortraitSvg, randomAppearance, APPEARANCE_OPTIONS, SPECIES_IDS, CLASS_IDS, ANIMAL_IDS, escapeXml,
} from '../src/portraits/generator.js';
import { APPEARANCE_SCHEMA } from '../src/engine/character.js';
import {
  resolvePortrait, resolvePortraitAsync, registerProvider, unregisterProvider, clearPortraitCache, getCachedPortrait,
} from '../src/portraits/provider.js';

const data = useData();

/** Comprobación simple de etiquetas equilibradas (el SVG generado solo usa etiquetas propias). */
function assertWellFormed(svg) {
  assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'));
  const stack = [];
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g)) {
    const [, closing, name, , selfClosing] = m;
    if (selfClosing) continue;
    if (closing) assert.equal(stack.pop(), name, `etiqueta de cierre inesperada </${name}>`);
    else stack.push(name);
  }
  assert.deepEqual(stack, [], 'etiquetas sin cerrar');
  assert.ok(!svg.includes('NaN') && !svg.includes('undefined'));
  assert.match(svg, /viewBox="0 0 128 128"/);
}

test('el mismo aspecto produce exactamente el mismo SVG', () => {
  const a = randomAppearance('Aldara', 'elf');
  const one = generatePortraitSvg(a, { speciesId: 'elf', classId: 'wizard' });
  const two = generatePortraitSvg({ ...a }, { speciesId: 'elf', classId: 'wizard' });
  assert.equal(one, two);
  assert.deepEqual(randomAppearance('Aldara', 'elf'), a);
});

test('semillas distintas dan retratos distintos', () => {
  const svgs = new Set();
  for (let i = 0; i < 12; i++) svgs.add(generatePortraitSvg(randomAppearance(`semilla-${i}`, 'human'), { speciesId: 'human', classId: 'fighter' }));
  assert.ok(svgs.size >= 10, `solo ${svgs.size} retratos distintos`);
});

test('12 clases x 9 especies generan SVG bien formado', () => {
  assert.equal(CLASS_IDS.length, 12);
  assert.equal(SPECIES_IDS.length, 9);
  assert.deepEqual([...CLASS_IDS].sort(), data.lists.classes.map((c) => c.id).sort());
  assert.deepEqual([...SPECIES_IDS].sort(), data.lists.species.map((c) => c.id).sort());
  for (const speciesId of SPECIES_IDS) {
    for (const classId of CLASS_IDS) {
      assertWellFormed(generatePortraitSvg(randomAppearance(`${speciesId}-${classId}`, speciesId), { speciesId, classId }));
    }
  }
});

test('cada valor de cada campo de apariencia produce SVG bien formado y distinto', () => {
  const base = randomAppearance('base', 'human');
  for (const [field, list] of Object.entries(APPEARANCE_SCHEMA)) {
    const outputs = new Set();
    for (const value of list) {
      const svg = generatePortraitSvg({ ...base, [field]: value }, { speciesId: 'human', classId: 'rogue' });
      assertWellFormed(svg);
      outputs.add(svg);
    }
    assert.equal(outputs.size, list.length, `el campo ${field} debe cambiar el dibujo`);
  }
  for (const field of Object.keys(APPEARANCE_SCHEMA)) assert.equal(APPEARANCE_OPTIONS[field].length, APPEARANCE_SCHEMA[field].length);
  assert.ok(APPEARANCE_SCHEMA.hair.length >= 6);
});

test('los rasgos de especie cambian el dibujo', () => {
  const a = randomAppearance('rasgos', 'human');
  const svgs = SPECIES_IDS.map((s) => generatePortraitSvg(a, { speciesId: s, classId: 'fighter' }));
  assert.equal(new Set(svgs).size, SPECIES_IDS.length);
  const orc = generatePortraitSvg(a, { speciesId: 'orc', classId: 'fighter' });
  assert.match(orc, /#f7f3e3/, 'colmillos');
  assert.match(generatePortraitSvg(a, { speciesId: 'gnome', classId: 'fighter' }), /scale\(0\.82\)/, 'los gnomos son pequeños');
});

test('hay plantillas de animal para todos los compañeros animales', () => {
  const animals = data.lists.companions.filter((c) => c.kind === 'animal').map((c) => c.animal);
  assert.deepEqual([...animals].sort(), [...ANIMAL_IDS].sort());
  const seen = new Set();
  for (const id of ANIMAL_IDS) {
    const svg = generatePortraitSvg(null, { kind: 'animal', animal: id });
    assertWellFormed(svg);
    seen.add(svg);
  }
  assert.equal(seen.size, ANIMAL_IDS.length);
  for (const e of data.lists.enemies.filter((x) => x.portraitKind === 'animal')) assert.ok(ANIMAL_IDS.includes(e.animal));
});

test('el texto se escapa y los valores desconocidos no lanzan', () => {
  assert.equal(escapeXml('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  const svg = generatePortraitSvg({ skin: 'zzz', hair: '<script>' }, { speciesId: 'nope', classId: 'nope', label: '"><script>alert(1)</script>' });
  assertWellFormed(svg);
  assert.ok(!svg.includes('<script'));
  assert.match(svg, /aria-label="&quot;&gt;&lt;script&gt;/);
  assertWellFormed(generatePortraitSvg(undefined, {}));
});

test('no se usa Math.random en el generador ni en el proveedor', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['generator.js', 'provider.js']) {
    assert.ok(!/Math\.random|Date\.now/.test(readFileSync(new URL(`../src/portraits/${f}`, import.meta.url), 'utf8')), f);
  }
});

const manifest = { images: ['ilda.png', 'sub/otro.webp'] };

test('resolvePortrait usa la imagen listada en el manifiesto', () => {
  assert.deepEqual(resolvePortrait({ id: 'ilda', portrait: 'ilda.png' }, manifest), { type: 'image', src: 'assets/portraits/ilda.png' });
  assert.deepEqual(resolvePortrait({ id: 'ilda', portrait: 'assets/portraits/ilda.png' }, manifest), { type: 'image', src: 'assets/portraits/ilda.png' });
  assert.equal(resolvePortrait({ id: 'x', portrait: 'sub/otro.webp' }, manifest).type, 'image');
});

test('sin imagen, con ruta desconocida o peligrosa se usa el SVG sin error', () => {
  const entity = { id: 'n', name: 'Ada', speciesId: 'elf', appearance: randomAppearance('ada', 'elf') };
  for (const portrait of [null, undefined, '', 'no-existe.png', '../secreto.png', '/etc/passwd', 'http://x.test/a.png', 'ilda.txt', 42, 'a\\b.png']) {
    const r = resolvePortrait({ ...entity, portrait }, manifest);
    assert.equal(r.type, 'svg', String(portrait));
    assertWellFormed(r.markup);
  }
  assert.equal(resolvePortrait(entity, undefined).type, 'svg');
  assert.equal(resolvePortrait(entity, { images: 'mal' }).type, 'svg');
  assert.equal(resolvePortrait(undefined, manifest).type, 'svg');
  assert.equal(resolvePortrait({ id: 'solo-id' }, manifest).type, 'svg');
});

test('los PNJ, enemigos y compañeros del mundo tienen retrato válido', () => {
  const entities = [...data.lists.npcs, ...data.lists.enemies, ...data.lists.companions];
  for (const e of entities) {
    const r = resolvePortrait(e, { images: [] });
    assert.equal(r.type, 'svg', e.id);
    assertWellFormed(r.markup);
  }
});

test('el proveedor asíncrono se consulta, se guarda en caché y falla con elegancia', async () => {
  clearPortraitCache();
  let calls = 0;
  registerProvider('ia', async (entity) => {
    calls += 1;
    return entity.id === 'con-ia' ? { type: 'image', src: 'https://cdn.test/x.png' } : null;
  });
  registerProvider('roto', async () => { throw new Error('sin red'); });
  const a = await resolvePortraitAsync({ id: 'con-ia' }, manifest);
  assert.deepEqual(a, { type: 'image', src: 'https://cdn.test/x.png' });
  await resolvePortraitAsync({ id: 'con-ia' }, manifest);
  assert.equal(calls, 1, 'la segunda vez sale de la caché');
  assert.deepEqual(getCachedPortrait('con-ia'), a);
  const b = await resolvePortraitAsync({ id: 'sin-ia', name: 'Sin IA' }, manifest);
  assert.equal(b.type, 'svg');
  const c = await resolvePortraitAsync({ id: 'ilda', portrait: 'ilda.png' }, manifest);
  assert.equal(c.type, 'image', 'la imagen del usuario tiene prioridad');
  unregisterProvider('ia');
  unregisterProvider('roto');
  clearPortraitCache();
  assert.throws(() => registerProvider('', () => {}));
  assert.throws(() => registerProvider('x', 'no'));
});
