// Controlador de la interfaz: guarda el estado de la partida, enruta entre pantallas y
// mantiene el registro narrativo. Las pantallas reciben `app` y devuelven nodos DOM.

import { h, mount, bar, button } from './dom.js';
import { t, eventText } from './i18n.js';
import { createSaveManager, deserialize } from '../engine/save.js';
import { newGame } from '../engine/world.js';
import { xpToNextLevel } from '../engine/rules.js';
import { formatMoney } from '../engine/economy.js';
import { hasPendingAsi } from '../engine/leveling.js';
import { ensureCombatPortraits } from './portrait.js';
import { renderTitle } from './title.js';
import { renderCreation } from './creation.js';
import { renderExplore } from './explore.js';
import { renderDialogue } from './dialogue.js';
import { renderCombat, renderCombatEnd } from './combat.js';
import { renderInventory } from './inventory.js';
import { renderSheet, renderLevelUp } from './sheet.js';
import { renderJournal } from './journal.js';
import { renderShop } from './shop.js';
import { renderCredits } from './credits.js';
import { renderMenu } from './menu.js';

export const SCREENS = {
  title: renderTitle, creation: renderCreation, credits: renderCredits,
  explore: renderExplore, dialogue: renderDialogue, combat: renderCombat, combatEnd: renderCombatEnd,
  inventory: renderInventory, sheet: renderSheet, levelup: renderLevelUp, journal: renderJournal, shop: renderShop, menu: renderMenu,
};

/** Pantallas que se dibujan con barra superior e inferior (hay partida en curso). */
export const FRAMED = new Set(['explore', 'dialogue', 'combat', 'combatEnd', 'inventory', 'sheet', 'levelup', 'journal', 'shop', 'menu']);
const NAV = [['explore', 'ui.explorar'], ['sheet', 'ui.personaje'], ['inventory', 'ui.inventario'], ['journal', 'ui.diario'], ['menu', 'ui.menu']];
const MAX_LOG = 80;

export function createApp({ root, manifest = { images: [] }, storage, now = null, schedule = undefined, seedFn = () => 1 }) {
  const app = {
    root, manifest, schedule, seedFn,
    saves: createSaveManager(storage, { now }),
    game: null, screen: 'title', ui: {}, log: [], logId: 0, seenLogId: 0, notice: null,
    t,
    go(screen, ui = {}) {
      app.screen = screen;
      app.ui = { ...ui };
      app.render();
    },
    render() {
      const content = SCREENS[app.screen](app);
      mount(app.root, FRAMED.has(app.screen) && app.game ? renderFrame(app, content) : content);
    },
    say(text, kind = 'text') {
      app.log.push({ id: ++app.logId, kind, text });
      if (app.log.length > MAX_LOG) app.log.splice(0, app.log.length - MAX_LOG);
    },
    sayRolls(entries) {
      for (const entry of entries ?? []) if (entry.rolls || entry.type === 'damage') app.log.push({ id: ++app.logId, kind: 'roll', entry });
    },
    /**
     * Aplica el resultado de una acción del motor ({state, events, entries, error, over?, combat?}).
     * Actualiza el estado, el registro y decide la pantalla siguiente.
     */
    commit(result, { autosave = false, screen = null } = {}) {
      if (result.error) {
        app.notice = t(`error.${result.error}`);
        app.say(app.notice, 'error');
      } else {
        app.notice = null;
        app.sayRolls(result.entries);
        for (const e of result.events ?? []) {
          app.say(eventText(e), e.key.startsWith('combate.') ? 'combat' : 'event');
          if (e.key === 'evento.sube_nivel') (app.levelUps ??= []).push(e.params);
        }
      }
      app.game = ensureCombatPortraits(result.state);
      if (result.over) {
        app.screen = 'combatEnd';
        app.ui = { status: result.combat?.status, rewards: result.combat?.rewards ?? null };
        if (autosave && !app.game.defeated) app.autosave();
      } else if (app.game.combat) {
        app.screen = 'combat';
      } else if (app.game.dialogue && !result.error) {
        app.screen = 'dialogue';
      } else if (screen) {
        app.screen = screen;
      } else if (app.screen === 'combat' || app.screen === 'dialogue') {
        app.screen = 'explore';
      }
      if (autosave && !result.over) app.autosave();
      app.render();
    },
    autosave() {
      // Sin autoguardado durante el combate: recargar no permite repetir una ronda con el mismo estado del RNG.
      if (!app.game || app.game.combat) return;
      try {
        app.saves.autosave(app.game);
      } catch {
        app.say(t('ui.error_guardado'), 'error');
      }
    },
    startNew(character) {
      app.game = newGame(character, { seed: app.seedFn() });
      app.log = [];
      app.levelUps = [];
      app.say(t('ui.bienvenida', { name: character.name }));
      app.autosave();
      app.go('explore');
    },
    loadState(state) {
      const previous = { game: app.game, log: app.log, levelUps: app.levelUps, screen: app.screen, ui: app.ui };
      app.game = state;
      app.log = [];
      app.levelUps = [];
      app.say(t('ui.partida_cargada'));
      try {
        app.go(state.combat ? 'combat' : state.dialogue ? 'dialogue' : 'explore');
      } catch (e) {
        // Un guardado que no se puede dibujar no debe dejar la pantalla en blanco: se restaura lo anterior.
        Object.assign(app, { game: previous.game, log: previous.log, levelUps: previous.levelUps, screen: previous.screen, ui: previous.ui });
        app.notice = `${t('ui.error_cargar')} ${e.message}`;
        app.render();
        throw e;
      }
    },
    loadSlot(slot) {
      try {
        const state = app.saves.load(slot);
        if (state) app.loadState(state);
      } catch (e) {
        app.notice = e.message;
        app.render();
      }
    },
    importText(text) {
      const state = deserialize(text);
      app.loadState(state);
    },
  };
  return app;
}

/** Barra superior (nombre, PG, oro, nivel/XP) y navegación inferior. */
export function renderFrame(app, content) {
  const p = app.game.player;
  const inFight = !!app.game.combat;
  const next = xpToNextLevel(p.level);
  const xp = next === null ? `XP ${p.xp}` : t('ui.xp', { xp: p.xp, next });
  const top = h('header', { class: 'topbar' },
    h('div', { class: 'top-row' },
      h('strong', { class: 'top-name' }, p.name),
      h('span', { class: 'top-level' }, `${t('ui.nivel', { level: p.level })} · ${xp}`),
      h('span', { class: 'top-gold' }, formatMoney(p.cp))),
    h('div', { class: 'top-hp' },
      h('span', { class: 'hp-text' }, t('ui.pg', { hp: p.hp, max: p.maxHp })),
      bar(p.hp, p.maxHp, 'hp')));
  const nav = h('nav', { class: 'bottom-nav', 'aria-label': 'Navegación' }, NAV.map(([screen, key]) =>
    button(t(key), () => app.go(screen), { class: `nav-btn${app.screen === screen ? ' active' : ''}`, disabled: inFight && screen !== 'explore' && screen !== 'sheet' })));
  const extras = [];
  if (hasPendingAsi(p)) extras.push(button(t('ui.mejora_pendiente'), () => app.go('levelup'), { class: 'banner' }));
  if (app.notice) extras.push(h('div', { class: 'notice', role: 'alert' }, app.notice));
  return h('div', { class: 'frame' }, top, h('main', { class: 'content' }, extras, content), nav);
}
