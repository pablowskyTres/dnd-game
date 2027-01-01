# Empaquetado para Android

Estos pasos **no se han ejecutado** en el entorno de desarrollo, que no tiene red, navegador ni Android SDK. Están escritos a partir de la documentación de cada herramienta y hay que comprobarlos en tu equipo.

## Opción A: PWA instalable (sin Play Store)

Es la vía más sencilla y la que está preparada hoy.

1. Publica la carpeta del proyecto en un servidor con **HTTPS** (GitHub Pages, Netlify, Cloudflare Pages o tu propio servidor). Los service workers solo funcionan en HTTPS o en `localhost`.
2. Abre la dirección en Chrome para Android.
3. Menú de Chrome, «Instalar aplicación» o «Añadir a la pantalla de inicio».
4. La aplicación se abre en pantalla completa (`display: standalone`), con el icono de `assets/icons/icon.svg`, y funciona sin conexión después de la primera carga gracias a `sw.js`.

Para probar en local con el móvil en la misma red:

```
python3 -m http.server 8080
```

Abre `http://IP-DEL-ORDENADOR:8080` en el móvil. Sin HTTPS no se podrá instalar como PWA ni se activará el service worker, pero el juego funciona igual. Con Chrome de escritorio y depuración USB puedes reenviar el puerto (`chrome://inspect`, «Port forwarding») y abrir `http://localhost:8080` en el móvil, que sí cuenta como origen seguro.

Al cambiar cualquier archivo precacheado, sube la constante `VERSION` de `sw.js` para que los móviles descarguen la versión nueva. `node scripts/build-check.mjs` avisa si falta algún archivo en la lista `PRECACHE`.

## Opción B: Capacitor y Google Play

Capacitor envuelve la web en una aplicación Android nativa.

Requisitos: Node.js, Android Studio (con el SDK de Android) y un JDK compatible con la versión de Android Gradle Plugin que use Capacitor.

```
npm init -y
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init Brumaceda es.ejemplo.brumaceda --web-dir=www
```

Capacitor copia el contenido de `webDir` a la aplicación, y este proyecto no tiene carpeta de compilación. Crea `www/` copiando solo lo necesario:

```
mkdir -p www
cp -r index.html styles.css manifest.webmanifest sw.js src data assets www/
npx cap add android
npx cap sync android
npx cap open android
```

Desde Android Studio puedes ejecutar en un móvil o emulador y generar el paquete firmado (`Build > Generate Signed Bundle / APK`). Tras cada cambio en la web, repite la copia y `npx cap sync android`.

Cambia el identificador `es.ejemplo.brumaceda` por uno tuyo: no se puede modificar una vez publicada la aplicación.

### Requisitos de Google Play

- **Icono de 512 x 512 px** en PNG de 32 bits, hasta 1 MB. El proyecto solo incluye iconos SVG (`assets/icons/`), así que hay que exportar uno a PNG (por ejemplo con Inkscape o un editor de imágenes).
- **Gráfico de funciones** de 1024 x 500 px y al menos dos capturas de pantalla.
- **Formato de publicación**: Android App Bundle (`.aab`), firmado con tu clave de subida. Guarda esa clave en un lugar seguro.
- **API de destino**: Google Play exige un nivel de API reciente para apps nuevas. Comprueba el requisito vigente en la Consola de Play y actualiza `targetSdkVersion` en `android/variables.gradle`.
- **Política de privacidad**: hace falta una URL pública con la política, aunque la aplicación no recoja datos. El juego guarda las partidas solo en el dispositivo y no envía información a ningún servidor; dilo así en la política y en el formulario «Seguridad de los datos».
- **Clasificación de contenido** (cuestionario IARC): el juego incluye combate fantástico sin sangre explícita; responde con sinceridad.
- **Cuenta de desarrollador** de Google Play (pago único) y, para cuentas personales nuevas, el periodo de pruebas cerradas que exija Google en ese momento. Revisa las condiciones vigentes.
- **Atribución del SRD**: conserva la pantalla «Créditos» y `docs/ATTRIBUTION.md`; la licencia CC-BY-4.0 lo exige.

### Alternativa: Trusted Web Activity

Con [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap) (`npx @bubblewrap/cli init --manifest https://tu-dominio/manifest.webmanifest`) se genera una aplicación que abre tu PWA alojada en HTTPS, sin copiar los archivos. Exige un dominio propio y el archivo `.well-known/assetlinks.json`. El manifiesto actual necesita además iconos PNG (192 y 512 px), porque Bubblewrap no admite SVG.
