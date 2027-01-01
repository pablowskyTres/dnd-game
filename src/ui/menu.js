// Menú: guardar/cargar en ranuras, exportar/importar archivo JSON, créditos y volver al título.

import { h, button, getDocument } from './dom.js';
import { t } from './i18n.js';
import { describeSlot } from './title.js';
import { serialize } from '../engine/save.js';

/** Descarga `text` como archivo (solo navegador). */
function downloadText(filename, text) {
  const doc = getDocument();
  const url = globalThis.URL.createObjectURL(new globalThis.Blob([text], { type: 'application/json' }));
  const a = doc.createElement('a');
  a.setAttribute('href', url);
  a.setAttribute('download', filename);
  doc.body.appendChild(a);
  a.click();
  doc.body.removeChild(a);
  globalThis.URL.revokeObjectURL(url);
}

export function renderMenu(app) {
  const slots = app.saves.listSlots();
  const manual = slots.filter((s) => s.slot !== 'auto');
  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', class: 'file-input', 'aria-label': t('ui.importar'),
    onchange: async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        app.importText(await file.text());
      } catch (e) {
        app.notice = `${t('ui.error_importar')}: ${e.message}`;
        app.render();
      }
    },
  });
  return h('div', { class: 'screen menu' },
    h('h1', {}, t('ui.menu')),
    h('section', { class: 'group' }, h('h2', {}, t('ui.guardar')),
      manual.map((slot) => h('div', { class: 'slot-row' },
        h('span', { class: 'slot-text' }, describeSlot(slot)),
        button(t('ui.guardar'), () => { app.saves.save(slot.slot, app.game); app.notice = t('ui.guardado_ok'); app.render(); }),
        button(t('ui.cargar'), () => app.loadSlot(slot.slot), { disabled: slot.empty }),
        button(t('ui.borrar'), () => { app.saves.delete(slot.slot); app.render(); }, { disabled: slot.empty })))),
    h('section', { class: 'group' }, h('h2', {}, t('ui.archivo')),
      h('div', { class: 'actions' },
        button(t('ui.exportar'), () => downloadText('brumaceda-guardado.json', serialize(app.game, { exportedFrom: 'menu' }))),
        h('label', { class: 'btn file-label' }, t('ui.importar'), fileInput))),
    h('div', { class: 'actions' },
      button(t('ui.creditos'), () => app.go('credits')),
      button(t('ui.titulo'), () => { app.autosave(); app.game = null; app.go('title'); })));
}
