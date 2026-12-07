// Alertes sur le téléphone (Web Push) : chiffrement de la charge utile (RFC 8291, schéma aes128gcm de la RFC 8188)
// et jeton d’identification du serveur (VAPID, RFC 8292, signature ES256).
// Seules les API web standard sont utilisées (crypto.subtle, fetch, TextEncoder) : le module tourne dans Deno
// (fonction « alertes ») et dans Node (tests/push.test.mjs). Pas de dépendance, pas de bibliothèque externe.

export type Abonnement = { endpoint: string; cle_p256dh: string; secret_auth: string };
// publique : clé publique VAPID, en base64url (65 octets, point non compressé) ; privee : scalaire d, en base64url ;
// sujet : contact du serveur (« mailto: » ou « https: »), exigé par les services de push.
export type ClesVapid = { publique: string; privee: string; sujet: string };
export type ResultatEnvoi = 'envoye' | 'abonnement-expire' | 'echec';

const encodeur = new TextEncoder();
// Durée de vie d’un message en attente, en secondes : un téléphone éteint pendant un jour reçoit encore l’alerte.
const DUREE_VIE_MESSAGE = 24 * 60 * 60;

export function base64urlVersOctets(texte: string): Uint8Array {
  const normal = texte.replace(/-/g, '+').replace(/_/g, '/');
  const complet = normal + '='.repeat((4 - (normal.length % 4)) % 4);
  const binaire = atob(complet);
  const octets = new Uint8Array(binaire.length);
  for (let i = 0; i < binaire.length; i++) octets[i] = binaire.charCodeAt(i);
  return octets;
}

export function octetsVersBase64url(octets: Uint8Array): string {
  let binaire = '';
  for (let i = 0; i < octets.length; i++) binaire += String.fromCharCode(octets[i]);
  return btoa(binaire).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concatener(...morceaux: Uint8Array[]): Uint8Array {
  const total = morceaux.reduce((n, m) => n + m.length, 0);
  const sortie = new Uint8Array(total);
  let position = 0;
  for (const morceau of morceaux) {
    sortie.set(morceau, position);
    position += morceau.length;
  }
  return sortie;
}

// HKDF (RFC 5869) en SHA-256, avec sel, information et longueur de sortie données.
async function hkdf(sel: Uint8Array, ikm: Uint8Array, info: Uint8Array, longueur: number): Promise<Uint8Array> {
  const cle = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sel, info }, cle, longueur * 8);
  return new Uint8Array(bits);
}

// Chiffre une charge utile (texte) pour un abonnement. Renvoie le corps HTTP à envoyer tel quel (RFC 8291 § 3.4).
export async function chiffrer(charge: string, abonnement: Abonnement): Promise<Uint8Array> {
  const clientPublique = base64urlVersOctets(abonnement.cle_p256dh);
  const secretAuth = base64urlVersOctets(abonnement.secret_auth);
  if (clientPublique.length !== 65 || clientPublique[0] !== 4) throw new Error('Clé d’abonnement invalide.');
  if (secretAuth.length !== 16) throw new Error('Secret d’abonnement invalide.');

  // Clé éphémère du serveur, créée pour ce seul message.
  const paire = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publiqueServeur = new Uint8Array(await crypto.subtle.exportKey('raw', paire.publicKey));
  const cleClient = await crypto.subtle.importKey('raw', clientPublique, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secretPartage = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: cleClient }, paire.privateKey, 256),
  );

  // IKM = HKDF(sel = secret d’authentification, ikm = secret partagé, info = « WebPush: info » 0x00 clé client clé serveur).
  const infoCle = concatener(encodeur.encode('WebPush: info\0'), clientPublique, publiqueServeur);
  const ikm = await hkdf(secretAuth, secretPartage, infoCle, 32);

  // Sel aléatoire de 16 octets : il part dans l’en-tête du corps.
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sel, ikm, encodeur.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(sel, ikm, encodeur.encode('Content-Encoding: nonce\0'), 12);

  // Un seul enregistrement : la charge, suivie de 0x02 (dernier enregistrement), puis chiffrée en AES-128-GCM.
  const clair = concatener(encodeur.encode(charge), new Uint8Array([2]));
  const cleAes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const chiffre = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, cleAes, clair),
  );

  // En-tête (RFC 8188 § 2.1) : sel (16), taille d’enregistrement en 4 octets big-endian (4096), longueur de la clé (1), clé du serveur (65).
  const tailleEnregistrement = new Uint8Array([0, 0, 16, 0]);
  return concatener(sel, tailleEnregistrement, new Uint8Array([publiqueServeur.length]), publiqueServeur, chiffre);
}

// Jeton VAPID : en-tête et corps en JSON, signés en ES256 (la signature WebCrypto est au format r‖s, celui du JWT).
export async function jetonVapid(endpoint: string, cles: ClesVapid, maintenant = Date.now()): Promise<string> {
  const origine = new URL(endpoint).origin;
  const entete = octetsVersBase64url(encodeur.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const corps = octetsVersBase64url(encodeur.encode(JSON.stringify({
    aud: origine,
    exp: Math.floor(maintenant / 1000) + 12 * 60 * 60,
    sub: cles.sujet,
  })));
  const publique = base64urlVersOctets(cles.publique);
  const cle = await crypto.subtle.importKey('jwk', {
    kty: 'EC',
    crv: 'P-256',
    d: cles.privee,
    x: octetsVersBase64url(publique.slice(1, 33)),
    y: octetsVersBase64url(publique.slice(33, 65)),
    ext: true,
  }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, cle, encodeur.encode(`${entete}.${corps}`)),
  );
  return `${entete}.${corps}.${octetsVersBase64url(signature)}`;
}

// Envoie une alerte à un abonnement. Le service de push répond 201 si le message est accepté ;
// 404 ou 410 signifient que l’abonnement n’existe plus (le téléphone l’a retiré ou réinstallé).
export async function envoyerAlerte(abonnement: Abonnement, charge: object, cles: ClesVapid): Promise<ResultatEnvoi> {
  const corps = await chiffrer(JSON.stringify(charge), abonnement);
  const jeton = await jetonVapid(abonnement.endpoint, cles);
  const reponse = await fetch(abonnement.endpoint, {
    method: 'POST',
    headers: {
      TTL: String(DUREE_VIE_MESSAGE),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      Urgency: 'normal',
      Authorization: `vapid t=${jeton}, k=${cles.publique}`,
    },
    body: corps,
  });
  if (reponse.status === 201) return 'envoye';
  if (reponse.status === 404 || reponse.status === 410) return 'abonnement-expire';
  return 'echec';
}
