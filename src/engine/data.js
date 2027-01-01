// Registro de datos del juego. El motor no lee archivos: quien lo usa registra
// un paquete de datos con registerData() (en el navegador con loadData(fetchJson),
// en Node con scripts/lib/node-data.mjs).

export const DATA_FILES = {
  progression: 'data/srd/progression.json',
  skills: 'data/srd/skills.json',
  classes: 'data/srd/classes.json',
  species: 'data/srd/species.json',
  backgrounds: 'data/srd/backgrounds.json',
  weapons: 'data/srd/weapons.json',
  armor: 'data/srd/armor.json',
  gear: 'data/srd/gear.json',
  locations: 'data/world/locations.json',
  npcs: 'data/world/npcs.json',
  dialogues: 'data/world/dialogues.json',
  quests: 'data/world/quests.json',
  enemies: 'data/world/enemies.json',
  items: 'data/world/items.json',
  companions: 'data/world/companions.json',
  i18n: 'data/i18n/es.json',
};

const LIST_KEYS = ['skills', 'classes', 'species', 'backgrounds', 'locations', 'npcs', 'dialogues', 'quests', 'enemies', 'companions'];

function byId(list) {
  const map = {};
  for (const item of list) map[item.id] = item;
  return map;
}

/** Convierte los JSON crudos (por clave de DATA_FILES) en el paquete indexado. */
export function buildData(raw) {
  const data = { raw, lists: {} };
  for (const key of LIST_KEYS) {
    data.lists[key] = raw[key] ?? [];
    data[key] = byId(data.lists[key]);
  }
  data.progression = raw.progression;
  data.i18n = raw.i18n ?? {};
  data.weapons = byId(raw.weapons ?? []);
  data.armor = byId(raw.armor ?? []);
  const items = {};
  for (const w of raw.weapons ?? []) items[w.id] = { ...w, kind: 'weapon' };
  for (const a of raw.armor ?? []) items[a.id] = { ...a, kind: a.category === 'shield' ? 'shield' : 'armor' };
  for (const g of raw.gear ?? []) items[g.id] = { ...g, kind: 'gear' };
  for (const it of raw.items ?? []) {
    const base = it.base ? items[it.base] : null;
    items[it.id] = base ? { ...base, ...it, kind: base.kind } : { kind: 'gear', ...it };
  }
  data.items = items;
  data.lists.items = raw.items ?? [];
  return data;
}

let current = null;

export function registerData(bundle) {
  current = bundle;
  return bundle;
}

export function getData() {
  if (!current) throw new Error('Datos no registrados: llama a registerData() antes de usar el motor.');
  return current;
}

export function hasData() {
  return current !== null;
}

/** Carga todos los JSON con una función `fetchJson(ruta) -> Promise<objeto>`. */
export async function loadData(fetchJson) {
  const entries = await Promise.all(Object.entries(DATA_FILES).map(async ([key, path]) => [key, await fetchJson(path)]));
  return registerData(buildData(Object.fromEntries(entries)));
}

/** Texto de i18n con parámetros {nombre}. Si falta la clave devuelve la clave. */
export function translate(key, params = {}) {
  const table = current ? current.i18n : {};
  const text = table[key] ?? key;
  return String(text).replace(/\{(\w+)\}/g, (_, name) => (params[name] !== undefined ? params[name] : `{${name}}`));
}
