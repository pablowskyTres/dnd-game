// Inventario: objetos, equipar/desequipar, usar consumibles y dinero.

import { h, button } from './dom.js';
import { t } from './i18n.js';
import { renderLog } from './log.js';
import { equip, unequip, useItem, getItemDef, getAttackProfile, SLOTS } from '../engine/inventory.js';
import { applyEffects } from '../engine/effects.js';
import { rngFromState } from '../engine/rng.js';
import { formatMoney } from '../engine/economy.js';

/** Aplica el resultado {ok, character, error} de una función del inventario. */
function applyCharacter(app, r, events = []) {
  app.commit({ state: { ...app.game, player: r.character }, events, entries: [], error: r.ok ? null : r.error });
}

function useConsumable(app, id) {
  const rng = rngFromState(app.game);
  const r = useItem(app.game.player, id, rng);
  if (!r.ok) return applyCharacter(app, r);
  let state = { ...app.game, player: r.character };
  const entries = [...r.entries];
  const events = [];
  if (r.effects.length) {
    const fx = applyEffects(state, r.effects, { rng });
    state = fx.state;
    entries.push(...fx.entries);
    events.push(...fx.events);
  }
  state.rng = rng.getState();
  return app.commit({ state, events, entries, error: null });
}

function describeItem(def) {
  if (def.kind === 'weapon') return `${def.damage} ${def.damageType ? t(`damage.${def.damageType}`) : ''}`.trim();
  if (def.kind === 'armor') return t('ui.ca', { ac: def.acBase });
  if (def.kind === 'shield') return `${t('ui.ca', { ac: `+${def.acBonus ?? 2}` })}`;
  return def.description ?? '';
}

export function renderInventory(app) {
  const { player } = app.game;
  const equippedRows = SLOTS.map((slot) => {
    const id = player.equipped[slot];
    return h('div', { class: 'equip-row' },
      h('span', { class: 'slot-name' }, t(`slot.${slot}`)),
      h('strong', {}, id ? getItemDef(id).name : t('ui.vacio')),
      id ? button(t('ui.desequipar'), () => applyCharacter(app, unequip(player, slot))) : null);
  });
  const profile = getAttackProfile(player);
  const rows = player.inventory.map((entry) => {
    const def = getItemDef(entry.id);
    const acts = [];
    if (def.kind === 'weapon') {
      acts.push(button(t('ui.mano_principal'), () => applyCharacter(app, equip(player, def.id, 'mainHand')), { class: 'sub' }));
      acts.push(button(t('ui.mano_secundaria'), () => applyCharacter(app, equip(player, def.id, 'offHand')), { class: 'sub' }));
    } else if (def.kind === 'armor') acts.push(button(t('ui.equipar'), () => applyCharacter(app, equip(player, def.id, 'armor')), { class: 'sub' }));
    else if (def.kind === 'shield') acts.push(button(t('ui.equipar'), () => applyCharacter(app, equip(player, def.id, 'offHand')), { class: 'sub' }));
    else if (def.kind === 'consumable') acts.push(button(t('ui.usar'), () => useConsumable(app, def.id), { class: 'sub' }));
    return h('li', { class: 'item-row' },
      h('div', { class: 'item-info' }, h('strong', {}, `${def.name}${entry.qty > 1 ? ` × ${entry.qty}` : ''}`), h('span', { class: 'meta' }, describeItem(def))),
      h('div', { class: 'item-actions' }, acts));
  });
  return h('div', { class: 'screen inventory' },
    h('h1', {}, t('ui.inventario')),
    h('p', {}, `${t('ui.oro')}: ${formatMoney(player.cp)} · ${t('ui.ca', { ac: player.ac })}`),
    h('p', { class: 'meta' }, `${profile.name}: ${t('ui.ataque')} ${profile.attackBonus >= 0 ? '+' : ''}${profile.attackBonus} · ${profile.damage}`),
    h('section', { class: 'group' }, h('h2', {}, t('ui.equipado')), equippedRows),
    h('section', { class: 'group' }, h('h2', {}, t('ui.mochila')), rows.length ? h('ul', { class: 'items' }, rows) : h('p', { class: 'meta' }, t('ui.vacio'))),
    renderLog(app, 4));
}
