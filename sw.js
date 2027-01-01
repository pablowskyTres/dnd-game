// Service worker: caché primero para el cascarón de la aplicación y los datos.
// Sube VERSION cada vez que cambie cualquier archivo precacheado.
const VERSION = 'brumaceda-v2';

const PRECACHE = [
  './',
  'assets/icons/icon-maskable.svg',
  'assets/icons/icon.svg',
  'data/i18n/es.json',
  'data/srd/armor.json',
  'data/srd/backgrounds.json',
  'data/srd/classes.json',
  'data/srd/gear.json',
  'data/srd/progression.json',
  'data/srd/skills.json',
  'data/srd/species.json',
  'data/srd/weapons.json',
  'data/world/companions.json',
  'data/world/dialogues.json',
  'data/world/enemies.json',
  'data/world/items.json',
  'data/world/locations.json',
  'data/world/npcs.json',
  'data/world/quests.json',
  'index.html',
  'manifest.webmanifest',
  'src/engine/character.js',
  'src/engine/combat.js',
  'src/engine/companion.js',
  'src/engine/data.js',
  'src/engine/dialogue.js',
  'src/engine/dice.js',
  'src/engine/economy.js',
  'src/engine/effects.js',
  'src/engine/inventory.js',
  'src/engine/leveling.js',
  'src/engine/quests.js',
  'src/engine/requirements.js',
  'src/engine/rng.js',
  'src/engine/rules.js',
  'src/engine/save.js',
  'src/engine/world.js',
  'src/main.js',
  'src/portraits/generator.js',
  'src/portraits/provider.js',
  'src/ui/app.js',
  'src/ui/combat.js',
  'src/ui/creation.js',
  'src/ui/credits.js',
  'src/ui/dialogue.js',
  'src/ui/dice.js',
  'src/ui/dom.js',
  'src/ui/explore.js',
  'src/ui/i18n.js',
  'src/ui/inventory.js',
  'src/ui/journal.js',
  'src/ui/log.js',
  'src/ui/menu.js',
  'src/ui/portrait.js',
  'src/ui/sheet.js',
  'src/ui/shop.js',
  'src/ui/storage.js',
  'src/ui/title.js',
  'styles.css',
  'assets/portraits/index.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(VERSION).then((cache) => cache.put(req, copy));
      }
      return res;
    }).catch(() => caches.match('index.html'))),
  );
});
