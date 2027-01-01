// Diálogo: texto del nodo con retrato del interlocutor y opciones (con CD visible en las pruebas).

import { h, button } from './dom.js';
import { t } from './i18n.js';
import { portraitNode } from './portrait.js';
import { renderLog } from './log.js';
import { getData } from '../engine/data.js';
import { getDialogueView, chooseOption, endDialogue } from '../engine/dialogue.js';

export function renderDialogue(app) {
  const view = getDialogueView(app.game);
  if (!view) return h('div', { class: 'screen' }, button(t('ui.volver'), () => app.go('explore')));
  const skills = getData().skills;
  const choices = view.choices.map((c) => h('button', {
    type: 'button', class: `btn choice${c.check ? ' has-check' : ''}`,
    onclick: () => {
      const r = chooseOption(app.game, c.index);
      if (r.resultText) app.say(r.resultText, 'result');
      app.commit(r, { autosave: r.ended });
    },
  }, c.text, c.check ? h('span', { class: 'check-tag' }, ` [${skills[c.check.skill]?.name ?? c.check.skill} · ${t('ui.cd')} ${c.check.dc}]`) : null));
  return h('div', { class: 'screen dialogue' },
    h('header', { class: 'scene-head' },
      portraitNode(view.npc, app.manifest, { cls: 'medium' }),
      h('div', {}, h('h1', {}, view.speaker), h('p', { class: 'meta' }, view.npc.role ?? ''))),
    h('p', { class: 'dialogue-text' }, view.text),
    renderLog(app, 6),
    h('div', { class: 'actions' }, choices,
      button(t('ui.despedirse'), () => app.commit({ state: endDialogue(app.game), events: [], entries: [], error: null }, { screen: 'explore' }))));
}
