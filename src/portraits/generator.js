// Generador procedural de retratos en SVG (arte original, formas planas).
// Función pura: el mismo `appearance` y las mismas opciones devuelven siempre el mismo SVG.
// No usa números aleatorios del sistema ni el DOM.

import { APPEARANCE_SCHEMA, randomAppearance as engineRandomAppearance } from '../engine/character.js';

export const SPECIES_IDS = ['dragonborn', 'dwarf', 'elf', 'gnome', 'goliath', 'halfling', 'human', 'orc', 'tiefling'];
export const CLASS_IDS = ['barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk', 'paladin', 'ranger', 'rogue', 'sorcerer', 'warlock', 'wizard'];
export const ANIMAL_IDS = ['wolf', 'hawk', 'mastiff', 'cat'];

/** Listas para la pantalla de creación: {campo: [{id, label}]} con `label` = clave de i18n. */
export const APPEARANCE_OPTIONS = Object.fromEntries(
  Object.entries(APPEARANCE_SCHEMA).map(([field, list]) => [field, list.map((id) => ({ id, label: `apariencia.${field}.${id}` }))]),
);

const SKIN = { pale: '#f3d9c4', fair: '#e8c3a0', tan: '#d2a06f', brown: '#a9754c', dark: '#7b5236', deep: '#53362a' };
const HAIR = { black: '#1d1a1a', brown: '#5a3a22', blonde: '#d8b25a', red: '#a8432a', white: '#eeeeee', gray: '#9a9a9a', blue: '#3a5fb0' };
const EYES = { brown: '#4a2c17', blue: '#2f6fb5', green: '#3f8a4a', gray: '#7d8794', amber: '#d38a1c', violet: '#7d4fb5' };
const CLASS_COLOR = {
  barbarian: '#8b3a2b', bard: '#7b3fa0', cleric: '#d8d2c0', druid: '#4f7a3a', fighter: '#6b7280', monk: '#c9822b',
  paladin: '#c9b037', ranger: '#3f6b4f', rogue: '#2f3340', sorcerer: '#b8324f', warlock: '#4b2a6b', wizard: '#2f4fa0',
};
const ANIMAL_COAT = {
  wolf: { coat: '#8d949c', dark: '#4e545c', light: '#d5d9dd', bg: '#2d3a2f' },
  hawk: { coat: '#8a5a2b', dark: '#4b2f16', light: '#eadcc0', bg: '#3b5f7a' },
  mastiff: { coat: '#c49a5c', dark: '#5b3b1c', light: '#ead3a8', bg: '#4a3a2a' },
  cat: { coat: '#d9822b', dark: '#7a3f10', light: '#f7e0bd', bg: '#3a3550' },
};

/** Escapa texto para atributos y contenido XML. */
export function escapeXml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function hex(n) {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

/** Mezcla un color con negro (f<1) o blanco (f>1). */
function shade(color, f) {
  const n = parseInt(color.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (f <= 1 ? v * f : v + (255 - v) * (f - 1)));
  return `#${ch.map(hex).join('')}`;
}

function pick(map, key, fallbackKey) {
  return map[key] ?? map[fallbackKey];
}

/** Normaliza: cualquier valor no válido se sustituye por el primero permitido. */
function normalize(appearance) {
  const out = {};
  for (const [k, list] of Object.entries(APPEARANCE_SCHEMA)) out[k] = list.includes(appearance?.[k]) ? appearance[k] : list[0];
  return out;
}

function attrs(obj) {
  return Object.entries(obj).map(([k, v]) => ` ${k}="${escapeXml(v)}"`).join('');
}
const tag = (name, a, inner) => (inner === undefined ? `<${name}${attrs(a)}/>` : `<${name}${attrs(a)}>${inner}</${name}>`);
const path = (d, fill, extra = {}) => tag('path', { d, fill, ...extra });
const ellipse = (cx, cy, rx, ry, fill, extra = {}) => tag('ellipse', { cx, cy, rx, ry, fill, ...extra });
const circle = (cx, cy, r, fill, extra = {}) => tag('circle', { cx, cy, r, fill, ...extra });
const rect = (x, y, width, height, fill, extra = {}) => tag('rect', { x, y, width, height, fill, ...extra });
const poly = (points, fill, extra = {}) => tag('polygon', { points, fill, ...extra });
const line = (d, stroke, w, extra = {}) => tag('path', { d, fill: 'none', stroke, 'stroke-width': w, 'stroke-linecap': 'round', ...extra });

// --- Humanoides ---

function hairBack(style, color) {
  switch (style) {
    case 'long':
      return path('M38,52 Q34,26 64,22 Q94,26 90,52 L94,104 L34,104 Z', color);
    case 'braid':
      return path('M40,50 Q38,28 64,24 Q90,28 88,50 L86,72 L42,72 Z', color);
    case 'ponytail':
      return path('M84,40 Q104,44 100,74 Q96,92 88,96 Q94,74 84,58 Z', color);
    default:
      return '';
  }
}

function hairFront(style, color) {
  switch (style) {
    case 'short':
    case 'long':
    case 'braid':
    case 'ponytail':
      return path('M40,54 Q38,24 64,24 Q90,24 88,54 Q82,40 64,40 Q46,40 40,54 Z', color)
        + (style === 'braid' ? path('M84,50 Q96,62 92,76 Q90,88 94,98 Q86,100 84,92 Q82,76 88,66 Z', color) + circle(92, 100, 4, color) : '');
    case 'curly':
      return [[46, 38, 9], [56, 30, 10], [68, 29, 10], [80, 34, 10], [86, 46, 8], [42, 48, 8], [64, 36, 9]]
        .map(([x, y, r]) => circle(x, y, r, color)).join('');
    case 'mohawk':
      return path('M58,40 Q60,14 64,10 Q68,14 70,40 Z', color);
    default:
      return '';
  }
}

function eyesAndFace(skin, iris, hairColor) {
  const lid = shade(skin, 0.8);
  return [
    ellipse(54, 54, 5, 3.6, '#ffffff'), ellipse(74, 54, 5, 3.6, '#ffffff'),
    circle(54, 54, 2.4, iris), circle(74, 54, 2.4, iris),
    circle(54, 54, 1, '#111111'), circle(74, 54, 1, '#111111'),
    line('M48,54 Q54,50 60,54', lid, 1), line('M68,54 Q74,50 80,54', lid, 1),
    line('M48,46 L60,47', hairColor, 2.2), line('M68,47 L80,46', hairColor, 2.2),
    line('M64,56 L62,64 L66,64', shade(skin, 0.82), 1.4),
  ].join('');
}

function mouth(skin, species) {
  if (species === 'dragonborn') return line('M56,76 Q64,80 72,76', shade(skin, 0.6), 1.6);
  return line('M57,70 Q64,74 71,70', shade(skin, 0.55), 1.8);
}

function beardShape(kind, color) {
  switch (kind) {
    case 'stubble':
      return path('M42,62 Q44,84 64,86 Q84,84 86,62 Q80,74 64,74 Q48,74 42,62 Z', color, { opacity: 0.35 });
    case 'short':
      return path('M42,60 Q42,88 64,90 Q86,88 86,60 Q80,72 72,71 Q64,68 56,71 Q48,72 42,60 Z', color);
    case 'long':
      return path('M42,60 Q40,92 58,110 Q64,114 70,110 Q88,92 86,60 Q80,72 72,71 Q64,68 56,71 Q48,72 42,60 Z', color);
    default:
      return '';
  }
}

function speciesBack(species) {
  if (species === 'tiefling') {
    const horn = '#3b2a2a';
    return path('M44,34 Q34,18 40,6 Q46,20 54,30 Z', horn) + path('M84,34 Q94,18 88,6 Q82,20 74,30 Z', horn);
  }
  return '';
}

function ears(species, skin) {
  const dark = shade(skin, 0.85);
  switch (species) {
    case 'elf':
      return path('M42,50 L22,38 L41,62 Z', skin) + path('M86,50 L106,38 L87,62 Z', skin)
        + path('M40,52 L28,42 L40,60 Z', dark) + path('M88,52 L100,42 L88,60 Z', dark);
    case 'tiefling':
    case 'orc':
      return path('M42,52 L31,44 L41,63 Z', skin) + path('M86,52 L97,44 L87,63 Z', skin);
    case 'dragonborn':
      return '';
    default:
      return ellipse(41, 58, 4, 6, skin) + ellipse(87, 58, 4, 6, skin);
  }
}

function headShape(species, skin) {
  const dark = shade(skin, 0.85);
  switch (species) {
    case 'goliath':
      return ellipse(64, 54, 24, 27, skin) + poly('40,58 88,58 84,88 70,94 58,94 44,88', skin)
        + [[48, 40], [78, 36], [70, 46], [52, 70], [80, 72]].map(([x, y]) => circle(x, y, 1.6, dark)).join('')
        + line('M50,44 L60,47', dark, 1.5);
    case 'dragonborn': {
      const scale = shade(skin, 0.9);
      return ellipse(64, 54, 23, 26, skin)
        + path('M46,68 Q64,60 82,68 L80,84 Q64,92 48,84 Z', shade(skin, 1.08))
        + [[50, 38], [58, 34], [66, 34], [74, 37], [46, 50], [82, 50]].map(([x, y]) => circle(x, y, 2.2, scale)).join('')
        + circle(60, 70, 1.2, dark) + circle(68, 70, 1.2, dark)
        + path('M50,30 L46,16 L56,28 Z', shade(skin, 0.7)) + path('M78,30 L82,16 L72,28 Z', shade(skin, 0.7));
    }
    default:
      return ellipse(64, 56, 23, 27, skin);
  }
}

function speciesFront(species) {
  switch (species) {
    case 'orc':
      return poly('52,74 55,66 58,74', '#f7f3e3') + poly('70,74 73,66 76,74', '#f7f3e3');
    case 'dwarf':
      return line('M46,47 L61,46', '#3b2a1a', 3.6) + line('M67,46 L82,47', '#3b2a1a', 3.6);
    case 'gnome':
      return circle(64, 64, 4.4, '#d9776a');
    case 'halfling':
      return circle(47, 64, 4, '#e59a8f', { opacity: 0.6 }) + circle(81, 64, 4, '#e59a8f', { opacity: 0.6 });
    default:
      return '';
  }
}

function headgear(kind, cls) {
  const c = CLASS_COLOR[cls] ?? '#6b7280';
  switch (kind) {
    case 'hood':
      return path('M34,66 Q30,16 64,14 Q98,16 94,66 Q90,44 64,42 Q38,44 34,66 Z', shade(c, 0.85))
        + path('M34,66 L28,104 L46,100 Z', shade(c, 0.75)) + path('M94,66 L100,104 L82,100 Z', shade(c, 0.75));
    case 'helmet':
      return path('M38,52 Q36,14 64,14 Q92,14 90,52 L84,46 Q64,38 44,46 Z', '#9ca3af')
        + rect(61, 20, 6, 28, '#6b7280') + path('M38,52 L44,46 L44,60 L38,60 Z', '#6b7280') + path('M90,52 L84,46 L84,60 L90,60 Z', '#6b7280');
    case 'circlet':
      return line('M40,40 Q64,30 88,40', '#e2b93b', 3.2) + circle(64, 34, 3.4, '#4fc3f7') + circle(64, 34, 1.3, '#ffffff');
    case 'hat':
      return path('M24,40 Q64,30 104,40 Q100,46 64,44 Q28,46 24,40 Z', shade(c, 0.7))
        + path('M44,40 Q60,30 70,-6 Q80,26 84,40 Z', c) + rect(46, 34, 38, 4, '#e2b93b');
    case 'earring':
      return circle(41, 66, 2.6, '#e2b93b') + circle(87, 66, 2.6, '#e2b93b');
    case 'scarf':
      return path('M42,94 Q64,104 86,94 L88,104 Q64,114 40,104 Z', '#c0392b') + path('M78,100 L86,122 L76,120 Z', '#c0392b');
    default:
      return '';
  }
}

function classDecor(cls, color) {
  const dark = shade(color, 0.7);
  const light = shade(color, 1.3);
  switch (cls) {
    case 'barbarian':
      return path('M28,112 Q46,96 64,104 Q82,96 100,112 L100,128 L28,128 Z', '#d9cfb8') + line('M40,108 L44,118 M56,108 L60,118 M72,108 L76,118 M88,108 L92,118', '#b5a98e', 2);
    case 'bard':
      return path('M52,100 L64,118 L76,100 Z', '#e9c46a') + circle(64,118,3,'#e9c46a');
    case 'cleric':
      return rect(62, 104, 4, 16, '#e2b93b') + rect(57, 109, 14, 4, '#e2b93b');
    case 'druid':
      return path('M64,102 Q52,106 54,118 Q66,116 64,102 Z', '#7fb069') + path('M64,102 Q76,106 74,118 Q62,116 64,102 Z', '#a7c957');
    case 'fighter':
      return ellipse(30, 108, 12, 6, '#9ca3af') + ellipse(98, 108, 12, 6, '#9ca3af') + line('M50,104 L64,124 L78,104', light, 2);
    case 'monk':
      return line('M44,102 L84,124', dark, 3) + line('M84,102 L44,124', dark, 3);
    case 'paladin':
      return path('M56,102 L72,102 L72,116 L64,122 L56,116 Z', '#f1ead0') + rect(62, 105, 4, 13, '#e2b93b') + rect(58, 109, 12, 3, '#e2b93b');
    case 'ranger':
      return path('M34,112 Q64,96 94,112 L94,128 L34,128 Z', dark, { opacity: 0.6 }) + circle(64, 108, 3, '#c9b037');
    case 'rogue':
      return line('M40,104 L88,126', '#8d6e4a', 4) + rect(60, 110, 8, 6, '#c9b037');
    case 'sorcerer':
      return path('M64,102 L68,112 L78,114 L70,120 L72,128 L64,122 L56,128 L58,120 L50,114 L60,112 Z', '#ffd166');
    case 'warlock':
      return circle(64, 114, 7, 'none', { stroke: '#b388ff', 'stroke-width': 2 }) + circle(64, 114, 2.4, '#b388ff');
    case 'wizard':
      return path('M64,102 L67,110 L76,111 L69,117 L71,126 L64,121 L57,126 L59,117 L52,111 L61,110 Z', '#f4d35e')
        + circle(44, 112, 2, '#f4d35e') + circle(84, 116, 1.6, '#f4d35e');
    default:
      return '';
  }
}

function humanoid(a, { speciesId, classId }) {
  const species = SPECIES_IDS.includes(speciesId) ? speciesId : 'human';
  const cls = CLASS_IDS.includes(classId) ? classId : 'fighter';
  const skin = SKIN[a.skin];
  const hairColor = pick(HAIR, a.hairColor, 'black');
  const clothes = CLASS_COLOR[cls];
  const bg = shade(clothes, 0.45);
  const bw = { slim: 34, average: 40, stocky: 48 }[a.build] + (species === 'goliath' ? 6 : 0);
  // Los enanos siempre llevan barba; el resto, la que indica la apariencia.
  const beard = species === 'dwarf' && a.beard === 'none' ? 'short' : a.beard;
  const small = species === 'gnome' || species === 'halfling';
  const parts = [];
  parts.push(rect(0, 0, 128, 128, bg));
  parts.push(circle(64, 60, 52, shade(bg, 1.25), { opacity: 0.5 }));
  const fig = [];
  fig.push(speciesBack(species));
  fig.push(hairBack(species === 'dragonborn' ? 'bald' : a.hair, hairColor));
  fig.push(path(`M${64 - bw},128 Q${64 - bw},98 64,96 Q${64 + bw},98 ${64 + bw},128 Z`, clothes));
  fig.push(path(`M${64 - bw + 6},128 Q${64 - bw + 6},104 64,102 Q${64 + bw - 6},104 ${64 + bw - 6},128 Z`, shade(clothes, 1.12), { opacity: 0.45 }));
  fig.push(rect(55, 80, 18, 22, shade(skin, 0.85)));
  fig.push(path('M52,96 L64,112 L76,96 L64,100 Z', shade(clothes, 0.6)));
  fig.push(classDecor(cls, clothes));
  fig.push(ears(species, skin));
  fig.push(headShape(species, skin));
  fig.push(a.scar === 'cheek' ? line('M78,58 L72,72', '#b5505a', 1.6) : a.scar === 'eye' ? line('M50,44 L58,60', '#b5505a', 1.6) : '');
  fig.push(eyesAndFace(skin, pick(EYES, a.eyes, 'brown'), hairColor));
  fig.push(mouth(skin, species));
  fig.push(speciesFront(species));
  if (species !== 'dragonborn') fig.push(beardShape(beard, hairColor));
  if (species !== 'dragonborn') fig.push(hairFront(a.hair, hairColor));
  fig.push(headgear(a.accessory, cls));
  const body = fig.join('');
  parts.push(small ? tag('g', { transform: 'translate(64 128) scale(0.82) translate(-64 -128)' }, body) : body);
  return parts.join('');
}

// --- Animales ---

function animal(id, a) {
  const p = ANIMAL_COAT[id] ?? ANIMAL_COAT.wolf;
  const eye = (x, y, color = '#f2c230') => ellipse(x, y, 4, 3.2, color) + ellipse(x, y, 1.4, 3, '#111111');
  const parts = [rect(0, 0, 128, 128, p.bg), circle(64, 64, 50, shade(p.bg, 1.3), { opacity: 0.5 })];
  const fur = a?.hairColor ? pick(HAIR, a.hairColor, 'black') : null;
  const coat = fur && id !== 'hawk' ? fur : p.coat;
  switch (id) {
    case 'hawk':
      parts.push(path('M64,30 Q96,36 100,80 Q96,112 64,124 Q32,112 28,80 Q32,36 64,30 Z', coat));
      parts.push(path('M64,60 Q84,64 88,92 Q76,110 64,112 Q52,110 40,92 Q44,64 64,60 Z', p.light));
      parts.push([[56, 80], [72, 80], [64, 92], [50, 94], [78, 94]].map(([x, y]) => path(`M${x - 4},${y} Q${x},${y + 6} ${x + 4},${y}`, 'none', { stroke: p.dark, 'stroke-width': 1.6 })).join(''));
      parts.push(path('M50,40 Q64,30 78,40 L74,52 Q64,46 54,52 Z', p.dark));
      parts.push(eye(52, 52) + eye(76, 52));
      parts.push(path('M56,56 Q64,50 72,56 L66,86 Q64,92 62,86 Z', '#e9a820') + path('M64,80 L64,92', 'none', { stroke: '#8a5a10', 'stroke-width': 1.2 }));
      break;
    case 'mastiff':
      parts.push(path('M34,40 Q14,44 18,84 Q28,80 36,64 Z', p.dark) + path('M94,40 Q114,44 110,84 Q100,80 92,64 Z', p.dark));
      parts.push(path('M64,22 Q96,24 98,64 Q98,110 64,120 Q30,110 30,64 Q32,24 64,22 Z', coat));
      parts.push(path('M44,58 Q64,48 84,58 Q90,92 64,104 Q38,92 44,58 Z', p.dark));
      parts.push(path('M48,72 Q64,64 80,72 Q84,96 64,104 Q44,96 48,72 Z', p.light));
      parts.push(eye(50, 50, '#3b2a1a') + eye(78, 50, '#3b2a1a'));
      parts.push(ellipse(64, 78, 9, 6, '#1b1b1b') + line('M64,84 L64,94 M52,94 Q64,102 76,94', '#1b1b1b', 1.8));
      parts.push(path('M40,40 L56,44', 'none', { stroke: p.dark, 'stroke-width': 3 }) + path('M88,40 L72,44', 'none', { stroke: p.dark, 'stroke-width': 3 }));
      break;
    case 'cat':
      parts.push(poly('34,50 30,14 58,34', coat) + poly('94,50 98,14 70,34', coat) + poly('37,42 35,23 50,34', '#e8a0a0') + poly('91,42 93,23 78,34', '#e8a0a0'));
      parts.push(ellipse(64, 70, 36, 34, coat));
      parts.push(line('M56,40 L58,50 M64,38 L64,50 M72,40 L70,50', p.dark, 2.4));
      parts.push(ellipse(64, 84, 16, 12, p.light));
      parts.push(path('M44,58 Q50,52 56,58 Q50,64 44,58 Z', '#7fd06a') + path('M72,58 Q78,52 84,58 Q78,64 72,58 Z', '#7fd06a'));
      parts.push(ellipse(50, 58, 1.4, 4, '#111111') + ellipse(78, 58, 1.4, 4, '#111111'));
      parts.push(poly('60,74 68,74 64,79', '#e8a0a0') + line('M64,79 L64,84 M58,86 Q64,90 64,84 Q64,90 70,86', '#3b2a1a', 1.4));
      parts.push(line('M40,78 L16,72 M40,84 L16,86 M88,78 L112,72 M88,84 L112,86', '#f5f5f5', 1.2));
      break;
    default:
      parts.push(poly('34,56 28,10 58,34', coat) + poly('94,56 100,10 70,34', coat) + poly('37,46 33,22 50,36', p.dark) + poly('91,46 95,22 78,36', p.dark));
      parts.push(path('M64,26 Q98,30 98,66 Q98,96 72,116 L56,116 Q30,96 30,66 Q30,30 64,26 Z', coat));
      parts.push(path('M44,70 Q64,60 84,70 Q80,106 64,116 Q48,106 44,70 Z', p.light));
      parts.push(path('M50,40 Q64,34 78,40 L64,56 Z', p.dark, { opacity: 0.7 }));
      parts.push(eye(48, 56) + eye(80, 56));
      parts.push(ellipse(64, 92, 8, 5.5, '#1b1b1b') + line('M64,97 L64,104 M56,104 Q64,108 72,104', '#1b1b1b', 1.8));
      parts.push(poly('58,106 61,106 59.5,112', '#ffffff') + poly('67,106 70,106 68.5,112', '#ffffff'));
  }
  return parts.join('');
}

/**
 * Devuelve el SVG (cadena) de un retrato.
 * opciones: {kind: 'humanoid'|'animal', speciesId, classId, animal, size, label}.
 * `size` (píxeles, por defecto 128) fija width/height; el viewBox es siempre 0 0 128 128.
 */
export function generatePortraitSvg(appearance, opts = {}) {
  const kind = opts.kind === 'animal' ? 'animal' : 'humanoid';
  const a = normalize(appearance);
  const size = Number.isFinite(opts.size) && opts.size > 0 ? Math.round(opts.size) : 128;
  const animalId = ANIMAL_IDS.includes(opts.animal) ? opts.animal : ANIMAL_IDS.includes(opts.speciesId) ? opts.speciesId : 'wolf';
  const inner = kind === 'animal' ? animal(animalId, appearance ? a : null) : humanoid(a, opts);
  const label = opts.label ? ` role="img" aria-label="${escapeXml(opts.label)}"` : ' aria-hidden="true"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="${size}" height="${size}"${label}>${inner}</svg>`;
}

/**
 * Apariencia aleatoria y determinista a partir de una semilla (número o texto).
 * Ajusta rasgos típicos de la especie (los enanos llevan barba, etc.).
 */
export function randomAppearance(seed, speciesId) {
  const a = engineRandomAppearance(seed);
  if (speciesId === 'dwarf' && a.beard === 'none') a.beard = 'short';
  if (speciesId === 'dragonborn') { a.hair = 'bald'; a.beard = 'none'; }
  if (speciesId === 'orc' && a.skin === 'pale') a.skin = 'tan';
  return a;
}
