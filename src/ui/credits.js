// Pantalla de créditos y atribución del SRD 5.2.

import { h, button } from './dom.js';
import { t } from './i18n.js';

export function renderCredits(app) {
  return h('div', { class: 'screen credits' },
    h('h1', {}, t('ui.creditos_titulo')),
    h('p', {}, t('ui.atribucion_srd')),
    h('p', {}, t('ui.creditos_arte')),
    h('p', { class: 'meta' }, t('ui.creditos_licencia')),
    button(t('ui.volver'), () => app.go(app.game ? 'menu' : 'title'), { class: 'primary' }));
}
