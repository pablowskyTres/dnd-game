# Arquitectura

## Principios

- **Motor puro.** `src/engine/` no usa el DOM, el almacenamiento del navegador, `Math.random` ni el reloj. Todo es determinista con un RNG semillado.
- **Estado JSON plano.** La partida es un único objeto sin clases ni funciones, así que guardar es `JSON.stringify`.
- **Funciones que devuelven estado nuevo.** Ninguna función pública modifica lo que recibe.
- **Mundo en datos.** Lugares, diálogos, misiones y enemigos son JSON con ids de texto. Los efectos y requisitos usan un vocabulario declarativo.
- **Datos inyectados.** El motor no lee archivos. Quien lo usa llama a `registerData(bundle)`: en el navegador con `loadData(fetchJson)` (`src/engine/data.js`) y en Node con `scripts/lib/node-data.mjs`.

## Mapa de módulos

| Módulo | Responsabilidad |
| --- | --- |
| `data.js` | Registro e índices de datos (`registerData`, `getData`, `loadData`, `translate`). |
| `rng.js` | Generador mulberry32 con `int`, `pick`, `getState` y `setState`. |
| `dice.js` | Notación `NdM+K`, `roll`, `rollD20` con ventaja y desventaja, críticos. |
| `rules.js` | Modificadores, competencia, compra de puntos, XP, `skillCheck`. |
| `character.js` | `createCharacter`, `validateCharacterDraft`, `describeChoices`, apariencia. |
| `inventory.js` | Objetos, equipo, CA, `getAttackProfile`, `useItem`. |
| `economy.js` | Dinero en cobre, `formatMoney`, compra y venta. |
| `leveling.js` | `awardXp`, `levelUp`, `applyAbilityImprovement`. |
| `companion.js` | Compañeros y `scaleCompanion`. |
| `combat.js` | Máquina de estados del combate. |
| `requirements.js` | Evaluación de requisitos. |
| `quests.js` | Estado de las misiones. |
| `effects.js` | Intérprete de efectos, `resolveCombat`, `combatStep`. |
| `world.js` | `newGame`, viajes, descanso, puntos de interés, tiendas. |
| `dialogue.js` | Grafo de diálogos. |
| `save.js` | Serialización, migraciones y ranuras con adaptador de almacenamiento. |

Dependencias (sin ciclos): `rules` < `inventory` < `economy`/`character`/`leveling` < `combat` < `quests`/`requirements` < `effects` < `world` < `dialogue`.

## Forma del estado

```
state = {
  version, rng, day,
  player: {name, classId, speciesId, backgroundId, level, xp, abilityScores, maxHp, hp, ac,
           proficiencyBonus, saveProficiencies, skillProficiencies,
           inventory: [{id, qty}], cp, equipped: {mainHand, offHand, armor},
           abilities: [{id, uses, maxUses}], features, resistances, darkvision,
           pendingChoices: [{type: 'asi', level}], companionId,
           appearance, portraitSeed, portrait},
  companion: {id, name, kind, level, hp, maxHp, ac, attack, special, specialUses, ...} | null,
  location, visited: [ids], flags: {clave: valor},
  quests: {id: {status: 'active'|'completed', stage}},
  dialogue: {npcId, nodeId} | null,
  combat: {round, turnIndex, order, combatants, log, status, rewards, character, ...} | null,
  defeated: false
}
```

El dinero se guarda como `player.cp` (cobre entero). 1 po = 10 pp = 100 pc.

## Flujo de una partida

1. La interfaz llama a `describeChoices(paso, borrador)` para cada paso del asistente y a `createCharacter(borrador)`.
2. `newGame(personaje, {seed})` crea el estado.
3. Las acciones (`travel`, `interact`, `rest`, `startDialogue`, `chooseOption`, `buyHere`, `combatStep`) devuelven `{state, events, entries, error}`. `events` son `{key, params}` que se traducen con `translate(key, params)`. `entries` son tiradas estructuradas para mostrar los dados.
4. `combatStep(state, acción)` ejecuta la acción del jugador y los turnos automáticos, y resuelve el combate cuando termina (recompensas y efectos `onVictory`, `onDefeat` u `onFlee`).
5. `createSaveManager(adaptador)` guarda y carga. El RNG va dentro del estado.

## Tiradas registradas

Toda tirada es una entrada `{type, label, expr, rolls, modifier, total, ...}`:

- `attack`: añade `natural`, `mode`, `ac`, `hit`, `crit`, `damage`.
- `damage`: `damageType`, `crit`, `damage` (aplicado tras resistencias).
- `heal`: `healed`.
- `initiative`, `check`, `flee`: `natural`, y `dc` y `success` en las pruebas.

## Vocabulario de efectos

| `type` | Campos | Resultado |
| --- | --- | --- |
| `setFlag` | `flag`, `value` (true) | Asigna una bandera. |
| `clearFlag` | `flag` | Borra una bandera. |
| `giveItem` | `id`, `qty` (1) | Añade al inventario. |
| `removeItem` | `id`, `qty` (1) | Quita del inventario (si hay). |
| `giveGold` | `gp`, `sp`, `cp` | Suma dinero. |
| `takeGold` | `gp`, `sp`, `cp` | Resta dinero (sin bajar de 0). |
| `giveXp` | `amount` | Suma XP y sube de nivel si toca. |
| `startQuest` | `id` | Inicia una misión. |
| `advanceQuest` | `id`, `stage` | Avanza a la siguiente etapa o a la indicada. |
| `completeQuest` | `id` | Completa y entrega recompensas. |
| `startCombat` | `enemies`, `onVictory`, `onDefeat`, `onFlee`, `canFlee` | Inicia un combate. |
| `moveTo` | `location` | Cambia de lugar. |
| `heal` | `amount` o `full`, `companion` | Cura al jugador (y al compañero). |
| `recruitCompanion` | `id` | Cambia de compañero. |
| `adjustCompanion` | `hp` | Suma o resta PG del compañero. |
| `if` | `requires`, `then`, `else` | Condicional (`abilityCheck` tira). |
| `say` | `text` | Evento de texto. |

## Vocabulario de requisitos

| `type` | Campos | Se cumple si |
| --- | --- | --- |
| `hasFlag` / `notFlag` | `flag` | La bandera existe (o no). |
| `hasItem` | `id`, `qty` (1) | Hay al menos `qty` unidades. |
| `minLevel` | `level` | El nivel es igual o mayor. |
| `questStage` | `quest`, `stage` | La misión está activa en esa etapa. |
| `questStatus` | `quest`, `status` | Estado `notStarted`, `active` o `completed`. |
| `hasGold` | `gp` o `cp` | Hay al menos esa cantidad. |
| `hasCompanion` | `id` (opcional) | Hay compañero (y es ese). |
| `abilityCheck` | `skill`, `dc` | Superas la prueba (solo tira en `if`; en listas de opciones se muestra la CD). |

Una lista de requisitos significa «todos».

## Cómo añadir cosas

- **Clase**: entrada en `data/srd/classes.json` con dado de golpe, salvaciones, competencias, habilidades, opciones de equipo, rasgos de los niveles 1 a 5 y `abilities`. Tipos de habilidad: `attack`, `weaponStrike`, `heal`, `buff`.
- **Objeto**: entrada en `data/world/items.json` (ver la guía de contenido). Las armas y armaduras nuevas del SRD van en `data/srd/`.
- **PNJ, diálogo, misión, enemigo, lugar**: ver [CONTENT-GUIDE.md](CONTENT-GUIDE.md).
- **Tipo de efecto o requisito nuevo**: añádelo en `effects.js` o `requirements.js`, incluye su nombre en `EFFECT_TYPES` o `REQUIREMENT_TYPES`, añade las claves de evento a `EVENT_KEYS` y sus textos a `data/i18n/es.json`. `scripts/lib/validate.mjs` también necesita conocerlo para comprobar referencias.

## Verificación

- `node --test tests/`: pruebas del motor, los datos y los scripts. En Node 24 `tests/index.js` reúne todos los `*.test.js` para que `node --test tests/` funcione.
- `node scripts/validate-data.mjs [--override dir]`: referencias cruzadas. `--override` sustituye archivos para probar datos rotos (`tests/fixtures/broken`).
- `node scripts/build-check.mjs`: importa todos los módulos de `src/` y valida los datos.
- `node scripts/simulate-playthrough.mjs`: partida completa con semilla fija.
