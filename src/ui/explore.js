// Exploración: escena, salidas, personas, lugares de interés, descanso y tienda.

import { h, button } from './dom.js';
import { t } from './i18n.js';
import { portraitNode } from './portrait.js';
import { renderLog } from './log.js';
import { getData } from '../engine/data.js';
import { describeScene, travel, interact, rest } from '../engine/world.js';
import { startDialogue } from '../engine/dialogue.js';
import { formatMoney } from '../engine/economy.js';

export function playerEntity(player) {
  return { id: 'player', name: player.name, appearance: player.appearance, speciesId: player.speciesId, classId: player.classId, portrait: player.portrait };
}

function section(title, nodes) {
  return nodes.length ? h('section', { class: 'group' }, h('h2', {}, title), h('div', { class: 'actions' }, nodes)) : null;
}

export function renderExplore(app) {
  const state = app.game;
  const scene = describeScene(state);
  const skills = getData().skills;

  const exits = scene.exits.map((x) => button(
    x.available ? t('ui.viajar', { name: x.name }) : `${x.name} · ${x.lockedText ?? t('ui.bloqueado')}`,
    () => app.commit(travel(state, x.to), { autosave: true }),
    { class: x.available ? '' : 'locked', disabled: !x.available },
  ));
  const npcs = scene.npcs.map((n) => h('button', {
    type: 'button', class: 'btn npc-btn', onclick: () => app.commit(startDialogue(state, n.id)),
  }, portraitNode(n, app.manifest, { cls: 'tiny' }), h('span', {}, h('strong', {}, t('ui.hablar', { name: n.name })), h('span', { class: 'meta' }, ` · ${n.role ?? ''}`))));
  const points = scene.points.map((p) => h('button', {
    type: 'button', class: 'btn', disabled: !p.available, onclick: () => app.commit(interact(state, p.id)),
  }, h('strong', {}, p.name), p.check ? h('span', { class: 'meta' }, ` (${skills[p.check.skill]?.name ?? p.check.skill} ${t('ui.cd')} ${p.check.dc})`) : null,
  p.done ? h('span', { class: 'meta' }, ` · ${t('ui.hecho')}`) : null));
  const actions = [];
  if (scene.canRest) {
    const cost = scene.restCost ? ` (${formatMoney(scene.restCost)})` : '';
    actions.push(button(`${t('ui.descansar')}${cost}`, () => app.commit(rest(state), { autosave: true })));
  }
  if (scene.shop) actions.push(button(t('ui.tienda'), () => app.go('shop')));

  return h('div', { class: 'screen explore' },
    h('header', { class: 'scene-head' },
      portraitNode(playerEntity(state.player), app.manifest, { cls: 'small' }),
      h('div', {}, h('h1', {}, scene.name), h('p', { class: 'meta' }, t('ui.dia', { day: state.day })))),
    h('p', { class: 'scene-text' }, scene.description),
    renderLog(app),
    section(t('ui.personas'), npcs),
    section(t('ui.lugares_interes'), points),
    section(t('ui.salidas'), exits),
    section(t('ui.acciones'), actions));
}
