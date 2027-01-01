# Guía de contenido

Todo el mundo del juego está en `data/world/*.json`. No hace falta programar para añadir personajes, diálogos o misiones. Después de cada cambio ejecuta:

```
node scripts/validate-data.mjs
```

El validador lista, en español, cualquier referencia rota (lugar, PNJ, objeto, enemigo, nodo de diálogo, bandera que nadie asigna, retrato inexistente, clave de i18n ausente).

## Añadir un PNJ con su descripción e imagen

1. Añade una entrada en `data/world/npcs.json`:

   ```json
   {
     "id": "marga", "name": "Marga Piedra", "role": "Pastora", "speciesId": "human",
     "description": "Tu texto libre: cómo es, cómo habla, qué esconde.",
     "appearance": {"skin": "tan", "hair": "braid", "hairColor": "gray", "eyes": "green", "accessory": "hood", "build": "stocky", "beard": "none", "scar": "none"},
     "portraitSeed": "marga-piedra", "portrait": null, "dialogue": "marga_raiz"
   }
   ```

   Los valores permitidos de `appearance` están en `APPEARANCE_SCHEMA` (`src/engine/character.js`). La `description` es tu texto: el juego lo muestra tal cual.

2. Colócala en un lugar: añade `"marga"` a la lista `npcs` de la ubicación en `data/world/locations.json`. Para que solo aparezca con una condición, usa un objeto: `{"id": "marga", "requires": [{"type": "hasFlag", "flag": "puente_reparado"}]}`.

3. Crea su diálogo raíz (`marga_raiz`) en `data/world/dialogues.json` (ver más abajo).

### Usar tu propia imagen

1. Copia la imagen (PNG, JPG o WebP, cuadrada, unos 256 px o más) en `assets/portraits/`, por ejemplo `assets/portraits/marga.png`.
2. Regístrala en `assets/portraits/index.json`:

   ```json
   {"images": ["marga.png"]}
   ```

3. En el PNJ pon `"portrait": "marga.png"`.

Si `portrait` es `null`, o el archivo no existe, la interfaz dibujará un retrato generado a partir de `portraitSeed` y `appearance`. El validador falla si `portrait` apunta a un archivo que no está en `assets/portraits/`.

## Escribir un diálogo

Un diálogo es un grafo de nodos en `data/world/dialogues.json`:

```json
{
  "id": "marga_raiz",
  "text": "«Hola, {jugador}. Las ovejas están nerviosas.»",
  "branches": [
    {"requires": [{"type": "questStatus", "quest": "ovejas", "status": "completed"}], "next": "marga_gracias"}
  ],
  "onEnter": [],
  "choices": [
    {"text": "¿Puedo ayudar?", "effects": [{"type": "startQuest", "id": "ovejas"}], "next": "marga_encargo"},
    {"text": "Conviénceme.", "check": {"skill": "persuasion", "dc": 12,
      "success": {"effects": [{"type": "giveGold", "sp": 5}], "next": "marga_encargo", "text": "Marga sonríe."},
      "failure": {"next": "marga_raiz", "text": "Marga frunce el ceño."}}},
    {"text": "Adiós."}
  ]
}
```

- `{jugador}` se sustituye por el nombre del personaje.
- `branches` redirige al entrar: se usa la primera rama cuyos `requires` se cumplan. Sirve para que un PNJ diga cosas distintas según el estado de las misiones.
- Una opción sin `next` termina la conversación.
- `requires` en una opción la oculta mientras no se cumpla.
- `check` hace una prueba de habilidad (d20 + mod + competencia contra la CD). Las habilidades son las de `data/srd/skills.json` (`persuasion`, `stealth`, `athletics`...) o una característica (`str`, `dex`...).

## Escribir una misión

En `data/world/quests.json`:

```json
{
  "id": "ovejas", "title": "Las Ovejas Nerviosas", "type": "side",
  "description": "Marga cree que algo asusta a su rebaño.",
  "stages": [
    {"objective": "Busca huellas en el camino del bosque.", "complete": [{"type": "hasFlag", "flag": "huellas_vistas"}]},
    {"objective": "Cuéntaselo a Marga.", "complete": [{"type": "hasFlag", "flag": "marga_informada"}]}
  ],
  "rewards": {"xp": 150, "gp": 5, "items": [{"id": "pocion_curacion"}]}
}
```

- `type` es `main` o `side`.
- Cada etapa avanza sola cuando se cumple `complete`. Cualquier diálogo, punto de interés o combate puede activar esa condición con `setFlag`, así que una misma etapa admite varias rutas.
- Al pasar de la última etapa, la misión se completa y se entregan las `rewards`.
- Una bandera usada en un requisito debe asignarse con `setFlag` en algún sitio: el validador lo comprueba.

## Lugares, puntos de interés y tiendas

En `data/world/locations.json` cada lugar tiene `description`, `exits`, `npcs`, `points`, `shop`, `encounter` y `restAllowed` (con `restCost` en cobre). Una salida con `requires` queda bloqueada hasta cumplirlo (con `"hidden": true` ni se muestra). Un punto de interés puede tener `effects` directos o un `check` con `success` y `failure`.

- Un `check` se puede repetir hasta acertar, salvo que lleve `"retry": false`: entonces el primer intento es definitivo y el punto queda hecho. Usa `retry: false` en las pruebas que abren una ruta de la misión y deja siempre otra vía (como el diálogo con Gorm para la torre), para que un fallo no bloquee la partida.
- Las armaduras y escudos solo se equipan si la clase tiene competencia (`armorProf` en `classes.json`). `armor.json` no tiene requisitos de Fuerza ni desventaja de sigilo porque el prototipo no modela velocidad ni sigilo.
- Un `special` de enemigo o compañero con `"uses": null` se puede usar sin límite. Si no se indica `uses`, un enemigo lo usa una vez y un compañero sin límite.
- Derrota: si los PG del jugador llegan a 0 termina la partida (no hay salvaciones contra la muerte ni `onDefeat`). La partida no se autoguarda durante un combate, así que «Cargar autoguardado» vuelve a un punto anterior a la pelea. Un compañero caído queda con 1 PG tras una victoria, pero sigue a 0 PG si el grupo huye.

## Objetos, enemigos y compañeros

- Objetos: `data/world/items.json`. Un objeto con `"base": "longsword"` hereda las estadísticas de un arma o armadura del SRD y puede añadir `"bonus": 1`. Los consumibles llevan `effects` como `{"type": "heal", "dice": "2d4+2"}`.
- Enemigos: `data/world/enemies.json` (PG, CA, ataque, `special` opcional, XP, oro en cobre y `loot`).
- Compañeros: `data/world/companions.json`.
- Textos de la interfaz y de los eventos: `data/i18n/es.json`.
