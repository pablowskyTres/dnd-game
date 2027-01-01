// Textos de la interfaz. Carga data/i18n/es.json; t(clave, parametros) sustituye {nombre}.

import { hasData, getData, translate } from '../engine/data.js';

let table = null;

export function setTable(next) {
  table = next;
}

/** Carga la tabla con `fetchJson(ruta)`. */
export async function loadI18n(fetchJson, path = 'data/i18n/es.json') {
  table = await fetchJson(path);
  return table;
}

export function t(key, params = {}) {
  const source = table ?? (hasData() ? getData().i18n : null);
  if (!source || source[key] === undefined) return hasData() ? translate(key, params) : key;
  return String(source[key]).replace(/\{(\w+)\}/g, (_, name) => (params[name] !== undefined ? params[name] : `{${name}}`));
}

/** Texto de un evento del motor: {key, params}. */
export function eventText(event) {
  return t(event.key, event.params ?? {});
}
