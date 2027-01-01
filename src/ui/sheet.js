// Hoja de personaje y pantalla de subida de nivel (mejora de característica).

import { h, button, bar } from './dom.js';
import { t } from './i18n.js';
import { portraitNode } from './portrait.js';
import { playerEntity } from './explore.js';
import { getData } from '../engine/data.js';
import { getSaves, getSkills } from '../engine/character.js';
import { ABILITIES, abilityModifier, xpToNextLevel } from '../engine/rules.js';
import { hasPendingAsi, applyAbilityImprovement } from '../engine/leveling.js';
import { formatMoney } from '../engine/economy.js';

const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

export function renderSheet(app) {
  const { player, companion } = app.game;
  const data = getData();
  const saves = getSaves(player);
  const skills = getSkills(player);
  const next = xpToNextLevel(player.level);
  return h('div', { class: 'screen sheet' },
    h('header', { class: 'scene-head' },
      portraitNode(playerEntity(player), app.manifest, { cls: 'medium' }),
      h('div', {},
        h('h1', {}, player.name),
        h('p', { class: 'meta' }, `${data.species[player.speciesId].name} ${data.classes[player.classId].name} · ${data.backgrounds[player.backgroundId].name}`),
        h('p', { class: 'meta' }, `${t('ui.nivel', { level: player.level })} · XP ${player.xp}${next === null ? '' : `/${next}`}`))),
    hasPendingAsi(player) ? button(t('ui.mejora_pendiente'), () => app.go('levelup'), { class: 'banner' }) : null,
    h('p', {}, `${t('ui.pg', { hp: player.hp, max: player.maxHp })} · ${t('ui.ca', { ac: player.ac })} · ${t('ui.competencia')} ${signed(player.proficiencyBonus)} · ${formatMoney(player.cp)}`),
    bar(player.hp, player.maxHp, 'hp'),
    h('section', { class: 'group' }, h('h2', {}, t('creacion.caracteristicas')),
      h('div', { class: 'ability-summary' }, ABILITIES.map((a) => h('div', { class: 'ab-chip' },
        h('span', {}, t(`ability.short.${a}`)), h('strong', {}, player.abilityScores[a]), h('span', { class: 'mod' }, signed(abilityModifier(player.abilityScores[a]))))))),
    h('section', { class: 'group' }, h('h2', {}, t('ui.salvaciones')),
      h('ul', { class: 'stat-list' }, ABILITIES.map((a) => h('li', { class: saves[a].proficient ? 'prof' : '' }, `${saves[a].proficient ? '● ' : '○ '}${t(`ability.${a}`)} ${signed(saves[a].bonus)}`)))),
    h('section', { class: 'group' }, h('h2', {}, t('creacion.habilidades')),
      h('ul', { class: 'stat-list' }, data.lists.skills.map((s) => h('li', { class: skills[s.id].proficient ? 'prof' : '' }, `${skills[s.id].proficient ? '● ' : '○ '}${s.name} ${signed(skills[s.id].bonus)}`)))),
    h('section', { class: 'group' }, h('h2', {}, t('ui.rasgos')), h('p', {}, player.features.join(', '))),
    companion ? h('section', { class: 'group' }, h('h2', {}, t('ui.companero')),
      h('div', { class: 'card-row' },
        portraitNode({ ...companion, portraitKind: companion.animal ? 'animal' : 'humanoid' }, app.manifest, { cls: 'small' }),
        h('div', {}, h('strong', {}, companion.name), h('p', { class: 'meta' }, `${t('ui.pg', { hp: companion.hp, max: companion.maxHp })} · ${t('ui.ca', { ac: companion.ac })}`), h('p', {}, companion.description)))) : null);
}

/** Selección de mejora de característica: +2 a una o +1 a dos. */
export function renderLevelUp(app) {
  const { player } = app.game;
  const ups = app.levelUps ?? [];
  const sel = (app.ui.asi ??= []);
  const chips = ABILITIES.map((a) => {
    const on = sel.includes(a);
    return button(`${t(`ability.${a}`)} ${player.abilityScores[a]}`, () => {
      if (on) sel.splice(sel.indexOf(a), 1);
      else if (sel.length < 2) sel.push(a);
      else {
        sel.shift();
        sel.push(a);
      }
      app.render();
    }, { class: `chip${on ? ' selected' : ''}`, 'aria-pressed': on ? 'true' : 'false' });
  });
  const confirmPlus2 = button(t('ui.mas2', { ability: sel[0] ? t(`ability.${sel[0]}`) : '' }), () => finish(app, { [sel[0]]: 2 }), { class: 'primary', disabled: sel.length !== 1 });
  const confirmPlus1 = button(t('ui.mas1_mas1'), () => finish(app, { [sel[0]]: 1, [sel[1]]: 1 }), { class: 'primary', disabled: sel.length !== 2 });
  return h('div', { class: 'screen levelup' },
    h('h1', {}, t('ui.mejora_titulo')),
    ups.length ? h('p', {}, ups.map((u) => t('evento.sube_nivel', u)).join(' ')) : null,
    hasPendingAsi(player) ? h('p', {}, t('ui.elige_mejora')) : h('p', {}, t('error.sin_mejora_pendiente')),
    h('div', { class: 'chips' }, chips),
    h('div', { class: 'actions' }, confirmPlus2, confirmPlus1, button(t('ui.volver'), () => app.go('sheet'))));
}

function finish(app, increases) {
  const r = applyAbilityImprovement(app.game.player, { increases });
  if (!r.ok) {
    app.notice = t(`error.${r.error}`);
    app.render();
    return;
  }
  app.commit({ state: { ...app.game, player: r.character }, events: [], entries: [], error: null }, { autosave: true, screen: 'sheet' });
}
