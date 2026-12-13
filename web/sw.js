// Service worker : met en cache la coque de l'application pour un affichage hors connexion.
// Supabase et les autres domaines ne passent jamais par le cache.
const VERSION = 'espace-cse-v1-93';
const FICHIERS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './conges.js',
  './reunions.js',
  './installation.js',
  './config.js',
  './force-ouvriere.json',
  './confidentialite.html',
  './logo-cerp.png',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // Les fichiers de la nouvelle version sont téléchargés depuis le serveur, pas depuis la copie du navigateur.
  const demandes = FICHIERS.map((f) => new Request(f, { cache: 'reload' }));
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(demandes)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // « no-cache » : à chaque chargement, le navigateur vérifie la version auprès du serveur. Sa copie n’est gardée
  // que si le serveur confirme qu’elle est la bonne ; sinon une mise à jour resterait invisible pendant 10 minutes.
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((rep) => {
        if (rep.ok) {
          const copie = rep.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copie));
        }
        return rep;
      })
      .catch(() => caches.match(e.request)),
  );
});

// Alerte sur le téléphone (voir la fonction « alertes » de Supabase) : elle s’affiche même appli fermée.
// Le texte est générique : aucun nom, aucune date.
self.addEventListener('push', (e) => {
  const charge = e.data ? e.data.json() : {};
  e.waitUntil(
    self.registration.showNotification(charge.titre || 'Espace CSE', {
      body: charge.corps || '',
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      data: { url: charge.url || './' },
    }),
  );
});

// Un clic sur l’alerte ramène l’appli ouverte, ou l’ouvre à l’endroit indiqué.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const cible = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((fenetres) => {
      const ouverte = fenetres.find((f) => f.url.startsWith(self.registration.scope));
      return ouverte ? ouverte.focus() : self.clients.openWindow(cible);
    }),
  );
});
