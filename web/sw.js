// Service worker : met en cache la coque de l'application pour un affichage hors connexion.
// Supabase et les autres domaines ne passent pas par le cache, sauf les photos des articles et des offres (voir reponsePhoto).
const VERSION = 'espace-cse-v1-97';
// Les photos gardées sur l’appareil sont rangées sous leur chemin, sans le jeton du lien signé (il change à chaque ouverture).
// Elles sont effacées à la déconnexion (effacerPhotos, dans app.js).
const PHOTOS = 'espace-cse-photos';
const PHOTOS_MAX = 100;
const CHEMIN_PHOTOS = '/storage/v1/object/sign/medias/';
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
      .then((cles) => Promise.all(cles.filter((k) => k !== VERSION && k !== PHOTOS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== self.location.origin) {
    // Photo d’un article ou d’une offre (bucket « medias » de Supabase) : elle passe par son cache à part, voir reponsePhoto.
    if (e.request.destination === 'image' && url.pathname.startsWith(CHEMIN_PHOTOS)) e.respondWith(reponsePhoto(e.request, url));
    return;
  }
  // Cache du navigateur : une copie récente (moins de 10 minutes) s’ouvre tout de suite, sans attendre le serveur.
  // Une mise en ligne peut donc mettre jusqu’à 10 minutes à apparaître.
  e.respondWith(
    fetch(e.request)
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

// Une photo déjà reçue sert tout de suite, sans téléchargement. Sinon elle est demandée en mode « cors » (Supabase l’autorise) :
// reçue entière, elle est gardée, puis rendue à l’image. Si le serveur ne le permet pas, l’image s’affiche quand même, sans être gardée.
async function reponsePhoto(requete, url) {
  const cle = url.origin + url.pathname; // sans le jeton, qui change à chaque ouverture de l’appli
  try {
    const cache = await caches.open(PHOTOS);
    const gardee = await cache.match(cle);
    if (gardee) return gardee;
    const rep = await fetch(requete.url, { mode: 'cors', credentials: 'omit' });
    if (!rep.ok) return new Response(null, { status: rep.status }); // l’image affiche son erreur, puis la page réessaie
    // La photo est reçue entière, gardée, puis rendue à l’image comme une réponse ordinaire (acceptée par tous les navigateurs).
    const contenu = await rep.blob();
    const entete = { 'content-type': rep.headers.get('content-type') || 'image/jpeg' };
    garderPhoto(cache, cle, new Response(contenu, { headers: entete }));
    return new Response(contenu, { headers: entete });
  } catch (_) {
    return fetch(requete);
  }
}

// Une photo de plus est gardée ; au-delà de PHOTOS_MAX, la plus ancienne est retirée.
function garderPhoto(cache, cle, copie) {
  cache.put(cle, copie)
    .then(() => cache.keys())
    .then((cles) => Promise.all(cles.slice(0, Math.max(0, cles.length - PHOTOS_MAX)).map((c) => cache.delete(c))))
    .catch(() => {});
}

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
