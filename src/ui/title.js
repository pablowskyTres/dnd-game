// Pantalla de título: partida nueva, continuar y lista de ranuras.

import { h, button } from './dom.js';
import { t } from './i18n.js';
import { getData } from '../engine/data.js';

function slotLabel(slot) {
  return slot.slot === 'auto' ? t('ui.ranura_auto') : t('ui.ranura', { slot: slot.slot });
}

export function describeSlot(slot) {
  if (slot.empty) return `${slotLabel(slot)}: ${t('ui.ranura_vacia')}`;
  const s = slot.summary;
  const cls = getData().classes[s.classId]?.name ?? s.classId;
  const place = getData().locations[s.location]?.name ?? s.location;
  return `${slotLabel(slot)}: ${s.name}, ${cls} ${t('ui.nivel', { level: s.level })} · ${place} · ${t('ui.dia', { day: s.day })}`;
}

/** Ranura más reciente con datos (por fecha si existe; si no, la automática primero). */
export function latestSlot(slots) {
  const used = slots.filter((s) => !s.empty);
  if (!used.length) return null;
  return [...used].sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0))[0];
}

export function renderTitle(app) {
  const slots = app.saves.listSlots();
  const latest = latestSlot(slots);
  return h('div', { class: 'screen title' },
    h('h1', { class: 'game-title' }, t('app.titulo')),
    h('p', { class: 'subtitle' }, t('app.subtitulo')),
    h('div', { class: 'actions' },
      button(t('ui.nueva_partida'), () => app.go('creation'), { class: 'primary' }),
      button(t('ui.continuar'), () => app.loadSlot(latest.slot), { disabled: !latest }),
      button(t('ui.creditos'), () => app.go('credits'))),
    app.notice ? h('div', { class: 'notice', role: 'alert' }, app.notice) : null,
    h('section', { class: 'slots' },
      h('h2', {}, t('ui.ranuras')),
      slots.map((slot) => h('div', { class: 'slot-row' },
        h('span', { class: 'slot-text' }, describeSlot(slot)),
        button(t('ui.cargar'), () => app.loadSlot(slot.slot), { disabled: slot.empty })))));
}
