# Brumaceda: la luz apagada

Prototipo de RPG de texto por turnos, original y en español, basado en las reglas del SRD 5.2 de D&D (licencia CC-BY-4.0). Creas un personaje, eliges un compañero, recorres el Valle de Brumaceda en el orden que quieras, hablas con sus habitantes, haces pruebas de habilidad y combates tirando dados visibles.

Esta primera entrega contiene el **motor del juego**, los **datos** (reglas y mundo) y las **pruebas**. La interfaz y los retratos gráficos son la siguiente fase.

## Requisitos

- Node.js 20 o superior (se ha probado con Node 24).
- Nada más: el proyecto no tiene dependencias de npm. No hace falta `npm install`.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `node --test tests/` | Ejecuta todas las pruebas (`npm test` hace lo mismo). |
| `node scripts/validate-data.mjs` | Comprueba que todas las referencias de los datos se resuelven. |
| `node scripts/build-check.mjs` | Importa todos los módulos de `src/` y valida los datos. |
| `node scripts/simulate-playthrough.mjs` | Partida simulada con semilla fija y transcripción. |

## Alcance del prototipo

- 12 clases, 9 especies y 4 trasfondos del SRD 5.2, con creación por compra de puntos (27), conjunto estándar o 4d6 descartando el menor.
- Niveles 1 a 5 (XP 0, 300, 900, 2700, 6500), puntos de golpe por nivel, rasgos de clase y mejora de característica en el nivel 4.
- Combate por turnos con iniciativa, críticos, ventaja y desventaja, habilidades de clase con usos limitados y un compañero (tres personas y cuatro animales) que actúa solo.
- Mundo abierto de 6 lugares, 6 personajes con diálogos ramificados, una misión principal de 4 etapas («La Luz Apagada») y dos secundarias, todas completables por varias rutas y en cualquier orden.
- Inventario, equipo, tienda (venta al 50 %), dinero en cobre entero, descanso y guardado en ranuras.
- Los textos de la interfaz viven en `data/i18n/es.json` para poder añadir otros idiomas.

La magia se simplifica: cada clase tiene 2 o 3 habilidades de combate con usos por descanso, sin espacios de conjuro completos.

## Estructura

```
src/engine/     Lógica pura del juego (sin DOM, determinista con RNG semillado)
src/portraits/  Retratos (fase siguiente)
src/ui/         Pantallas (fase siguiente)
data/srd/       Reglas del SRD 5.2 en JSON
data/world/     Mundo editable: lugares, PNJ, diálogos, misiones, enemigos, objetos, compañeros
data/i18n/      Textos de la interfaz
assets/portraits/  Imágenes propias para los PNJ
scripts/        Validación, comprobación de módulos y simulación
tests/          Pruebas con node:test
docs/           Arquitectura, guía de contenido y atribución
```

Más detalle en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Para añadir tus propios PNJ, descripciones e imágenes, lee [docs/CONTENT-GUIDE.md](docs/CONTENT-GUIDE.md). Las licencias están en [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md).

## Por qué JavaScript sin dependencias

El entorno de desarrollo no tiene red ni el binario de Godot, así que un proyecto de Godot no se podría ejecutar ni probar. Un motor en JavaScript plano se verifica por completo con `node --test`. Un juego de texto con gráficos sencillos no necesita un motor de juegos. La interfaz será una PWA instalable en Android, y el motor no conoce la interfaz, de modo que una versión futura en Godot podría reutilizar los JSON sin cambios.

## Hoja de ruta

- Interfaz móvil (PWA) con retratos generados por el programa y soporte para imágenes propias.
- Espacios de conjuro completos y más niveles.
- Más regiones, misiones y compañeros.
- Retratos generados con IA mediante un proveedor enchufable.
- Empaquetado para Android (Capacitor o Trusted Web Activity).
