# Espace CSE

Application du personnel : actualités, événements, offres partenaires et demandes adressées aux élus.
Installable sur l'écran d'accueil du téléphone (PWA). Données dans Supabase.

**État : version 1.** La démonstration fonctionne avec des données fictives. La mise en service réelle n'a pas encore été exécutée contre un projet Supabase.

## Démonstration locale

```bash
cd web
python3 -m http.server 8080
```

Ouvrir http://localhost:8080. Comptes de démonstration, code `123456` : Démo Administrateur, Démo Élu éditeur, Démo Salarié. Léa Dupont figure sur la liste sans compte : « Créer mon compte » permet de tester la création. L'onglet Congés se teste avec ces comptes. En démonstration, le bandeau « Alertes sur ce téléphone », en haut d'Info CSE, ne fait qu'expliquer : les alertes ne partent qu'avec le site connecté à Supabase.

## Principe d'accès

- Chaque personne figurant sur la liste du personnel crée son compte elle-même : nom, prénom, et un code personnel à 6 chiffres qu'elle choisit.
- L'affiche d'inscription, affichée au travail, contient un QR code qui ne porte aucun code : il ouvre la page de création de compte.
- Le même QR code se trouve dans « Salariés » : l'administrateur l'envoie à une personne qui n'a pas encore créé son compte, ou le lui fait scanner.
- La connexion se fait ensuite avec nom, prénom et code personnel. Un compte par personne.
- Réinitialisation par un administrateur : le compte et la désignation pour les demandes sont supprimés, et la personne recrée son compte.

## Mise en service

1. Créer un projet Supabase (région Europe).
2. Dans `web/config.js`, renseigner `supabaseUrl` et `supabaseAnonKey` (clé « anon public », jamais la clé `service_role`). Vérifier aussi `nomAppli`.
3. Dans l'éditeur SQL du projet, exécuter dans l'ordre :
   1. `supabase/migrations/0001_init.sql`
   2. `supabase/migrations/0002_questions.sql`
   3. `supabase/migrations/0003_inscription.sql`
   4. `supabase/migrations/0004_reponses.sql`
   5. `supabase/migrations/0005_pieces_jointes.sql`
   6. `supabase/migrations/0006_notifications.sql`
   7. `supabase/migrations/0007_suppression_par_auteur.sql`
   8. `supabase/migrations/0008_droits_service_role.sql`
   9. `supabase/migrations/0009_statut_personnel.sql`
   10. `supabase/migrations/0010_conges.sql`
   11. `supabase/migrations/0011_alertes_conseil_articles.sql`
   12. `supabase/migrations/0012_motif_fermeture_facultatif.sql`
   13. `supabase/migrations/0013_supprimer_annulations.sql`
   14. `supabase/migrations/0014_pieces_jointes_100_mo.sql`
   15. `supabase/migrations/0015_pieces_jointes_50_mo.sql`
   16. `supabase/migrations/0016_samedis_ouvres.sql`
4. Réglages d'authentification du projet :
   - longueur minimale du mot de passe : 6, car le code personnel en compte 6. Si le réglage est plus élevé, la création de compte échoue ;
   - inscriptions publiques désactivées : les comptes ne se créent que par la fonction `inscrire`.
5. Déployer les fonctions :

   ```bash
   supabase init
   supabase link --project-ref REF_DU_PROJET
   supabase functions deploy admin-membres
   supabase functions deploy inscrire --no-verify-jwt
   ```

   `inscrire` s'appelle sans connexion, d'où l'option `--no-verify-jwt`. `admin-membres` garde la vérification du jeton, et vérifie en plus que l'appelant est administrateur.
6. Créer le premier administrateur dans l'éditeur SQL. L'identifiant suit la règle `nom.prenom` : minuscules, sans accent, et les autres caractères deviennent des tirets.

   ```sql
   insert into public.membres (identifiant, nom, prenom, role)
   values ('dupont.jean', 'Dupont', 'Jean', 'admin');
   ```

   Ouvrir ensuite le site, choisir « Créer mon compte », puis saisir nom, prénom et code personnel.
7. Héberger le dossier `web/` en HTTPS. Un hébergement gratuit est possible sans rendre le dépôt public (Cloudflare Pages accepte les dépôts privés).
8. Dans « Salariés », ajouter les salariés : une personne à la fois, ou plusieurs d’un coup avec « Ajouter plusieurs personnes d’un coup » (une ligne `NOM;Prénom` par personne, 100 personnes au maximum par envoi). Imprimer ensuite l'affiche d'inscription et la placer au travail. Le second administrateur s'ajoute de la même façon, avec le rôle « Administrateur ».
9. Dans « Salariés », ouvrir la ligne d’une personne et cocher « Reçoit les demandes du personnel » pour la désigner. Cela vaut pour tout rôle : salarié, élu éditeur ou administrateur. Aucune désignation n’est automatique. Seules les personnes ayant créé leur compte peuvent être désignées. Ces désignations se modifient à tout moment.
10. Alertes sur le téléphone (facultatif : sans elles, le reste de l'application fonctionne). Les alertes concernent les congés (une demande prévient les responsables, une réponse prévient son auteur, une fermeture annoncée prévient tout le personnel), le Conseil CSE (la personne désignée est prévenue d'une nouvelle question, l'auteur d'une réponse) et Info CSE (tout le personnel est prévenu d'un article publié, une fois). Elles demandent une paire de clés, créée une seule fois, depuis le dossier du projet, la CLI Supabase étant liée au projet (étape 5) :

    ```bash
    node scripts/generer-cles-push.mjs --sujet mailto:contact@exemple.fr
    node scripts/generer-cles-push.mjs --sujet mailto:contact@exemple.fr --confirmer
    supabase functions deploy alertes
    ```

    Sans `--confirmer`, le script n'écrit rien. Avec, il range les clés dans les secrets du projet (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUJET`) et affiche la clé publique, jamais la clé privée. Il ne se relance pas : une nouvelle paire rend invalides les alertes déjà activées. Coller la clé publique dans `web/config.js`, ligne `vapidPublicKey`, puis republier `web/` : tant que cette ligne est vide, les alertes restent désactivées. La fonction `alertes` garde la vérification du jeton : ne pas la déployer avec `--no-verify-jwt`.

## Structure

- `web/` : application (HTML, CSS, JavaScript, service worker, manifeste, icônes). Le QR code est généré dans le navigateur, avec `web/vendor/qrcode-generator.js`.
- `supabase/migrations/` : tables, règles d'accès, stockage, inscription, réponses aux demandes, pièces jointes, avis dans l'application, congés et abonnements aux alertes.
- `supabase/functions/inscrire/` : création du compte par la personne, si elle figure sur la liste.
- `supabase/functions/admin-membres/` : ajout, réinitialisation, rôles, statut et suppression des personnes. Réservée aux administrateurs.
- `supabase/functions/_shared/` : règle de l'identifiant, commune aux deux fonctions ; `push.ts` : chiffrement et signature des alertes, sans bibliothèque externe.
- `supabase/functions/alertes/` : envoi des alertes sur le téléphone pour les congés, le Conseil CSE et Info CSE. N'accepte que l'appel de la personne concernée (auteur d'une demande ou d'une question, personne qui a répondu, personne qui a annoncé une fermeture, éditeur qui publie un article).
- `scripts/generer-cles-push.mjs` : création des clés des alertes (étape 10).
- `web/conges.js` : règles de décompte pour l'aperçu du formulaire. La base fait foi.
- `tests/` : tests unitaires, lancés avec `node --experimental-strip-types --test tests/conges.test.mjs tests/push.test.mjs` (Node 22 ou plus récent ; passer les fichiers, pas le dossier).
- `scripts/actualiser-force-ouvriere.py` : relève trois articles de Force Ouvrière dans `web/force-ouvriere.json`, dont le plus récent en tête et deux autres qui tournent à chaque mise à jour. Le workflow de publication le relance toutes les deux heures. Python 3 suffit, sans bibliothèque à installer.
- `docs/cahier-des-charges.md` : périmètre et règles de fonctionnement.

## Points à connaître

- Le domaine technique des comptes (`cse.invalid`) doit être identique dans `web/config.js` (`domaineEmail`) et dans les fonctions `inscrire` et `admin-membres`. Aucun courriel n'est envoyé à ce domaine.
- Le QR code est général et ne contient aucun code. Quiconque le scanne peut créer le compte d'une personne figurant sur la liste, tant qu'elle ne l'a pas encore fait. Il est affiché une semaine au travail, puis retiré ; il reste disponible dans « Salariés ».
- Premier à s'inscrire : une personne qui connaît le nom et le prénom d'un collègue peut créer son compte avant lui. La protection repose sur la liste et sur l'affichage au travail. En cas d'erreur, un administrateur réinitialise le compte. La liste indique « Créé » ou « Pas encore créé ».
- Les articles de Force Ouvrière sont relevés toutes les deux heures par le workflow de publication. GitHub suspend les lancements programmés d'un dépôt public après soixante jours sans aucune modification : dans ce cas, réactiver le workflow depuis l'onglet Actions.
- Homonymes : deux personnes portant le même nom et le même prénom ne peuvent pas être distinguées.
- Une réinitialisation supprime aussi la désignation pour recevoir les demandes.
- Réponses : une personne désignée répond depuis l'enveloppe, en haut de l'écran. Sa réponse est envoyée à l'auteur de la demande, et à lui seul. Une demande ne reçoit qu'une réponse, qui ne peut plus être modifiée. Avis dans l'application : une enveloppe, un volet et une pastille sur l'onglet Conseil CSE signalent à l'auteur une réponse reçue ; une enveloppe et un volet signalent à la personne désignée une demande nouvelle. Le volet, en bas de l'écran, se referme seul au bout de 12 secondes, ou à la demande ; l'enveloppe et la pastille restent jusqu'à la lecture. Ils sont relevés toutes les 60 secondes et au retour sur l'application. Alertes sur le téléphone : une question au Conseil CSE prévient les personnes désignées, et une réponse prévient son auteur. Le texte ne contient ni nom ni sujet, et une alerte ne part qu'une fois. Les dates de visite servant à ces avis ne sont lisibles que par la personne concernée. Si la personne qui a répondu est supprimée, sa réponse reste à l'auteur, avec son nom.
- Pièces jointes : une photo ou un PDF par demande, 50 Mo au maximum. Elles sont visibles de l'auteur et de toutes les personnes désignées, et ne sont pas supprimées automatiquement : elles partent avec leur demande, ou avec la personne qui les a déposées. Sur un projet déjà en service, exécuter `0005_pieces_jointes.sql` après `0004`, puis redéployer `admin-membres` (`supabase functions deploy admin-membres`), qui retire désormais les pièces d'une personne supprimée. Pour passer de 5 à 50 Mo, exécuter `0015_pieces_jointes_50_mo.sql` (après `0014`).
- Articles (onglet Publier) : une photo, ou un fichier de tout format, 50 Mo au maximum pour un fichier. La photo est réduite en JPEG ; un autre fichier se télécharge, et un PDF s'ouvre dans le navigateur. Les fichiers sont rangés dans le bucket « medias », qui n'impose ni type de fichier ni taille : aucune migration à exécuter.
- Taille réelle : sur l'offre gratuite, Supabase limite chaque fichier à 50 Mo, comme l'application. Pour davantage, il faut une offre payante et une nouvelle version de l'application.
- Avis dans l'application : sur un projet déjà en service, exécuter `0006_notifications.sql` après `0005`. Aucun redéploiement de fonction n'est nécessaire.
- Suppression par l'auteur : sur un projet déjà en service, exécuter `0007_suppression_par_auteur.sql` après `0006`. Aucun redéploiement de fonction n'est nécessaire. L'auteur peut supprimer une demande à tout moment, répondue ou non ; sa réponse part avec elle, et son fichier joint est retiré.
- Droits de la clé service_role : sur un projet déjà en service, exécuter `0008_droits_service_role.sql` après `0007`. Sans ces droits, les fonctions `inscrire` et `admin-membres` échouent avec « permission denied for table membres ». Aucun redéploiement n'est nécessaire.
- Statut du personnel (directeur, préparateur de commandes, standardiste, etc.) : sur un projet déjà en service, exécuter `0009_statut_personnel.sql` après `0008`, puis redéployer **les deux fonctions** (`admin-membres` et `inscrire`), car elles enregistrent le statut et refusent les valeurs inconnues. La liste est dans `web/app.js` (STATUTS), `supabase/functions/_shared/statuts.ts` et la migration : à modifier aux trois endroits. La personne choisit son statut à la création de son compte ; un administrateur le modifie dans « Salariés ».
- Congés : sur un projet déjà en service, exécuter `0010_conges.sql` après `0009`, puis déployer `alertes` (étape 10). Aucun redéploiement des autres fonctions n'est nécessaire. L'application n'accède aux tables que par des fonctions de la base.
- Alertes du Conseil CSE et d'Info CSE : sur un projet déjà en service, exécuter `0011_alertes_conseil_articles.sql` après `0010`, puis redéployer `alertes` (`supabase functions deploy alertes --use-api`, sans `--no-verify-jwt`). Aucun redéploiement des autres fonctions n'est nécessaire.
- Motif facultatif pour les fermetures : sur un projet déjà en service, exécuter `0012_motif_fermeture_facultatif.sql` après `0011`. Aucun redéploiement de fonction n'est nécessaire.
- Règles des congés, calculées dans la base : une journée ouvrée compte 7 heures (base à confirmer avec le CSE). Sans heures, la journée est entière. Les heures d'absence se donnent au quart d'heure, de 5 h 00 à 20 h 30, par deux (départ et retour) et pour une seule journée ; elles valent les heures prises sur 7 heures, sans retrait de pause, et une journée ne compte jamais plus de 1. Pour une absence partielle sur plusieurs jours, il faut une demande par jour. Les dimanches et les onze jours fériés nationaux ne comptent pas (dont le lundi de Pâques, l'Ascension et le lundi de Pentecôte). Les samedis sont travaillés dans l'entreprise : ils comptent comme des jours ouvrés. Le 26 décembre et le Vendredi saint, fériés dans une partie du pays seulement, comptent comme jours ouvrés. La base refait le décompte ; l'aperçu de `web/conges.js` n'est qu'une aide.
- Réponses aux congés : une seule réponse par demande, la première compte. Une personne au statut « Responsable d'exploitation » ne répond pas à sa propre demande : si elle est la seule à ce statut, personne ne reçoit la demande et l'auteur en est averti. Le message qui accompagne une réponse est facultatif, accord ou refus.
- Fermetures : le responsable touche les jours à fermer dans le calendrier, un par un ou une semaine entière (son numéro, à gauche), puis valide ; chaque suite de jours devient une période. La case « Prévenir tout le personnel » est décochée par défaut. Sans elle, le personnel voit seulement les jours hachurés, et le motif reste caché ; cochée, la fermeture envoie une alerte et le motif est montré. Le motif est facultatif. Une fermeture se rouvre à tout moment.
- Alertes sur le téléphone (Web Push) : les textes sont génériques, sans nom ni date. Sur iPhone, elles ne marchent qu'une fois l'appli ajoutée à l'écran d'accueil et lancée depuis cette icône, avec iOS 16.4 ou plus récent. Un abonnement que le service de notification déclare périmé (réponse 404 ou 410) est retiré. Un échec d'alerte n'annule jamais une demande ou une réponse. Pas encore essayé sur un téléphone réel.
- Les administrateurs peuvent se désigner eux-mêmes pour recevoir les demandes : à encadrer dans la charte du CSE.
- Sur iPhone, l'application installée sur l'écran d'accueil n'a pas la connexion de Safari : après l'installation, la personne se reconnecte une fois, avec nom, prénom et code. À vérifier sur un appareil réel.
- Infos du jour (onglet Actualité, distinct d'Info CSE) : les titres viennent du flux RSS de franceinfo (`https://www.franceinfo.fr/titres.rss`, trois titres avec leur photo), lu directement depuis le navigateur ; la météo vient d'Open-Meteo, sans clé ; l'horoscope montre le ciel du zodiaque et la grille des douze signes, qui sont tous des liens vers horoscope.fr, sans copie de texte, le site ne publiant pas de flux. Les sources, les villes et les liens se règlent dans `web/config.js` (`actualites`, `forceOuvriere`, `meteo`, `horoscope`). Open-Meteo est gratuit pour un usage non commercial seulement (moins de 10 000 appels par jour, 600 par minute) et demande la mention de la source. Une demande couvre les sept villes, comptées peut-être comme sept appels. Force Ouvrière est en bas de l'onglet Info CSE, après les actualités du CSE : ses trois articles (titre, date, photo, lien), dont le plus récent en tête et deux autres qui tournent, viennent de `web/force-ouvriere.json`, relevé par `python3 scripts/actualiser-force-ouvriere.py`. Le navigateur ne peut pas lire son flux, qui n'accepte pas les appels venus d'un autre site. Le CSE déclare avoir l'accord de Force Ouvrière pour utiliser son site : à conserver par écrit. Les photos se chargent depuis son site. Les conditions de franceinfo interdisent l'accès automatisé pour réutiliser ses contenus sans accord écrit, et celles d'horoscope.fr sont à confirmer : à régler avant la mise en service.
- Démonstration : l'onglet Actualité n'appelle aucun site, car un aperçu peut ne pas joindre les sites externes. La météo y est fictive. Les trois titres sont une copie figée du 6 décembre 2026, sans photo, à actualiser à la main dans `web/app.js` (`TITRES_COPIES`). Les trois articles de Force Ouvrière viennent du fichier `web/force-ouvriere.json`, comme en service. L'adresse `?infos=reelles` rétablit les appels réels, pour les tests.
- Pastille sur l'onglet Info CSE : elle compte les actualités publiées ou modifiées depuis la dernière ouverture de l'onglet, sur cet appareil. Le repère est gardé dans le stockage local du navigateur (clé `espace-cse-vu-actus-<identifiant>`) et n'est jamais envoyé au serveur : une personne qui se connecte sur un autre appareil voit la pastille là aussi. Une correction d'une actualité déjà publiée la fait compter comme nouvelle, faute de date de publication dans la table `actualites`.
- Ne jamais committer de liste nominative. Le `.gitignore` exclut les fichiers `.csv`.
- Les étapes de mise en service n'ont pas encore été exécutées contre un projet Supabase réel.
