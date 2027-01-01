// Guardado y carga. El adaptador de almacenamiento se inyecta (el almacenamiento del navegador en el
// navegador, MemoryStorage en tests); este módulo no usa globales del navegador.

import { getData } from './data.js';

export const SAVE_VERSION = 1;
export const SLOT_IDS = ['auto', '1', '2', '3'];
const KEY_PREFIX = 'brumaceda:save:';

/** Migraciones: MIGRATIONS[n] convierte un guardado de la versión n a n+1. */
export const MIGRATIONS = {};

/** Almacenamiento en memoria con la misma interfaz que el almacenamiento web. */
export class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

export function serialize(state, meta = {}) {
  return JSON.stringify({ version: SAVE_VERSION, meta, state });
}

/** Aplica las migraciones necesarias hasta `target` y devuelve el estado. */
export function migratePayload(payload, target = SAVE_VERSION, table = MIGRATIONS) {
  let { version } = payload;
  if (!Number.isInteger(version) || version < 1 || version > target) throw new Error(`Versión de guardado no soportada: ${version}`);
  let state = payload.state;
  while (version < target) {
    const fn = table[version];
    if (!fn) throw new Error(`Falta la migración desde la versión ${version}`);
    state = fn(state);
    version += 1;
  }
  return state;
}

/** Devuelve el estado guardado. Lanza un Error si el texto no es un guardado válido. */
export function deserialize(text) {
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error('El guardado no es JSON válido');
  }
  if (!payload || typeof payload !== 'object' || !payload.state) throw new Error('El guardado está incompleto');
  const state = migratePayload(payload);
  if (!state.player || !state.location || typeof state.rng !== 'number') throw new Error('El guardado está incompleto');
  checkReferences(state);
  return state;
}

/** Comprueba que ubicación, objetos, misiones y compañero del guardado existen en los datos cargados. */
export function checkReferences(state) {
  const data = getData();
  const bad = (what, id) => new Error(`El guardado no es compatible con los datos actuales: ${what} desconocido "${id}"`);
  if (!data.locations[state.location]) throw bad('ubicación', state.location);
  for (const e of state.player.inventory ?? []) if (!data.items[e.id]) throw bad('objeto', e.id);
  for (const id of Object.values(state.player.equipped ?? {})) if (id && !data.items[id]) throw bad('objeto equipado', id);
  for (const id of Object.keys(state.quests ?? {})) if (!data.quests[id]) throw bad('misión', id);
  if (state.companion && !data.companions[state.companion.id]) throw bad('compañero', state.companion.id);
  if (state.player.classId && !data.classes[state.player.classId]) throw bad('clase', state.player.classId);
  for (const c of state.combat?.combatants ?? []) {
    if (c.side === 'enemy' && c.enemyId && !data.enemies[c.enemyId]) throw bad('enemigo', c.enemyId);
  }
  return state;
}

export function summarize(state) {
  return {
    name: state.player.name, classId: state.player.classId, level: state.player.level,
    location: state.location, day: state.day,
  };
}

/**
 * Gestor de ranuras sobre un adaptador {getItem, setItem, removeItem}.
 * `now` (opcional) devuelve una marca de tiempo para savedAt.
 */
export function createSaveManager(storage, { now = null, prefix = KEY_PREFIX } = {}) {
  const key = (slot) => `${prefix}${slot}`;
  const checkSlot = (slot) => {
    if (!SLOT_IDS.includes(String(slot))) throw new Error(`Ranura inválida: ${slot}`);
    return String(slot);
  };
  return {
    listSlots() {
      return SLOT_IDS.map((slot) => {
        const raw = storage.getItem(key(slot));
        if (raw === null) return { slot, empty: true, summary: null, savedAt: null };
        try {
          const payload = JSON.parse(raw);
          return { slot, empty: false, summary: payload.meta?.summary ?? summarize(payload.state), savedAt: payload.meta?.savedAt ?? null };
        } catch {
          return { slot, empty: true, summary: null, savedAt: null, corrupt: true };
        }
      });
    },
    save(slot, state) {
      const s = checkSlot(slot);
      storage.setItem(key(s), serialize(state, { summary: summarize(state), savedAt: now ? now() : null }));
    },
    load(slot) {
      const raw = storage.getItem(key(checkSlot(slot)));
      if (raw === null) return null;
      return deserialize(raw);
    },
    delete(slot) {
      storage.removeItem(key(checkSlot(slot)));
    },
    autosave(state) {
      this.save('auto', state);
    },
  };
}
