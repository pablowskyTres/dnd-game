// Asistente de creación de personaje por pasos (texto), guiado por describeChoices().

import { h, button } from './dom.js';
import { t } from './i18n.js';
import { renderDiceRow } from './dice.js';
import { portraitNode } from './portrait.js';
import { getData } from '../engine/data.js';
import { createRng } from '../engine/rng.js';
import {
  CREATION_STEPS, NAME_MAX_LENGTH, describeChoices, validateCharacterDraft, createCharacter,
} from '../engine/character.js';
import {
  ABILITIES, STANDARD_ARRAY, POINT_BUY_BUDGET, POINT_BUY_MIN, POINT_BUY_MAX, abilityModifier, pointBuyCost, rollAbilityScores, validatePointBuy,
} from '../engine/rules.js';
import { APPEARANCE_OPTIONS, randomAppearance } from '../portraits/generator.js';

const STEP_TITLES = {
  name: 'creacion.nombre', species: 'creacion.especie', class: 'creacion.clase', background: 'creacion.trasfondo',
  abilities: 'creacion.caracteristicas', skills: 'creacion.habilidades', equipment: 'creacion.equipo',
  companion: 'creacion.companero', appearance: 'creacion.apariencia', confirm: 'creacion.confirmar',
};

export function newWizard() {
  const pointBuy = Object.fromEntries(ABILITIES.map((a) => [a, POINT_BUY_MIN]));
  return {
    step: 0,
    draft: {
      name: '', speciesId: null, classId: null, backgroundId: null, abilityMethod: 'pointbuy', abilityScores: { ...pointBuy },
      backgroundBonus: null, skillChoices: [], equipmentChoice: null, companionId: null, appearance: null,
    },
    pointBuy, pool: [...STANDARD_ARRAY], assign: [0, 1, 2, 3, 4, 5], rolled: null, rolls: 0, dice: null, error: null,
  };
}

const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

/** Puntuaciones base según el método elegido. */
export function currentScores(wiz) {
  if (wiz.draft.abilityMethod === 'pointbuy') return { ...wiz.pointBuy };
  const out = {};
  ABILITIES.forEach((a, i) => { out[a] = wiz.pool[wiz.assign[i]]; });
  return out;
}

function setMethod(wiz, method) {
  wiz.draft.abilityMethod = method;
  wiz.assign = [0, 1, 2, 3, 4, 5];
  if (method === 'standard') wiz.pool = [...STANDARD_ARRAY];
  else if (method === 'roll') wiz.pool = wiz.rolled ? wiz.rolled.map((r) => r.total) : [];
}

/** ¿Se puede pasar al paso siguiente? Devuelve el código de error o null. */
export function stepError(wiz) {
  const d = wiz.draft;
  switch (CREATION_STEPS[wiz.step]) {
    case 'name': return d.name.trim() ? null : 'nombre_requerido';
    case 'species': return d.speciesId ? null : 'especie_invalida';
    case 'class': return d.classId ? null : 'clase_invalida';
    case 'background': return d.backgroundId ? null : 'trasfondo_invalido';
    case 'abilities':
      if (d.abilityMethod === 'roll' && !wiz.rolled) return 'puntuaciones_invalidas';
      return d.abilityMethod === 'pointbuy' && !validatePointBuy(wiz.pointBuy).valid ? 'puntuaciones_invalidas' : null;
    case 'skills': return d.skillChoices.length === describeChoices('skills', d).count ? null : 'habilidades_invalidas';
    case 'equipment': return d.equipmentChoice ? null : 'equipo_invalido';
    default: return null;
  }
}

function optionCard(opt, selected, onclick, extra = null) {
  return h('button', { type: 'button', class: `btn card${selected ? ' selected' : ''}`, 'aria-pressed': selected ? 'true' : 'false', onclick },
    h('strong', {}, opt.name),
    opt.description ? h('span', { class: 'desc' }, opt.description) : null,
    extra);
}

function stepChoice(app, wiz, key, field, options) {
  return h('div', { class: 'choices' }, options.map((o) => optionCard(o, wiz.draft[field] === o.id, () => {
    wiz.draft[field] = o.id;
    if (field === 'classId') { wiz.draft.skillChoices = []; wiz.draft.equipmentChoice = null; }
    if (field === 'backgroundId') { wiz.draft.skillChoices = []; wiz.draft.backgroundBonus = null; }
    if (field === 'speciesId') wiz.draft.appearance = null;
    app.render();
  }, key === 'class' ? h('span', { class: 'meta' }, t('creacion.dado_golpe', { die: o.hitDie })) : null)));
}

function stepName(app, wiz) {
  const input = h('input', {
    type: 'text', class: 'text-input', maxlength: NAME_MAX_LENGTH, value: wiz.draft.name, 'aria-label': t('creacion.nombre'),
    placeholder: t('creacion.nombre_ejemplo'),
    oninput: () => { wiz.draft.name = input.value; },
  });
  return h('div', { class: 'step-body' }, h('p', {}, t('creacion.nombre_texto')), input);
}

function abilityTable(wiz, data) {
  const scores = currentScores(wiz);
  const bonus = wiz.draft.backgroundBonus;
  const final = { ...scores };
  if (bonus?.all) for (const a of data.backgrounds[wiz.draft.backgroundId].abilityOptions) final[a] += 1;
  else if (bonus) { final[bonus.plus2] += 2; final[bonus.plus1] += 1; }
  return { scores, final };
}

function pointBuyRows(app, wiz) {
  const spent = ABILITIES.reduce((n, a) => n + pointBuyCost(wiz.pointBuy[a]), 0);
  const left = POINT_BUY_BUDGET - spent;
  const rows = ABILITIES.map((a) => {
    const v = wiz.pointBuy[a];
    const canUp = v < POINT_BUY_MAX && pointBuyCost(v + 1) - pointBuyCost(v) <= left;
    return h('div', { class: 'ability-row' },
      h('span', { class: 'ab-name' }, t(`ability.${a}`)),
      button('−', () => { wiz.pointBuy[a] -= 1; app.render(); }, { class: 'step-btn', disabled: v <= POINT_BUY_MIN, 'aria-label': `${t('ui.menos')} ${t(`ability.${a}`)}` }),
      h('strong', { class: 'ab-score' }, v),
      button('+', () => { wiz.pointBuy[a] += 1; app.render(); }, { class: 'step-btn', disabled: !canUp, 'aria-label': `${t('ui.mas')} ${t(`ability.${a}`)}` }));
  });
  return [h('p', { class: 'points-left' }, t('creacion.puntos_restantes', { n: left })), ...rows];
}

function poolRows(app, wiz) {
  return ABILITIES.map((a, i) => h('div', { class: 'ability-row' },
    h('span', { class: 'ab-name' }, t(`ability.${a}`)),
    button(String(wiz.pool[wiz.assign[i]]), () => {
      const next = (wiz.assign[i] + 1) % wiz.pool.length;
      const other = wiz.assign.indexOf(next);
      if (other >= 0) wiz.assign[other] = wiz.assign[i];
      wiz.assign[i] = next;
      app.render();
    }, { class: 'step-btn wide', 'aria-label': `${t(`ability.${a}`)}: ${t('creacion.cambiar_valor')}` })));
}

function rollPanel(app, wiz) {
  const roll = button(wiz.rolled ? t('creacion.tirar_otra_vez') : t('creacion.tirar_dados'), () => {
    wiz.rolls += 1;
    wiz.rolled = rollAbilityScores(createRng(app.seedFn() + wiz.rolls));
    wiz.pool = wiz.rolled.map((r) => r.total);
    wiz.assign = [0, 1, 2, 3, 4, 5];
    wiz.dice = true;
    app.render();
  }, { class: 'primary' });
  const shown = wiz.rolled ? wiz.rolled.map((r) => h('div', { class: 'dice-line' }, renderDiceRow(r.rolls, r.dropped, { animate: wiz.dice }), h('strong', {}, ` = ${r.total}`))) : [];
  wiz.dice = false;
  return [h('p', {}, t('creacion.tirada_texto')), roll, ...shown, ...(wiz.rolled ? poolRows(app, wiz) : [])];
}

function bonusPanel(app, wiz, data) {
  const bg = data.backgrounds[wiz.draft.backgroundId];
  const info = describeChoices('abilities', wiz.draft).backgroundBonus;
  if (!bg || !info) return null;
  const bonus = (wiz.draft.backgroundBonus ??= { ...info.default });
  const chips = (field, label, other) => h('div', { class: 'chips' }, h('span', { class: 'chip-label' }, label),
    info.options.map((a) => button(t(`ability.short.${a}`), () => {
      bonus[field] = a;
      if (bonus[other] === a) bonus[other] = info.options.find((x) => x !== a);
      delete bonus.all;
      app.render();
    }, { class: `chip${bonus[field] === a && !bonus.all ? ' selected' : ''}`, 'aria-pressed': bonus[field] === a && !bonus.all ? 'true' : 'false' })));
  return h('div', { class: 'bonus' }, h('h3', {}, t('creacion.bonificacion_trasfondo')), chips('plus2', '+2', 'plus1'), chips('plus1', '+1', 'plus2'));
}

function stepAbilities(app, wiz) {
  const data = getData();
  const method = wiz.draft.abilityMethod;
  const methods = ['pointbuy', 'standard', 'roll'].map((m) => button(t(`creacion.metodo_${m}`), () => { setMethod(wiz, m); app.render(); },
    { class: `chip${method === m ? ' selected' : ''}`, 'aria-pressed': method === m ? 'true' : 'false' }));
  const body = method === 'pointbuy' ? pointBuyRows(app, wiz) : method === 'standard' ? poolRows(app, wiz) : rollPanel(app, wiz);
  const bonusNode = bonusPanel(app, wiz, data);
  wiz.draft.abilityScores = currentScores(wiz);
  const { scores, final } = abilityTable(wiz, data);
  const summary = method === 'roll' && !wiz.rolled ? null : h('div', { class: 'ability-summary' }, ABILITIES.map((a) => h('div', { class: 'ab-chip' },
    h('span', {}, t(`ability.short.${a}`)), h('strong', {}, final[a] ?? scores[a]), h('span', { class: 'mod' }, signed(abilityModifier(final[a] ?? scores[a]))))));
  return h('div', { class: 'step-body' }, h('div', { class: 'chips' }, methods), ...body, bonusNode, summary);
}

function stepSkills(app, wiz) {
  const info = describeChoices('skills', wiz.draft);
  const picked = wiz.draft.skillChoices;
  const fixed = info.fixed.map((s) => getData().skills[s].name).join(', ');
  return h('div', { class: 'step-body' },
    h('p', {}, t('creacion.habilidades_texto', { count: info.count, picked: picked.length })),
    fixed ? h('p', { class: 'meta' }, `${t('creacion.del_trasfondo')}: ${fixed}`) : null,
    h('div', { class: 'choices' }, info.options.map((o) => {
      const on = picked.includes(o.id);
      return optionCard({ name: o.name, description: t(`ability.${o.ability}`) }, on, () => {
        if (on) wiz.draft.skillChoices = picked.filter((s) => s !== o.id);
        else if (picked.length < info.count) picked.push(o.id);
        app.render();
      });
    })));
}

function stepEquipment(app, wiz) {
  const info = describeChoices('equipment', wiz.draft);
  return h('div', { class: 'step-body choices' }, info.options.map((o) => {
    const names = o.items.map((i) => `${i.qty > 1 ? `${i.qty} × ` : ''}${getData().items[i.id]?.name ?? i.id}`).join(', ');
    return optionCard({ name: t(`creacion.equipo_${o.id}`), description: names ? `${names} · ${o.gp} ${t('money.gp')}` : `${o.gp} ${t('money.gp')}` },
      wiz.draft.equipmentChoice === o.id, () => { wiz.draft.equipmentChoice = o.id; app.render(); });
  }));
}

function stepCompanion(app, wiz, manifest) {
  const info = describeChoices('companion', wiz.draft);
  const none = optionCard({ name: t('creacion.sin_companero'), description: '' }, wiz.draft.companionId === null, () => { wiz.draft.companionId = null; app.render(); });
  const cards = info.options.map((o) => {
    const def = getData().companions[o.id];
    const kind = o.kind === 'animal' ? t('creacion.animal') : t('creacion.persona');
    const card = optionCard({ name: o.name, description: o.description }, wiz.draft.companionId === o.id, () => { wiz.draft.companionId = o.id; app.render(); }, h('span', { class: 'meta' }, kind));
    return h('div', { class: 'card-row' }, portraitNode({ ...def, portraitKind: def.animal ? 'animal' : 'humanoid' }, manifest, { cls: 'small' }), card);
  });
  return h('div', { class: 'step-body choices' }, none, ...cards);
}

function previewEntity(wiz) {
  return { id: 'preview', name: wiz.draft.name, appearance: wiz.draft.appearance, speciesId: wiz.draft.speciesId, classId: wiz.draft.classId };
}

function ensureAppearance(wiz) {
  wiz.seedN ??= 1;
  wiz.draft.appearance ??= randomAppearance(`${wiz.draft.name}-${wiz.draft.classId}-${wiz.seedN}`, wiz.draft.speciesId);
}

function stepAppearance(app, wiz) {
  ensureAppearance(wiz);
  const a = wiz.draft.appearance;
  const fields = Object.keys(APPEARANCE_OPTIONS).map((field) => {
    const list = APPEARANCE_OPTIONS[field];
    const idx = list.findIndex((o) => o.id === a[field]);
    const move = (d) => { a[field] = list[(idx + d + list.length) % list.length].id; app.render(); };
    return h('div', { class: 'field-row' },
      h('span', { class: 'field-name' }, t(`apariencia.campo.${field}`)),
      button('‹', () => move(-1), { class: 'step-btn', 'aria-label': `${t('ui.anterior')} ${t(`apariencia.campo.${field}`)}` }),
      h('strong', { class: 'field-value' }, t(list[idx].label)),
      button('›', () => move(1), { class: 'step-btn', 'aria-label': `${t('ui.siguiente')} ${t(`apariencia.campo.${field}`)}` }));
  });
  return h('div', { class: 'step-body' },
    portraitNode(previewEntity(wiz), app.manifest, { cls: 'large' }),
    button(t('ui.aleatorio'), () => {
      wiz.seedN += 1;
      wiz.draft.appearance = randomAppearance(`${wiz.draft.name}-${wiz.draft.classId}-${wiz.seedN}`, wiz.draft.speciesId);
      app.render();
    }, { class: 'primary' }),
    ...fields);
}

function fullDraft(wiz) {
  const d = { ...wiz.draft, abilityScores: currentScores(wiz), name: wiz.draft.name.trim() };
  if (!d.backgroundBonus) {
    const info = describeChoices('abilities', d).backgroundBonus;
    if (info) d.backgroundBonus = { ...info.default };
  }
  return d;
}

function stepConfirm(app, wiz) {
  const data = getData();
  const d = fullDraft(wiz);
  const errors = validateCharacterDraft(d);
  const { final } = abilityTable(wiz, data);
  const lines = [
    [t('creacion.especie'), data.species[d.speciesId]?.name], [t('creacion.clase'), data.classes[d.classId]?.name],
    [t('creacion.trasfondo'), data.backgrounds[d.backgroundId]?.name],
    [t('creacion.companero'), d.companionId ? data.companions[d.companionId].name : t('creacion.sin_companero')],
    [t('creacion.caracteristicas'), ABILITIES.map((a) => `${t(`ability.short.${a}`)} ${final[a]}`).join(' · ')],
  ];
  return h('div', { class: 'step-body' },
    portraitNode(previewEntity(wiz), app.manifest, { cls: 'large' }),
    h('h3', {}, d.name),
    ...lines.map(([k, v]) => h('p', { class: 'summary-line' }, h('strong', {}, `${k}: `), v ?? '')),
    errors.length ? h('div', { class: 'notice', role: 'alert' }, errors.map((e) => t(`error.${e}`)).join(' ')) : null,
    button(t('ui.confirmar'), () => {
      try {
        const character = createCharacter(d);
        app.ui = {};
        app.startNew(character);
      } catch (e) {
        wiz.error = e.codes ? e.codes.map((c) => t(`error.${c}`)).join(' ') : e.message;
        app.render();
      }
    }, { class: 'primary', disabled: errors.length > 0 }));
}

export function renderCreation(app) {
  const wiz = (app.ui.wiz ??= newWizard());
  const stepId = CREATION_STEPS[wiz.step];
  let body;
  switch (stepId) {
    case 'name': body = stepName(app, wiz); break;
    case 'species': body = stepChoice(app, wiz, 'species', 'speciesId', describeChoices('species').options); break;
    case 'class': body = stepChoice(app, wiz, 'class', 'classId', describeChoices('class').options); break;
    case 'background': body = stepChoice(app, wiz, 'background', 'backgroundId', describeChoices('background').options); break;
    case 'abilities': body = stepAbilities(app, wiz); break;
    case 'skills': body = stepSkills(app, wiz); break;
    case 'equipment': body = stepEquipment(app, wiz); break;
    case 'companion': body = stepCompanion(app, wiz, app.manifest); break;
    case 'appearance': body = stepAppearance(app, wiz); break;
    default: body = stepConfirm(app, wiz);
  }
  const err = stepError(wiz);
  const last = wiz.step === CREATION_STEPS.length - 1;
  return h('div', { class: 'screen creation' },
    h('header', { class: 'screen-head' },
      h('h1', {}, t(STEP_TITLES[stepId])),
      h('p', { class: 'meta' }, t('creacion.paso', { n: wiz.step + 1, total: CREATION_STEPS.length }))),
    wiz.error ? h('div', { class: 'notice', role: 'alert' }, wiz.error) : null,
    body,
    h('footer', { class: 'wizard-nav' },
      button(wiz.step === 0 ? t('ui.cancelar') : t('ui.anterior'), () => {
        wiz.error = null;
        if (wiz.step === 0) app.go('title');
        else { wiz.step -= 1; app.render(); }
      }),
      last ? null : button(t('ui.siguiente'), () => {
        if (stepError(wiz)) { wiz.error = t(`error.${stepError(wiz)}`); app.render(); return; }
        wiz.error = null;
        wiz.step += 1;
        app.render();
      }, { class: 'primary', disabled: !!err && stepId !== 'name' })));
}

