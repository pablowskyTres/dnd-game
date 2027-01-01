// Diario: misión principal, secundarias y completadas.

import { h } from './dom.js';
import { t } from './i18n.js';
import { listQuests, getQuest } from '../engine/quests.js';

function questCard(q) {
  return h('article', { class: `quest ${q.status}` },
    h('h3', {}, q.title),
    h('p', { class: 'meta' }, q.type === 'main' ? t('ui.mision_principal') : t('ui.mision_secundaria')),
    q.status === 'active' ? h('p', { class: 'objective' }, `${t('ui.objetivo')}: ${q.objective ?? ''}`) : null,
    h('p', {}, getQuest(q.id)?.description ?? ''));
}

export function renderJournal(app) {
  const quests = listQuests(app.game);
  const active = quests.filter((q) => q.status === 'active').sort((a, b) => (a.type === 'main' ? -1 : 0) - (b.type === 'main' ? -1 : 0));
  const done = quests.filter((q) => q.status === 'completed');
  return h('div', { class: 'screen journal' },
    h('h1', {}, t('ui.diario')),
    quests.length === 0 ? h('p', { class: 'meta' }, t('ui.sin_misiones')) : null,
    active.length ? h('section', { class: 'group' }, h('h2', {}, t('ui.misiones_activas')), active.map(questCard)) : null,
    done.length ? h('section', { class: 'group' }, h('h2', {}, t('ui.misiones_completadas')), done.map(questCard)) : null);
}
