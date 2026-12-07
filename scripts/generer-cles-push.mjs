#!/usr/bin/env node
// Crée les clés du serveur pour les alertes sur le téléphone (VAPID) et les range dans les secrets de Supabase.
//
// Usage, depuis la racine du dépôt (il faut le CLI Supabase, connecté et lié au projet) :
//
//     node scripts/generer-cles-push.mjs --sujet mailto:contact@exemple.fr              aperçu : rien n’est créé
//     node scripts/generer-cles-push.mjs --sujet mailto:contact@exemple.fr --confirmer  crée et range les clés
//
// La clé privée n’est jamais affichée : elle part directement dans les secrets de la fonction « alertes ».
// Seule la clé publique s’affiche : elle se colle dans web/config.js, à la ligne vapidPublicKey.
// À ne lancer qu’une fois : une nouvelle paire rend invalides les alertes déjà activées sur les téléphones.
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Paire de clés P-256 : la publique en point non compressé (65 octets), la privée en scalaire d. Les deux en base64url.
export function genererCles() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = privateKey.export({ format: 'jwk' });
  const publique = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(jwk.x, 'base64url'),
    Buffer.from(jwk.y, 'base64url'),
  ]);
  return { publique: publique.toString('base64url'), privee: jwk.d };
}

const valeurDe = (argv, nom) => {
  const i = argv.indexOf(nom);
  return i >= 0 ? argv[i + 1] : undefined;
};

export function principal(argv) {
  const sujet = valeurDe(argv, '--sujet') ?? '';
  if (!/^(mailto:|https:\/\/)[^\s"'\\]+$/.test(sujet)) {
    console.error('Indiquez le contact du serveur, par exemple : --sujet mailto:contact@exemple.fr');
    return 1;
  }
  if (!argv.includes('--confirmer')) {
    console.log('Aperçu : rien n’a été créé ni envoyé.');
    console.log('Avec --confirmer, une paire de clés est créée et rangée dans les secrets Supabase :');
    console.log('VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY et VAPID_SUJET.');
    console.log('À ne lancer qu’une fois : une nouvelle paire rend invalides les alertes déjà activées.');
    return 0;
  }

  const cles = genererCles();
  const dossier = mkdtempSync(join(tmpdir(), 'cse-cles-'));
  const fichier = join(dossier, 'secrets.env');
  try {
    // Droits 0600 : seul l’utilisateur courant peut lire ce fichier, et il est effacé dès l’envoi terminé.
    writeFileSync(fichier, [
      `VAPID_PUBLIC_KEY="${cles.publique}"`,
      `VAPID_PRIVATE_KEY="${cles.privee}"`,
      `VAPID_SUJET="${sujet}"`,
      '',
    ].join('\n'), { mode: 0o600 });
    // --yes : sans terminal, la CLI refuse de demander confirmation et ne change rien. La confirmation est déjà donnée par --confirmer.
    const resultat = spawnSync('supabase', ['secrets', 'set', '--env-file', fichier, '--yes'], { encoding: 'utf8' });
    if (resultat.error || resultat.status !== 0) {
      console.error('Les clés n’ont pas pu être rangées dans Supabase.');
      if (resultat.error?.code === 'ENOENT') {
        console.error('Le CLI Supabase est introuvable : voir le README, section « Alertes sur le téléphone ».');
      } else {
        const sortie = `${resultat.stdout ?? ''}\n${resultat.stderr ?? ''}`.trim();
        // Jamais la clé privée dans un message d’erreur.
        if (sortie && !sortie.includes(cles.privee)) console.error(sortie);
      }
      return 1;
    }
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }

  console.log('Clés créées et rangées dans les secrets Supabase. La clé privée n’est pas affichée.');
  console.log('Collez cette clé publique dans web/config.js, à la ligne vapidPublicKey :');
  console.log('');
  console.log(cles.publique);
  return 0;
}

// Ne lance rien quand le fichier est importé par les tests.
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exitCode = principal(process.argv.slice(2));
}
