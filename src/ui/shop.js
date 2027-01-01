// Tienda de la ubicación: comprar y vender.

import { h, button } from './dom.js';
import { t } from './i18n.js';
import { getShopStock, getSellList, buyHere, sellHere, getShop } from '../engine/world.js';
import { formatMoney } from '../engine/economy.js';

export function renderShop(app) {
  const state = app.game;
  if (!getShop(state)) return h('div', { class: 'screen' }, button(t('ui.volver'), () => app.go('explore')));
  const stock = getShopStock(state).map((s) => button(`${s.name} · ${s.priceText}`, () => app.commit(buyHere(state, s.id)), { disabled: state.player.cp < s.price }));
  const sell = getSellList(state).map((s) => button(`${s.name} × ${s.qty} · ${formatMoney(s.price)}`, () => app.commit(sellHere(state, s.id))));
  return h('div', { class: 'screen shop' },
    h('h1', {}, t('ui.tienda')),
    h('p', { class: 'meta' }, `${t('ui.oro')}: ${formatMoney(state.player.cp)}`),
    h('section', { class: 'group' }, h('h2', {}, t('ui.comprar')), h('div', { class: 'actions' }, stock)),
    h('section', { class: 'group' }, h('h2', {}, t('ui.vender')), sell.length ? h('div', { class: 'actions' }, sell) : h('p', { class: 'meta' }, t('ui.nada_que_vender'))),
    button(t('ui.volver'), () => app.go('explore'), { class: 'primary' }));
}
