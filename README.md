# Espace CSE

Application du personnel : actualités, événements et offres partenaires.
Installable sur l'écran d'accueil du téléphone (PWA). Données dans Supabase.

**État : version 1.** La démonstration fonctionne avec des données fictives. La mise en service réelle suit les étapes ci-dessous.

## Démonstration locale

```bash
cd web
python3 -m http.server 8080
```

Ouvrir http://localhost:8080. Les identifiants de démonstration figurent sur l'écran de connexion.

## Mise en service

1. Créer un projet Supabase (région Europe). Renseigner `web/config.js` avec l'URL du projet et la clé « anon public ».
2. Dans l'éditeur SQL du projet, exécuter `supabase/migrations/0001_init.sql`, puis `supabase/migrations/0002_questions.sql`.
3. Créer le premier administrateur :
   - Authentication › Users › Add user : e-mail `adm001@cse.invalid`, mot de passe de 8 caractères minimum (majuscules et chiffres, sans tiret ni espace), cocher « Auto Confirm User ».
   - Copier l'UID du compte créé, puis exécuter dans l'éditeur SQL :

   ```sql
   insert into public.membres (user_id, identifiant, nom, prenom, role, doit_changer_code)
   values ('UID-COPIÉ', 'ADM001', 'Nom', 'Prénom', 'admin', false);
   ```

4. Déployer la fonction de gestion des personnes :

   ```bash
   supabase init
   supabase link --project-ref REF_DU_PROJET
   supabase functions deploy admin-membres
   ```

5. Héberger le dossier `web/` en HTTPS. Un hébergement gratuit est possible sans rendre le dépôt public (Cloudflare Pages accepte les dépôts privés).
6. Se connecter avec ADM001, ouvrir l'onglet « Personnes », coller la liste au format `NOM;Prénom` (100 personnes au maximum par envoi), puis imprimer les cartes.
7. Dans « Personnes », cocher « Questions » pour chaque personne désignée pour recevoir les questions du personnel. Ces désignations se modifient à tout moment.

Un code perdu se remplace par « Nouveau code » dans la liste. Les cartes ne sont plus réaffichées après impression.

## Structure

- `web/` : application (HTML, CSS, JavaScript, service worker, manifeste, icônes).
- `supabase/migrations/` : tables, règles d'accès et stockage.
- `supabase/functions/admin-membres/` : création des personnes, codes, rôles, statut, suppression.
- `docs/cahier-des-charges.md` : périmètre et règles de fonctionnement.

## Points à connaître

- Le domaine technique des comptes (`cse.invalid`) doit être identique dans `web/config.js` et dans la fonction `admin-membres`.
- Les questions du personnel ne sont lues que par les personnes désignées. Un administrateur peut se désigner lui-même : à encadrer dans la charte du CSE.
- Les cartes portent le code d'activation en clair et dans le QR code. Le QR code est généré dans le navigateur de l'administrateur : aucun service externe ne reçoit les codes.
- Sur iPhone, l'application installée sur l'écran d'accueil n'a en général pas la connexion de Safari : après le premier accès, la personne se reconnecte une fois dans l'application installée. À vérifier sur un appareil réel.
- Ne jamais committer de liste nominative. Le `.gitignore` exclut les fichiers `.csv`.
- Les étapes de mise en service n'ont pas encore été exécutées contre un projet Supabase réel.
