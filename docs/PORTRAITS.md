# Retratos

Cada personaje (jugador, compañero, PNJ y enemigo) tiene retrato. El juego usa, por orden:

1. Una imagen propia listada en `assets/portraits/index.json`.
2. Un proveedor asíncrono registrado (por ejemplo, un generador con IA, aún no incluido).
3. Un retrato SVG generado por el programa.

El código está en `src/portraits/provider.js` (elección) y `src/portraits/generator.js` (dibujo). Mostrarlo en pantalla es tarea de `src/ui/portrait.js`.

## Cómo se genera un retrato

`generatePortraitSvg(appearance, {kind, speciesId, classId, animal, size, label})` devuelve una cadena SVG con `viewBox="0 0 128 128"`. Es una función pura: el mismo `appearance` y las mismas opciones dan siempre exactamente el mismo SVG (no usa números aleatorios ni la fecha). Las capas, de atrás hacia delante:

1. Fondo, con el color de la clase oscurecido.
2. Rasgos de especie traseros (cuernos del tiefling) y pelo trasero (largo, trenza, coleta).
3. Hombros y ropa con el color de la clase, según la complexión, y un adorno de clase en el pecho (símbolo sagrado, estrella, hombreras, etc.).
4. Orejas (puntiagudas en elfos, tieflings y orcos), cabeza, cicatriz, ojos, cejas, nariz y boca.
5. Rasgos de especie delanteros: colmillos del orco, cejas pobladas del enano (que siempre lleva barba), nariz del gnomo, mejillas del mediano, escamas y hocico del dracónido (sin pelo), mandíbula y marcas del goliat. Gnomos y medianos se dibujan más pequeños.
6. Barba, pelo delantero y accesorio de cabeza (capucha, casco, diadema, sombrero puntiagudo, pendientes, bufanda).

Los animales (`wolf`, `hawk`, `mastiff`, `cat`) tienen una plantilla propia. Se eligen con `kind: 'animal'` y el campo `animal`.

Todo texto que se coloca en el SVG (la etiqueta `aria-label`) se escapa con `escapeXml`. Los valores de apariencia desconocidos se sustituyen por el primer valor permitido, así que un dato mal escrito nunca rompe el dibujo.

## El objeto `appearance`

Se define en `APPEARANCE_SCHEMA` (`src/engine/character.js`). Es un objeto JSON plano que se guarda en la partida (el SVG no se guarda):

| Campo | Valores |
| --- | --- |
| `skin` | `pale`, `fair`, `tan`, `brown`, `dark`, `deep` |
| `hair` | `short`, `long`, `bald`, `curly`, `braid`, `mohawk`, `ponytail` |
| `hairColor` | `black`, `brown`, `blonde`, `red`, `white`, `gray`, `blue` |
| `eyes` | `brown`, `blue`, `green`, `gray`, `amber`, `violet` |
| `accessory` | `none`, `hood`, `helmet`, `circlet`, `hat`, `earring`, `scarf` |
| `build` | `slim`, `average`, `stocky` |
| `beard` | `none`, `stubble`, `short`, `long` |
| `scar` | `none`, `cheek`, `eye` |

`randomAppearance(semilla, especie)` crea un aspecto determinista a partir de un texto o número. `APPEARANCE_OPTIONS` lista los valores con su clave de traducción (`apariencia.<campo>.<valor>` en `data/i18n/es.json`) y lo usa el paso «Apariencia» de la creación de personaje.

## PNJ y enemigos

En `data/world/npcs.json` cada PNJ puede llevar `speciesId`, `appearance`, `portraitSeed` y `portrait`. Los enemigos humanoides usan `appearance` y `portraitSeed`; los animales usan `animal`. Si un enemigo humanoide no tiene `appearance`, o aparece repetido en el mismo combate (trasgo 2, trasgo 3), el juego genera un aspecto con una semilla derivada del generador aleatorio de la partida y lo guarda en `state.portraits`. Así el retrato es el mismo después de guardar y cargar.

## Usar tus propias imágenes

1. Copia la imagen (PNG, JPG, WEBP o SVG, cuadrada, unos 256 x 256 px) en `assets/portraits/`.
2. Añade el nombre del archivo a `assets/portraits/index.json`:

   ```json
   { "images": ["ilda.png"] }
   ```

3. Escribe el mismo nombre en el campo `portrait` del PNJ en `data/world/npcs.json`.
4. Ejecuta `node scripts/validate-data.mjs`.
5. Si quieres que funcione sin conexión, añade la ruta a la lista `PRECACHE` de `sw.js` y sube la constante `VERSION`.

`resolvePortrait(entidad, manifiesto)` devuelve `{type: 'image', src}` solo si el archivo está en el manifiesto. Si el campo está vacío, el archivo no está listado o la ruta es sospechosa (`..`, rutas absolutas, otras extensiones), devuelve el SVG generado y no lanza ningún error.

## Enchufar un generador con IA más adelante

`src/portraits/provider.js` ofrece `registerProvider(nombre, funciónAsíncrona)`. Contrato:

```js
registerProvider('ia', async (entity, { manifest }) => {
  // entity: {id, name, appearance, speciesId, classId, animal, portraitSeed, portraitKind, ...}
  // Devuelve {type: 'image', src} o {type: 'svg', markup}, o null para pasar al siguiente proveedor.
  return { type: 'image', src: await pedirImagen(entity) };
});
```

- `resolvePortraitAsync(entity, manifest)` prueba primero la imagen del usuario, después los proveedores en el orden en que se registraron y, al final, el SVG generado.
- El resultado se guarda en una caché en memoria con clave `entity.id` (`getCachedPortrait`, `clearPortraitCache`). Para conservarlo entre sesiones habría que guardarlo en IndexedDB o en la partida; esa parte no está hecha.
- Si un proveedor falla o devuelve algo inválido, se ignora.
- Un resultado `type: 'svg'` se inserta en la página sin filtrar (`innerHTML`). Registra solo proveedores de confianza y escapa o sanea el marcado que venga de terceros. El generador incluido escapa sus datos.
- `portraitNode` (en `src/ui/portrait.js`) dibuja primero el retrato síncrono y lo sustituye cuando llega el del proveedor, si hay alguno registrado.

No hay ningún proveedor de IA incluido ni se hacen llamadas de red.

## Licencia del arte

El código del generador y todos los dibujos que produce son originales de este proyecto. No se ha copiado ni trazado arte de otros juegos. Las imágenes que añadas tú en `assets/portraits/` son responsabilidad tuya: usa solo imágenes cuyos derechos te pertenezcan o que tengan una licencia que permita incluirlas.
