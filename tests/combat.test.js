import test from 'node:test';
import assert from 'node:assert/strict';
import { useData } from './helpers/data.js';
import { makeState, makeCharacter, fakeRng } from './helpers/chars.js';
import { createRng } from '../src/engine/rng.js';
import {
  startCombat, performAction, getAvailableActions, isPlayerTurn, currentActor, getCombatant,
} from '../src/engine/combat.js';
import { combatStep, resolveCombat, applyEffects } from '../src/engine/effects.js';
import { getAttackProfile, addItem, getCount } from '../src/engine/inventory.js';

const data = useData();

/** Combate con el turno del jugador garantizado y sin compañero (salvo que se pida). */
function duel(enemyIds = ['trasgo'], { companion = false, seed = 5, classId = 'fighter' } = {}) {
  const state = makeState(classId, { companionId: companion ? 'lobo' : undefined });
  if (!companion) state.companion = null;
  const combat = startCombat(state, enemyIds, createRng(seed));
  combat.turnIndex = combat.order.indexOf('player');
  combat.log = [];
  return { state, combat };
}

const isRoll = (e) => e.type !== 'event';

test('startCombat construye {round, order, combatants, log, status}', () => {
  const state = makeState('fighter');
  const combat = startCombat(state, ['trasgo', 'trasgo', 'bandido'], createRng(3));
  assert.equal(combat.status, 'active');
  assert.equal(combat.round >= 1, true);
  assert.equal(combat.combatants.length, 5);
  assert.equal(combat.order.length, 5);
  assert.ok(combat.combatants.find((c) => c.id === 'companion'));
  assert.deepEqual(combat.combatants.filter((c) => c.side === 'enemy').map((c) => c.name), ['Trasgo de las brumas 1', 'Trasgo de las brumas 2', 'Bandido del camino']);
  assert.ok(Array.isArray(combat.log));
  assert.throws(() => startCombat(state, ['dragon'], createRng(1)));
  JSON.parse(JSON.stringify(combat));
});

test('la iniciativa ordena de mayor a menor y se registra como tirada', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const combat = startCombat(makeState('fighter'), ['trasgo', 'lobo_gris', 'bandido'], createRng(seed));
    const inits = combat.order.map((id) => getCombatant(combat, id).initiative);
    for (let i = 1; i < inits.length; i++) assert.ok(inits[i - 1] >= inits[i], `semilla ${seed}: ${inits}`);
    const entries = combat.log.filter((e) => e.type === 'initiative');
    assert.equal(entries.length, combat.combatants.length);
    for (const e of entries) assert.equal(e.total, e.rolls[0] + e.modifier);
  }
});

test('si un enemigo gana la iniciativa actúa antes de que llegue el turno del jugador', () => {
  let found = false;
  for (let seed = 1; seed < 200 && !found; seed++) {
    const combat = startCombat(makeState('fighter'), ['trasgo'], createRng(seed));
    if (combat.order[0] !== 'player' && combat.status === 'active') {
      found = true;
      assert.ok(combat.log.some((e) => e.type === 'attack' && e.actor.startsWith('trasgo')));
      assert.ok(isPlayerTurn(combat));
    }
  }
  assert.ok(found);
});

test('el ataque impacta si d20 + bonificador >= CA', () => {
  const { combat } = duel();
  const foe = combat.combatants.find((c) => c.side === 'enemy');
  const bonus = getAttackProfile(combat.character).attackBonus;
  foe.ac = 15;
  foe.hp = foe.maxHp = 100;
  const hit = performAction(combat, { type: 'attack', targetId: foe.id }, fakeRng([15 - bonus]));
  const e = hit.entries.find((x) => x.type === 'attack');
  assert.equal(e.total, 15);
  assert.equal(e.hit, true);
  const miss = performAction(combat, { type: 'attack', targetId: foe.id }, fakeRng([14 - bonus]));
  const m = miss.entries.find((x) => x.type === 'attack');
  assert.equal(m.total, 14);
  assert.equal(m.hit, false);
  assert.equal(m.damage, 0);
  assert.ok(!miss.entries.some((x) => x.type === 'damage' && x.actor === 'player'));
});

test('un 20 natural es crítico y duplica los dados de daño', () => {
  const { combat } = duel();
  const foe = combat.combatants.find((c) => c.side === 'enemy');
  foe.ac = 30;
  foe.hp = foe.maxHp = 100;
  const profile = getAttackProfile(combat.character); // espadón 2d6
  const r = performAction(combat, { type: 'attack', targetId: foe.id }, fakeRng([20, 6, 5, 4, 3]));
  const atk = r.entries.find((x) => x.type === 'attack');
  const dmg = r.entries.find((x) => x.type === 'damage' && x.actor === 'player');
  assert.equal(atk.hit, true);
  assert.equal(atk.crit, true);
  assert.equal(dmg.rolls.length, 4);
  assert.deepEqual(dmg.rolls, [6, 5, 4, 3]);
  assert.equal(dmg.total, 18 + (dmg.modifier));
  assert.equal(dmg.modifier, Number(/\+(\d+)$/.exec(profile.damage)[1]));
  assert.equal(getCombatant(r.combat, foe.id).hp, 100 - dmg.total);
});

test('un 1 natural siempre falla aunque la CA sea baja', () => {
  const { combat } = duel();
  const foe = combat.combatants.find((c) => c.side === 'enemy');
  foe.ac = 1;
  foe.hp = foe.maxHp = 100;
  const r = performAction(combat, { type: 'attack', targetId: foe.id }, fakeRng([1]));
  const atk = r.entries.find((x) => x.type === 'attack');
  assert.equal(atk.natural, 1);
  assert.equal(atk.hit, false);
  assert.equal(atk.crit, false);
  assert.equal(getCombatant(r.combat, foe.id).hp, 100);
});

test('un 20 natural impacta aunque la CA sea altísima', () => {
  const { combat } = duel();
  const foe = combat.combatants.find((c) => c.side === 'enemy');
  foe.ac = 40;
  foe.hp = foe.maxHp = 100;
  const atk = performAction(combat, { type: 'attack', targetId: foe.id }, fakeRng([20])).entries.find((x) => x.type === 'attack');
  assert.equal(atk.hit, true);
});

test('defender impone desventaja a los ataques contra ti', () => {
  const { combat } = duel(['bandido']);
  const r = performAction(combat, { type: 'defend' }, createRng(9));
  const attacks = r.entries.filter((e) => e.type === 'attack' && e.target === 'player');
  assert.ok(attacks.length >= 1);
  for (const a of attacks) {
    assert.equal(a.mode, 'disadvantage');
    assert.equal(a.rolls.length, 2);
  }
  assert.ok(r.events.some((e) => e.key === 'combate.defiende'));
});

test('cada tirada de combate registra rolls, modifier y total', () => {
  let state = makeState('fighter');
  state = applyEffects(state, [{ type: 'startCombat', enemies: ['trasgo', 'bandido', 'lobo_gris'] }]).state;
  const all = [...state.combat.log];
  for (let i = 0; i < 100 && state.combat; i++) {
    const r = combatStep(state, { type: 'attack' });
    assert.equal(r.error, null);
    all.push(...r.entries);
    state = r.state;
  }
  assert.ok(all.length > 5);
  for (const e of all.filter(isRoll)) {
    assert.ok(Array.isArray(e.rolls) && e.rolls.length >= 1, `rolls en ${e.type}`);
    assert.equal(typeof e.modifier, 'number', `modifier en ${e.type}`);
    assert.equal(typeof e.total, 'number', `total en ${e.type}`);
    assert.equal(typeof e.label, 'string');
    const base = e.natural !== undefined ? e.natural : e.rolls.reduce((a, b) => a + b, 0);
    assert.equal(e.total, base + e.modifier, `total coherente en ${e.type}`);
  }
});

test('victoria: reparte XP, oro y botín al resolver el combate', () => {
  let state = makeState('fighter');
  state.companion = null;
  state = applyEffects(state, [{ type: 'startCombat', enemies: ['bandido'] }]).state;
  state.combat.turnIndex = state.combat.order.indexOf('player');
  const foe = state.combat.combatants.find((c) => c.side === 'enemy');
  foe.hp = 1;
  const cp0 = state.player.cp;
  const r = combatStep(state, { type: 'attack', targetId: foe.id }, { rng: fakeRng([20, 6, 6, 1]) });
  assert.equal(r.over, true);
  assert.equal(r.combat.status, 'victory');
  assert.equal(r.combat.rewards.xp, 25);
  assert.equal(r.state.combat, null);
  assert.equal(r.state.player.xp, 25);
  assert.equal(r.state.player.cp, cp0 + 120);
  assert.ok(r.events.some((e) => e.key === 'combate.victoria'));
  assert.ok(r.events.some((e) => e.key === 'evento.xp_ganado'));
});

test('victoria sobre un jefe aplica onVictory y el botín sale del RNG', () => {
  const { state, combat } = duel(['trasgo']);
  combat.onVictory = [{ type: 'setFlag', flag: 'prueba' }];
  combat.turnIndex = combat.order.indexOf('player');
  const foe = combat.combatants.find((c) => c.side === 'enemy');
  foe.hp = 1;
  const r = performAction(combat, { type: 'attack', targetId: foe.id }, fakeRng([20, 1, 1, 1, 1, 1]));
  assert.equal(r.combat.status, 'victory');
  assert.deepEqual(r.combat.rewards.items, [{ id: 'pocion_curacion', qty: 1 }].slice(0, r.combat.rewards.items.length));
  const resolved = resolveCombat({ ...state, combat: r.combat });
  assert.equal(resolved.state.flags.prueba, true);
});

test('derrota: el jugador a 0 PG termina el combate', () => {
  const { state, combat } = duel(['morvan'], { seed: 2 });
  combat.character.hp = 1;
  getCombatant(combat, 'player').hp = 1;
  combat.turnIndex = combat.order.indexOf('player');
  let c = combat;
  for (let i = 0; i < 60 && c.status === 'active'; i++) {
    c = performAction(c, { type: 'defend' }, createRng(100 + i)).combat;
  }
  assert.equal(c.status, 'defeat');
  assert.equal(getCombatant(c, 'player').hp, 0);
  assert.equal(performAction(c, { type: 'attack' }, createRng(1)).error, 'combate_terminado');
  const resolved = resolveCombat({ ...state, combat: c });
  assert.equal(resolved.state.defeated, true);
  assert.equal(resolved.state.player.hp, 0);
  assert.equal(resolved.state.combat, null);
});

test('huir: con RNG semillado hay semillas de éxito y de fracaso', () => {
  const outcomes = { fled: null, failed: null };
  for (let seed = 1; seed <= 300 && !(outcomes.fled && outcomes.failed); seed++) {
    const { combat } = duel(['trasgo', 'bandido'], { seed });
    if (combat.status !== 'active' || !isPlayerTurn(combat)) continue;
    const r = performAction(combat, { type: 'flee' }, createRng(seed + 1000));
    const check = r.entries.find((e) => e.type === 'flee');
    assert.equal(check.dc, 12, '10 + enemigos vivos');
    assert.ok(check.rolls.length === 1 && typeof check.modifier === 'number');
    if (r.combat.status === 'fled') {
      assert.equal(check.success, true);
      outcomes.fled = r;
    } else {
      assert.equal(check.success, false);
      assert.ok(['active', 'defeat'].includes(r.combat.status), 'fallar no termina la huida con éxito');
      assert.ok(r.events.some((e) => e.key === 'combate.huida_fallida'));
      outcomes.failed = r;
    }
  }
  assert.ok(outcomes.fled, 'algún intento de huida tiene éxito');
  assert.ok(outcomes.failed, 'algún intento de huida falla');
});

test('no se puede huir de combates marcados sin huida', () => {
  const state = makeState('fighter');
  const combat = startCombat(state, ['trasgo'], createRng(1), { canFlee: false });
  combat.turnIndex = combat.order.indexOf('player');
  assert.equal(performAction(combat, { type: 'flee' }, createRng(1)).error, 'no_huir');
  assert.equal(getAvailableActions(combat, 'player').find((a) => a.type === 'flee').enabled, false);
});

test('el compañero actúa automáticamente con la misma IA', () => {
  let acted = false;
  for (let seed = 1; seed < 20 && !acted; seed++) {
    const { combat } = duel(['trasgo', 'bandido'], { companion: true, seed });
    if (combat.status !== 'active') continue;
    const r = performAction(combat, { type: 'defend' }, createRng(seed));
    acted = r.entries.some((e) => e.actor === 'companion' && e.type === 'attack');
  }
  assert.ok(acted);
});

test('la IA enemiga ataca al objetivo con menos PG y usa su movimiento especial', () => {
  const state = makeState('fighter');
  const combat = startCombat(state, ['morvan'], createRng(4));
  combat.turnIndex = combat.order.indexOf('player');
  getCombatant(combat, 'companion').hp = 2;
  const r = performAction(combat, { type: 'defend' }, createRng(11));
  const morvanAttacks = r.entries.filter((e) => e.type === 'attack' && e.actor === 'morvan_1');
  assert.ok(morvanAttacks.length >= 1);
  assert.equal(morvanAttacks[0].target, 'companion', 'el compañero tiene menos PG');
  assert.equal(morvanAttacks[0].label.includes('Golpe doble'), true, 'usa el especial mientras le queden usos');
});

test('el compañero cae inconsciente sin salir del juego', () => {
  const { state, combat } = duel(['bandido'], { companion: true });
  const comp = getCombatant(combat, 'companion');
  comp.hp = 0;
  comp.down = true;
  state.companion.hp = 0;
  combat.turnIndex = combat.order.indexOf('player');
  const foe = combat.combatants.find((c) => c.side === 'enemy');
  foe.hp = 1;
  const r = combatStep({ ...state, combat }, { type: 'attack', targetId: foe.id }, { rng: fakeRng([20, 6, 6]) });
  assert.equal(r.combat.status, 'victory');
  assert.ok(r.state.companion, 'el compañero sigue en la partida');
  assert.equal(r.state.companion.hp, 1, 'se levanta con 1 PG tras la victoria');
});

test('habilidades: conjuro ofensivo consume usos y cura respeta el máximo', () => {
  const { combat } = duel(['trasgo'], { classId: 'wizard' });
  const actions = getAvailableActions(combat, 'player');
  assert.ok(actions.find((a) => a.type === 'ability' && a.abilityId === 'dardo_magico').usesLeft === 2);
  const foe = combat.combatants.find((c) => c.side === 'enemy');
  foe.hp = foe.maxHp = 100;
  const r = performAction(combat, { type: 'ability', abilityId: 'dardo_magico', targetId: foe.id }, fakeRng([1, 1, 1]));
  const dmg = r.entries.find((e) => e.type === 'damage' && e.actor === 'player');
  assert.equal(dmg.autoHit, true);
  assert.equal(dmg.total, 3 + 3);
  assert.equal(r.combat.character.abilities.find((a) => a.id === 'dardo_magico').uses, 1);
  assert.equal(performAction(r.combat, { type: 'ability', abilityId: 'no_existe' }, fakeRng()).error, 'habilidad_desconocida');
  // Sin usos
  const drained = structuredClone(combat);
  drained.character.abilities.find((a) => a.id === 'dardo_magico').uses = 0;
  assert.equal(performAction(drained, { type: 'ability', abilityId: 'dardo_magico', targetId: foe.id }, fakeRng()).error, 'sin_usos');
});

test('habilidades de sanación y de furia', () => {
  const cle = duel(['trasgo'], { classId: 'cleric' });
  cle.combat.character.hp = 1;
  getCombatant(cle.combat, 'player').hp = 1;
  const heal = performAction(cle.combat, { type: 'ability', abilityId: 'curar_heridas', targetId: 'player' }, fakeRng([5]));
  const h = heal.entries.find((e) => e.type === 'heal');
  assert.equal(h.rolls[0], 5);
  assert.equal(getCombatant(heal.combat, 'player').hp, Math.min(getCombatant(heal.combat, 'player').maxHp, 1 + h.total));
  const bar = duel(['trasgo'], { classId: 'barbarian' });
  const rage = performAction(bar.combat, { type: 'ability', abilityId: 'furia' }, fakeRng([1]));
  assert.ok(getCombatant(rage.combat, 'player').statuses.some((s) => s.id === 'furia'));
});

test('el pícaro exige arma sutil o a distancia para el ataque furtivo', () => {
  const { combat } = duel(['trasgo'], { classId: 'rogue' });
  combat.character.equipped.mainHand = 'shortsword';
  const ok = performAction(combat, { type: 'ability', abilityId: 'ataque_furtivo' }, fakeRng([20, 1, 1, 1, 1]));
  // Arma equipada: espada corta (sutil) -> válido
  assert.equal(ok.error, null);
  const bad = structuredClone(combat);
  bad.character.equipped.mainHand = null;
  assert.equal(performAction(bad, { type: 'ability', abilityId: 'ataque_furtivo' }, fakeRng()).error, 'arma_no_valida');
});

test('usar una poción en combate gasta el turno y cura', () => {
  const { combat } = duel(['trasgo']);
  combat.character = addItem(combat.character, 'pocion_curacion').character;
  combat.character.hp = 1;
  getCombatant(combat, 'player').hp = 1;
  const r = performAction(combat, { type: 'useItem', itemId: 'pocion_curacion' }, fakeRng([4, 4]));
  const heal = r.entries.find((e) => e.type === 'heal');
  assert.equal(heal.total, 10);
  assert.equal(getCount(r.combat.character, 'pocion_curacion'), 0);
  assert.equal(performAction(r.combat, { type: 'useItem', itemId: 'pocion_curacion' }, fakeRng()).error, 'no_tienes_objeto');
});

test('acciones inválidas no cambian el combate', () => {
  const { combat } = duel(['trasgo']);
  const before = JSON.stringify(combat);
  assert.equal(performAction(combat, { type: 'baila' }, createRng(1)).error, 'accion_invalida');
  assert.equal(performAction(combat, { type: 'attack', targetId: 'player' }, createRng(1)).error, 'objetivo_invalido');
  assert.equal(JSON.stringify(combat), before);
  const notTurn = structuredClone(combat);
  notTurn.turnIndex = notTurn.order.findIndex((id) => id !== 'player');
  assert.equal(performAction(notTurn, { type: 'attack' }, createRng(1)).error, 'no_es_tu_turno');
  assert.notEqual(currentActor(notTurn).id, 'player');
});

test('los datos de enemigos parten de estadísticas SRD y el combate completo es determinista', () => {
  assert.equal(data.enemies.trasgo.srdBase, 'Goblin');
  const run = () => {
    let s = makeState('fighter', {}, 77);
    s = applyEffects(s, [{ type: 'startCombat', enemies: ['trasgo', 'bandido'] }]).state;
    const log = [];
    for (let i = 0; i < 100 && s.combat; i++) {
      const r = combatStep(s, { type: 'attack' });
      log.push(...r.entries);
      s = r.state;
    }
    return { s, log };
  };
  assert.deepEqual(run(), run());
  assert.ok(makeCharacter('fighter'));
});

test('un especial con usos null (ilimitado) se usa siempre en la IA de enemigos', () => {
  const { combat: start } = duel(['trasgo']);
  let combat = structuredClone(start);
  const enemy = combat.combatants.find((c) => c.side === 'enemy');
  enemy.special = { name: 'Golpe bestial', toHit: 100, damage: '1d1', damageType: 'slashing' };
  enemy.specialUses = null;
  const names = [];
  for (let i = 0; i < 3; i++) {
    combat.turnIndex = combat.order.indexOf('player');
    const r = performAction(combat, { type: 'defend' }, createRng(9 + i));
    assert.equal(r.error, null);
    combat = r.combat;
    names.push(...r.entries.filter((e) => e.type === 'attack' && e.actor === enemy.id).map((e) => e.label));
    assert.equal(getCombatant(combat, enemy.id).specialUses, null, 'los usos ilimitados no se consumen');
  }
  assert.ok(names.length >= 2);
  assert.ok(names.every((n) => n.includes('Golpe bestial')), names.join('|'));
});

test('un especial con usos numéricos se agota', () => {
  const { combat: start } = duel(['trasgo']);
  let combat = structuredClone(start);
  const enemy = combat.combatants.find((c) => c.side === 'enemy');
  enemy.special = { name: 'Golpe bestial', toHit: 100, damage: '1d1', damageType: 'slashing' };
  enemy.specialUses = 1;
  for (let i = 0; i < 2; i++) {
    combat.turnIndex = combat.order.indexOf('player');
    combat = performAction(combat, { type: 'defend' }, createRng(4 + i)).combat;
  }
  assert.equal(getCombatant(combat, enemy.id).specialUses, 0);
});
