// Dinero como entero de cobre (pc) para evitar errores de coma flotante.
// 1 po = 10 pp = 100 pc.

import { hasData, translate } from './data.js';
import { getItemDef, addItem, removeItem, getCount } from './inventory.js';

export const CP_PER_SP = 10;
export const CP_PER_GP = 100;
export const SELL_RATE = 0.5;

const UNITS = { cp: 1, sp: CP_PER_SP, gp: CP_PER_GP };

/** Convierte '15 gp', '5 sp' o '2 cp' en cobre. */
export function parseCost(text) {
  const m = /^\s*(\d+)\s*(gp|sp|cp)\s*$/i.exec(String(text));
  if (!m) throw new Error(`Coste inválido: ${text}`);
  return parseInt(m[1], 10) * UNITS[m[2].toLowerCase()];
}

export function toCopper({ gp = 0, sp = 0, cp = 0 } = {}) {
  return gp * CP_PER_GP + sp * CP_PER_SP + cp;
}

/** '3 po 5 pp 2 pc'. Las unidades vienen de i18n (money.gp/sp/cp) si hay datos. */
export function formatMoney(cp) {
  const unit = (k, fallback) => (hasData() && translate(`money.${k}`) !== `money.${k}` ? translate(`money.${k}`) : fallback);
  const total = Math.max(0, Math.floor(cp));
  const gp = Math.floor(total / CP_PER_GP);
  const sp = Math.floor((total % CP_PER_GP) / CP_PER_SP);
  const rest = total % CP_PER_SP;
  const parts = [];
  if (gp) parts.push(`${gp} ${unit('gp', 'po')}`);
  if (sp) parts.push(`${sp} ${unit('sp', 'pp')}`);
  if (rest || parts.length === 0) parts.push(`${rest} ${unit('cp', 'pc')}`);
  return parts.join(' ');
}

export function canAfford(character, cp) {
  return character.cp >= cp;
}

export function spend(character, cp) {
  if (!canAfford(character, cp)) return { ok: false, error: 'fondos_insuficientes', character };
  return { ok: true, character: { ...structuredClone(character), cp: character.cp - cp } };
}

export function earn(character, cp) {
  return { ok: true, character: { ...structuredClone(character), cp: character.cp + Math.max(0, cp) } };
}

export function basePrice(itemId) {
  const def = getItemDef(itemId);
  if (!def || !def.cost) return null;
  return parseCost(def.cost);
}

export function sellPrice(itemId) {
  const base = basePrice(itemId);
  if (base === null || getItemDef(itemId).sellable === false) return null;
  return Math.floor(base * SELL_RATE);
}

/** Precio de compra de un artículo de la tienda (price opcional en la entrada, en cobre o texto). */
export function buyPrice(shop, itemId) {
  const entry = shop.stock.find((s) => s.id === itemId);
  if (!entry) return null;
  if (entry.price !== undefined) return typeof entry.price === 'string' ? parseCost(entry.price) : entry.price;
  return basePrice(itemId);
}

/** Códigos de error: no_en_tienda, fondos_insuficientes, objeto_desconocido. */
export function buyItem(character, shop, itemId, qty = 1) {
  const price = buyPrice(shop, itemId);
  if (price === null) return { ok: false, error: 'no_en_tienda', character };
  const total = price * qty;
  const paid = spend(character, total);
  if (!paid.ok) return paid;
  const added = addItem(paid.character, itemId, qty);
  if (!added.ok) return { ...added, character };
  return { ok: true, character: added.character, cost: total };
}

/** Códigos de error: no_vendible, no_tienes_objeto. */
export function sellItem(character, itemId, qty = 1) {
  const price = sellPrice(itemId);
  if (price === null) return { ok: false, error: 'no_vendible', character };
  if (getCount(character, itemId) < qty || qty < 1) return { ok: false, error: 'no_tienes_objeto', character };
  const removed = removeItem(character, itemId, qty);
  if (!removed.ok) return removed;
  const gained = price * qty;
  return { ok: true, character: earn(removed.character, gained).character, gained };
}
