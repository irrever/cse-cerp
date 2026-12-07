// Tests des alertes sur le téléphone (supabase/functions/_shared/push.ts) : chiffrement RFC 8291, jeton VAPID, envoi.
// Le déchiffrement ci-dessous est écrit à part, avec les API crypto de Node : il vérifie le chiffrement fait par push.ts.
// Lancement : node --experimental-strip-types --test tests/push.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chiffrer, jetonVapid, envoyerAlerte, base64urlVersOctets, octetsVersBase64url,
} from '../supabase/functions/_shared/push.ts';
import { genererCles, principal } from '../scripts/generer-cles-push.mjs';

// Clés VAPID du serveur, comme celles que crée scripts/generer-cles-push.mjs.
const paireVapid = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwkVapid = paireVapid.privateKey.export({ format: 'jwk' });
const cles = {
  publique: Buffer.concat([Buffer.from([4]), Buffer.from(jwkVapid.x, 'base64url'), Buffer.from(jwkVapid.y, 'base64url')]).toString('base64url'),
  privee: jwkVapid.d,
  sujet: 'mailto:essai@example.org',
};

// Abonnement d’un téléphone : clé publique et secret d’authentification, comme les envoie le navigateur.
const creerAbonnement = (endpoint) => {
  const ua = crypto.createECDH('prime256v1');
  ua.generateKeys();
  const secretAuth = crypto.randomBytes(16);
  return {
    ua,
    secretAuth,
    abonnement: {
      endpoint,
      cle_p256dh: ua.getPublicKey(null, 'uncompressed').toString('base64url'),
      secret_auth: secretAuth.toString('base64url'),
    },
  };
};

// Déchiffrement indépendant (RFC 8188 + RFC 8291), avec les API crypto de Node.
function dechiffrer(corps, ua, secretAuth) {
  const sel = corps.subarray(0, 16);
  const rs = corps.readUInt32BE(16);
  const longueurCle = corps[20];
  const cleServeur = corps.subarray(21, 21 + longueurCle);
  const chiffre = corps.subarray(21 + longueurCle);
  const secretPartage = ua.computeSecret(cleServeur);
  const cleClient = ua.getPublicKey(null, 'uncompressed');
  const infoCle = Buffer.concat([Buffer.from('WebPush: info\0'), cleClient, cleServeur]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', secretPartage, secretAuth, infoCle, 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, sel, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, sel, Buffer.from('Content-Encoding: nonce\0'), 12));
  const etiquette = chiffre.subarray(chiffre.length - 16);
  const texte = chiffre.subarray(0, chiffre.length - 16);
  const dechiffreur = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  dechiffreur.setAuthTag(etiquette);
  const clair = Buffer.concat([dechiffreur.update(texte), dechiffreur.final()]);
  let fin = clair.length - 1;
  while (fin >= 0 && clair[fin] === 0) fin--;
  assert.equal(clair[fin], 2, 'délimiteur de dernier enregistrement');
  return { charge: clair.subarray(0, fin).toString('utf8'), rs, longueurCle };
}

// Vérifie un jeton VAPID : signature ES256 avec la clé publique du serveur, puis contenu.
function verifierJeton(jeton, origine) {
  const [entete, corps, signature] = jeton.split('.');
  const cleVerif = crypto.createPublicKey({
    key: { kty: 'EC', crv: 'P-256', x: jwkVapid.x, y: jwkVapid.y },
    format: 'jwk',
  });
  const valide = crypto.verify('sha256', Buffer.from(`${entete}.${corps}`), { key: cleVerif, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'));
  assert.ok(valide, 'signature ES256 du jeton VAPID');
  const donnees = JSON.parse(Buffer.from(corps, 'base64url').toString('utf8'));
  assert.equal(JSON.parse(Buffer.from(entete, 'base64url').toString('utf8')).alg, 'ES256');
  assert.equal(donnees.aud, origine);
  assert.equal(donnees.sub, cles.sujet);
  const maintenant = Math.floor(Date.now() / 1000);
  assert.ok(donnees.exp > maintenant && donnees.exp <= maintenant + 24 * 3600, 'durée de vie du jeton');
  return donnees;
}

test('base64url : aller-retour', () => {
  const octets = crypto.randomBytes(65);
  assert.deepEqual(base64urlVersOctets(octetsVersBase64url(octets)), new Uint8Array(octets));
});

test('chiffrement : le téléphone retrouve exactement la charge, en-tête conforme', async () => {
  const { ua, secretAuth, abonnement } = creerAbonnement('https://fcm.example.test/envoi/1');
  const charge = JSON.stringify({ titre: 'Espace CSE', corps: 'Une demande de congé est à valider. Éléments : é, à, œ, ’.' });
  const corps = await chiffrer(charge, abonnement);
  const recu = dechiffrer(Buffer.from(corps), ua, secretAuth);
  assert.equal(recu.charge, charge);
  assert.equal(recu.rs, 4096);
  assert.equal(recu.longueurCle, 65);
});

test('chiffrement : deux envois ne donnent pas le même corps (sel et clé éphémère neufs)', async () => {
  const { abonnement } = creerAbonnement('https://fcm.example.test/envoi/2');
  const premier = Buffer.from(await chiffrer('même message', abonnement));
  const second = Buffer.from(await chiffrer('même message', abonnement));
  assert.notDeepEqual(premier, second);
});

test('chiffrement : un abonnement invalide est refusé', async () => {
  const { abonnement } = creerAbonnement('https://fcm.example.test/envoi/3');
  await assert.rejects(chiffrer('x', { ...abonnement, cle_p256dh: Buffer.alloc(30, 1).toString('base64url') }), /invalide/);
  await assert.rejects(chiffrer('x', { ...abonnement, secret_auth: Buffer.alloc(8, 1).toString('base64url') }), /invalide/);
});

test('jeton VAPID : signature ES256 valide, audience, sujet et durée', async () => {
  const jeton = await jetonVapid('https://push.example.test/abc/def', cles);
  verifierJeton(jeton, 'https://push.example.test');
});

test('envoi : en-têtes, jeton et corps reçus par le service de push', async () => {
  const recus = [];
  const serveur = http.createServer((req, rep) => {
    const morceaux = [];
    req.on('data', (m) => morceaux.push(m));
    req.on('end', () => {
      recus.push({ url: req.url, entetes: req.headers, corps: Buffer.concat(morceaux) });
      rep.statusCode = req.url === '/expire' ? 410 : req.url === '/panne' ? 500 : 201;
      rep.end();
    });
  });
  await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
  const origine = `http://127.0.0.1:${serveur.address().port}`;
  try {
    const { ua, secretAuth, abonnement } = creerAbonnement(`${origine}/envoi`);
    const charge = { titre: 'Espace CSE', corps: 'Nouvelle demande de congé à valider.', url: './#conges' };
    assert.equal(await envoyerAlerte(abonnement, charge, cles), 'envoye');
    const requete = recus.at(-1);
    assert.equal(requete.entetes['content-encoding'], 'aes128gcm');
    assert.equal(requete.entetes.ttl, String(24 * 3600));
    assert.match(requete.entetes.authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
    assert.ok(requete.entetes.authorization.includes(`k=${cles.publique}`));
    const jeton = requete.entetes.authorization.match(/t=([^,]+)/)[1];
    verifierJeton(jeton, origine);
    assert.deepEqual(JSON.parse(dechiffrer(requete.corps, ua, secretAuth).charge), charge);

    const expire = creerAbonnement(`${origine}/expire`);
    assert.equal(await envoyerAlerte(expire.abonnement, charge, cles), 'abonnement-expire');
    const panne = creerAbonnement(`${origine}/panne`);
    assert.equal(await envoyerAlerte(panne.abonnement, charge, cles), 'echec');
  } finally {
    serveur.close();
  }
});

// Clés du serveur : scripts/generer-cles-push.mjs.
test('clés VAPID : la clé publique est bien celle du scalaire privé', () => {
  const { publique, privee } = genererCles();
  const octets = Buffer.from(publique, 'base64url');
  assert.equal(octets.length, 65);
  assert.equal(octets[0], 4);
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(Buffer.from(privee, 'base64url'));
  assert.deepEqual(ecdh.getPublicKey(null, 'uncompressed'), octets);
});

test('script de clés : sans --confirmer, rien n’est créé ; sans contact valable, refus', () => {
  const sortie = [];
  const ancienLog = console.log;
  const ancienErr = console.error;
  console.log = (...m) => sortie.push(m.join(' '));
  console.error = (...m) => sortie.push(m.join(' '));
  try {
    assert.equal(principal(['--sujet', 'pas une adresse', '--confirmer']), 1);
    assert.equal(principal([]), 1);
    assert.equal(principal(['--sujet', 'mailto:essai@example.org']), 0);
  } finally {
    console.log = ancienLog;
    console.error = ancienErr;
  }
  assert.match(sortie.join('\n'), /Aperçu : rien n’a été créé/);
});

test('script de clés --confirmer : fichier 0600 effacé, clé privée jamais affichée', () => {
  // Faux CLI Supabase : note ses arguments, le contenu du fichier d’environnement et ses droits, sans rien afficher.
  const dossier = mkdtempSync(join(tmpdir(), 'essai-cles-'));
  const journal = join(dossier, 'journal.txt');
  writeFileSync(join(dossier, 'supabase'), `#!/bin/sh\n{ echo "$@"; cat "$4"; stat -c '%a' "$4"; } > '${journal}'\n`, { mode: 0o755 });
  const ancienPath = process.env.PATH;
  const ancienLog = console.log;
  const sortie = [];
  process.env.PATH = `${dossier}:${ancienPath}`;
  console.log = (...m) => sortie.push(m.join(' '));
  let code;
  try {
    code = principal(['--sujet', 'mailto:essai@example.org', '--confirmer']);
  } finally {
    process.env.PATH = ancienPath;
    console.log = ancienLog;
  }
  try {
    assert.equal(code, 0);
    const contenu = readFileSync(journal, 'utf8');
    const chemin = /--env-file (\S+)/.exec(contenu)[1];
    const publique = /VAPID_PUBLIC_KEY="([^"]+)"/.exec(contenu)[1];
    const privee = /VAPID_PRIVATE_KEY="([^"]+)"/.exec(contenu)[1];
    assert.match(contenu, /VAPID_SUJET="mailto:essai@example.org"/);
    assert.match(contenu, /\n600\n$/, 'fichier d’environnement en 0600');
    assert.equal(existsSync(chemin), false, 'fichier d’environnement effacé');
    assert.equal(sortie.length, 4, 'quatre lignes affichées');
    assert.ok(sortie.join('\n').includes(publique), 'la clé publique est affichée');
    assert.ok(!sortie.join('\n').includes(privee), 'la clé privée n’est jamais affichée');
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
});

test('script de clés --confirmer : CLI absent, échec propre et rien laissé dans le dossier temporaire', () => {
  const dossierVide = mkdtempSync(join(tmpdir(), 'essai-sans-cli-'));
  const ancienPath = process.env.PATH;
  const ancienErr = console.error;
  const sortie = [];
  process.env.PATH = dossierVide;
  console.error = (...m) => sortie.push(m.join(' '));
  let code;
  try {
    code = principal(['--sujet', 'mailto:essai@example.org', '--confirmer']);
  } finally {
    process.env.PATH = ancienPath;
    console.error = ancienErr;
    rmSync(dossierVide, { recursive: true, force: true });
  }
  assert.equal(code, 1);
  assert.match(sortie.join('\n'), /CLI Supabase est introuvable/);
  assert.ok(!sortie.join('\n').includes('VAPID_PRIVATE_KEY'));
});
