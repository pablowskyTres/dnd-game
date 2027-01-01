# Retratos propios

Aquí puedes dejar tus propias imágenes para los personajes del juego. Si un PNJ no tiene imagen, el juego dibuja un retrato generado.

## Cómo añadir una imagen

1. Copia el archivo (PNG, JPG, WEBP o SVG, cuadrado y de unos 256 x 256 px) en esta carpeta, por ejemplo `ilda.png`.
2. Añade su nombre a la lista de `index.json`:

   ```json
   { "images": ["ilda.png"] }
   ```

3. En `data/world/npcs.json`, pon el mismo nombre en el campo `portrait` del PNJ:

   ```json
   { "id": "ilda", "portrait": "ilda.png" }
   ```

4. Ejecuta `node scripts/validate-data.mjs` para comprobar que los archivos existen.

Si el archivo no está en `index.json` (o no existe), el juego usa el retrato generado y no da error.

Los nombres no pueden contener `..`, barras invertidas ni rutas absolutas. Usa solo imágenes cuyos derechos te pertenezcan.
Más detalles en `docs/PORTRAITS.md`.
