// Combate por turnos: orden de iniciativa, tarjetas con retrato y PG, acciones y tiradas.

import { h, button, bar } from './dom.js';
import { t } from './i18n.js';
import { portraitNode, combatantEntity } from './portrait.js';
import { renderLog } from './log.js';
import { renderRoll } from './dice.js';
import { combatStep } from '../engine/effects.js';
import { getAvailableActions, currentActor } from '../engine/combat.js';
import { formatMoney } from '../engine/economy.js';
import { getItemDef } from '../engine/inventory.js';

function card(app, c, selectable) {
  const state = app.game;
  const selected = app.ui.target === c.id;
  const body = [
    portraitNode(combatantEntity(c, state.player, state), app.manifest, { cls: 'tiny' }),
    h('div', { class: 'card-info' },
      h('strong', {}, c.name),
      h('span', { class: 'meta' }, ` ${t('ui.ca', { ac: c.ac })}${c.defending ? ` · ${t('ui.defendiendo')}` : ''}${c.down ? ` · ${t('ui.caido')}` : ''}`),
      bar(c.hp, c.maxHp, c.side === 'enemy' ? 'hp enemy' : 'hp'),
      h('span', { class: 'hp-text' }, `${c.hp}/${c.maxHp}`)),
  ];
  const cls = `combatant ${c.side}${c.down ? ' down' : ''}${selected ? ' selected' : ''}`;
  if (selectable && !c.down) return h('button', { type: 'button', class: `btn ${cls}`, 'aria-pressed': selected ? 'true' : 'false', onclick: () => { app.ui.target = c.id; app.render(); } }, body);
  return h('div', { class: cls }, body);
}

function act(app, action) {
  app.ui.menu = null;
  const r = combatStep(app.game, action);
  app.lastRolls = r.entries;
  app.commit(r, { autosave: r.over });
}

function healTarget(combat) {
  const hurt = combat.combatants.filter((c) => c.side === 'player' && !c.down && c.hp < c.maxHp);
  hurt.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  return hurt[0]?.id ?? 'player';
}

export function renderCombat(app) {
  const combat = app.game.combat;
  if (!combat) return h('div', { class: 'screen' }, button(t('ui.volver'), () => app.go('explore')));
  const actions = getAvailableActions(combat, 'player');
  const enemies = combat.combatants.filter((c) => c.side === 'enemy');
  const allies = combat.combatants.filter((c) => c.side === 'player');
  const living = enemies.filter((e) => !e.down);
  if (!living.some((e) => e.id === app.ui.target)) app.ui.target = living[0]?.id;
  const actor = currentActor(combat);
  const yourTurn = actions.length > 0;
  const strip = h('ol', { class: 'order-strip', 'aria-label': t('ui.orden_turnos') }, combat.order.map((id) => {
    const c = combat.combatants.find((x) => x.id === id);
    return h('li', { class: `order-chip ${c.side}${c.down ? ' down' : ''}${actor && actor.id === id ? ' current' : ''}` }, c.name);
  }));

  const ability = actions.filter((a) => a.type === 'ability');
  const items = actions.filter((a) => a.type === 'useItem');
  const flee = actions.find((a) => a.type === 'flee');
  const main = yourTurn ? [
    button(t('accion.atacar'), () => act(app, { type: 'attack', targetId: app.ui.target }), { class: 'primary' }),
    button(t('accion.habilidad'), () => { app.ui.menu = app.ui.menu === 'ability' ? null : 'ability'; app.render(); }, { disabled: !ability.some((a) => a.enabled) }),
    button(t('accion.objeto'), () => { app.ui.menu = app.ui.menu === 'item' ? null : 'item'; app.render(); }, { disabled: items.length === 0 }),
    button(t('accion.defender'), () => act(app, { type: 'defend' })),
    button(t('accion.huir'), () => act(app, { type: 'flee' }), { disabled: !flee?.enabled }),
  ] : [h('p', { class: 'meta' }, t('ui.esperando_turno'))];
  const sub = [];
  if (app.ui.menu === 'ability') {
    for (const a of ability) {
      const uses = a.usesLeft === null ? '' : ` (${a.usesLeft}/${a.maxUses})`;
      const targetId = a.kind === 'heal' ? healTarget(combat) : a.kind === 'buff' ? 'player' : app.ui.target;
      sub.push(button(`${a.name}${uses}`, () => act(app, { type: 'ability', abilityId: a.abilityId, targetId }), { disabled: !a.enabled, class: 'sub' }));
    }
  } else if (app.ui.menu === 'item') {
    for (const i of items) sub.push(button(`${getItemDef(i.itemId)?.name ?? i.name} × ${i.qty}`, () => act(app, { type: 'useItem', itemId: i.itemId }), { class: 'sub' }));
  }
  return h('div', { class: 'screen combat' },
    h('h1', {}, t('ui.combate_ronda', { round: combat.round })),
    strip,
    h('section', { class: 'cards enemies' }, enemies.map((c) => card(app, c, living.length > 1))),
    h('section', { class: 'cards allies' }, allies.map((c) => card(app, c, false))),
    renderLog(app, 8),
    h('div', { class: 'actions combat-actions' }, main),
    sub.length ? h('div', { class: 'actions submenu' }, sub) : null);
}

export function renderCombatEnd(app) {
  const { status, rewards } = app.ui;
  const state = app.game;
  const lines = [];
  let title = t('ui.victoria');
  if (status === 'fled') title = t('ui.huida');
  if (status === 'defeat') title = t('ui.derrota_titulo');
  if (status === 'victory' && rewards) {
    lines.push(h('p', {}, `${t('ui.xp_ganada', { xp: rewards.xp })} · ${t('ui.oro_ganado', { gold: formatMoney(rewards.cp) })}`));
    for (const it of rewards.items ?? []) lines.push(h('p', {}, `${getItemDef(it.id)?.name ?? it.id} × ${it.qty}`));
  }
  const last = (app.lastRolls ?? []).slice(-3).map((e) => renderRoll(e));
  const buttons = status === 'defeat'
    ? [button(t('ui.cargar_autoguardado'), () => app.loadSlot('auto'), { class: 'primary', disabled: app.saves.listSlots()[0].empty }),
      button(t('ui.titulo'), () => app.go('title')),
      state.player.hp > 0 ? button(t('ui.seguir'), () => app.go('explore')) : null]
    : [button(t('ui.continuar_aventura'), () => app.go('explore'), { class: 'primary' })];
  return h('div', { class: 'screen combat-end' },
    h('h1', {}, title),
    status === 'defeat' ? h('p', {}, t('ui.derrota_texto')) : null,
    ...lines,
    h('div', { class: 'rolls' }, last),
    (app.levelUps ?? []).length && status === 'victory' ? h('p', { class: 'banner-text' }, app.levelUps.map((u) => t('ui.subida_nivel', u)).join(' ')) : null,
    h('div', { class: 'actions' }, buttons));
}
