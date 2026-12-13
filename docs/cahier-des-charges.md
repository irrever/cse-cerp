# Espace CSE : cahier des charges, version 1

## 1. Objet

Application installable sur le téléphone du personnel de l’entreprise. Elle rassemble ce qui est aujourd'hui diffusé par affichettes et sur le site des offres du CSE : actualités, événements et offres partenaires. Elle permet aussi d'envoyer une demande aux élus désignés.

## 2. Utilisateurs

| Rôle | Nombre | Peut |
|---|---|---|
| Salarié | environ 120 | consulter les actualités et les offres, envoyer une demande, lire la réponse qui lui est faite |
| Élu éditeur | une dizaine | publier, modifier, dépublier et supprimer actualités et offres |
| Administrateur | 2 | gérer la liste du personnel, réinitialiser un compte, désigner, changer les rôles et les statuts |

Une personne désignée reçoit les demandes du personnel et y répond. Un administrateur la désigne, quel que soit son rôle, parmi les personnes ayant créé leur compte. Il peut retirer la désignation à tout moment, par exemple après un vote du personnel. Sa réponse est envoyée à l'auteur de la demande, et à lui seul. Les autres personnes désignées voient seulement que la demande a été répondue, jamais le texte de la réponse.

Les demandes de congé vont aux personnes au statut « Responsable d’exploitation ». Elles y répondent, et peuvent fermer des dates aux congés. Plusieurs peuvent répondre : la première réponse compte.

## 3. Accès

- Toute personne figurant sur la liste du personnel crée elle-même son compte. Il n'y a ni carte, ni identifiant, ni code d'activation.
- La seule condition est de figurer sur la liste, ajoutée par un administrateur. Un nom absent de la liste ne peut pas créer de compte.
- L'affiche d'inscription, affichée au travail, contient un QR code qui ouvre la page de création de compte. Ce QR code ne porte aucun code.
- Le même QR code se trouve dans « Salariés » : l'administrateur l'envoie à une personne qui n'a pas encore créé son compte, ou le lui fait faire scanner.
- La création demande le nom, le prénom et un code personnel à 6 chiffres, choisi par la personne. Le code n'est jamais affiché ni enregistré en clair.
- La connexion se fait ensuite avec le nom, le prénom et le code personnel. La case « Rester connecté sur cet appareil », cochée par défaut, garde la session sur ce téléphone : décochée, la personne se reconnecte à chaque ouverture de l'application. Après la création du compte, la personne reste connectée sur ce téléphone.
- Un compte par personne. Une personne qui a déjà un compte, ou qui ne figure pas sur la liste, reçoit le même message de refus. La réponse ne révèle ni la présence sur la liste, ni l'existence d'un compte.
- Pas de réinitialisation en ligne. Un administrateur réinitialise le compte, et la personne recrée le sien avec le QR code.
- Les identifiants ne reprennent pas les matricules RH.
- Deux personnes portant le même nom et le même prénom ne peuvent pas être distinguées.

## 4. Gestion des personnes

- Ajout d'une personne, avec son rôle. Le QR code d'inscription, commun à tous, reste affiché dans « Salariés ».
- Ajout par liste au format `NOM;Prénom`, 100 personnes au maximum par envoi. Les intérimaires et CDD suivent la même procédure.
- Chaque personne est marquée « Pas encore créé » ou « Créé ».
- Réinitialisation : supprime le compte et la désignation pour recevoir les demandes. La personne recrée son compte avec le QR code.
- Désactivation (réversible) ou suppression (définitive) au départ d'une personne.
- Un administrateur ne peut pas modifier son propre rôle ni son propre statut, ni se réinitialiser, ni se supprimer.

## 5. Contenus

- **Actualités et événements** : titre, texte, date et heure, lieu, image, publication ou brouillon. Ils remplacent les affichettes.
- **Force Ouvrière**, en bas de l'onglet Info CSE, après les actualités du CSE : un bloc avec trois articles du site du syndicat, dont le plus récent en tête et deux autres qui tournent à chaque mise à jour (titre, date, photo, lien vers l'article), et un lien vers son site. Ces articles sont relevés automatiquement toutes les deux heures, et ne comptent pas pour la pastille. Accord de Force Ouvrière pour utiliser son site, déclaré par le CSE : à conserver par écrit.
- **Onglet Actualité**, distinct d’Info CSE, qui réunit dans cet ordre : la météo de huit villes de la région (Dijon, Beaune, Avallon, Langres, Chaumont, Dole, Châtillon-sur-Seine, Gray), avec une icône, la température actuelle et les températures mini et maxi du jour ; les titres du jour de franceinfo (trois titres, chacun relié à son article) ; un horoscope du jour : le ciel du zodiaque (les douze signes sur un cercle) et la grille des douze signes avec leurs dates, qui sont tous des liens vers horoscope.fr. Les données sont mises à jour au plus une fois par heure. Un clic ouvre la page du site concerné, dans un nouvel onglet. Ces informations ne demandent aucun compte.
- **Barre du bas**, pour tout le monde : Actualité, Info CSE, Avantage CSE, Congés, Conseil CSE. L’application s’ouvre sur Info CSE. Sur Info CSE, une pastille rouge indique le nombre d’actualités publiées ou modifiées depuis la dernière ouverture de l’onglet sur cet appareil ; un brouillon ne compte pas. La première ouverture sur un appareil ne compte rien.
- **En haut de l’écran** : pour les administrateurs, Salariés, sous l’enveloppe, dans l’angle bas à gauche ; pour les élus éditeurs, Publier, sous « Quitter », dans l’angle bas à droite. Ces boutons concernent les personnes ciblées : ils ne sont pas dans la barre du bas.
- **Offres partenaires** : partenaire, titre, description, image, lien vers le site du CSE, date limite. Le détail reste sur le site.
- **Boutique du partenaire** : la boutique d’Accès Culture, partenaire du CSE dont le CSE paie les services, occupe toute la hauteur de l’onglet Avantage CSE, entre l’en-tête et la barre du bas, sous le nom « Culture ». Dans cet onglet, l’en-tête de l’appli est réduit : logo plus petit, ligne du nom retirée. On la parcourt sans quitter l’appli : seule la boutique défile. Un bouton l’ouvre dans un nouvel onglet, pour acheter ou si une page ne s’affiche pas bien. Si des offres sont publiées dans cet onglet, la boutique garde une hauteur fixe et les offres s’affichent en dessous. L’accord du partenaire pour cet affichage a été validé. Son adresse est dans `web/config.js`, sous `siteOffres`.
- Les brouillons ne sont visibles que des élus éditeurs.
- **Demandes du personnel** : sujet (droit du travail, fiche de paie, autre), demande, disponibilités pour un échange (facultatif), choisies dans un petit calendrier : des jours touchés, une heure par jour, huit jours au plus. Seules les personnes désignées les lisent, y répondent et les marquent comme traitées. L’auteur d’une demande, comme une personne désignée, peut la supprimer, répondue ou non ; la réponse part avec elle. Une demande ne reçoit qu'une réponse, envoyée à son auteur et à lui seul ; elle ne peut plus être modifiée. Les demandes reçues s'ouvrent depuis une enveloppe en haut de l'écran, qui indique le nombre de demandes non traitées. L'auteur d'une demande reçoit une enveloppe, un volet et une pastille sur l'onglet Conseil CSE quand une réponse arrive ; la personne désignée reçoit une enveloppe et un volet quand une demande nouvelle arrive. Le volet, qui apparaît en bas de l’écran, se referme seul au bout de 12 secondes, ou à la demande ; l’enveloppe et la pastille restent jusqu’à la lecture. Chaque demande forme son propre bloc, et sa réponse s'affiche dans un bloc distinct. Un administrateur ne les lit que s’il est désigné lui-même. Le formulaire ne demande aucune appartenance syndicale. Une demande peut joindre une seule pièce : une photo ou un PDF, 50 Mo au maximum. Elle est visible de son auteur et de toutes les personnes désignées.

- **Congés** (onglet Congés) : chaque personne demande un congé dans un calendrier du mois : elle touche le premier jour, puis le dernier. Le type est « congés payés » ou « congé sans solde ». Des heures d’absence peuvent être données, au quart d’heure, entre 5 h 00 et 20 h 30 (de 11 h 00 à 16 h 30, par exemple), par deux et pour une seule journée ; sans heures, la journée est entière. Le motif est facultatif. La demande part aux personnes au statut « Responsable d’exploitation ». La première réponse compte, et les autres voient la demande comme traitée. Une réponse peut porter un message facultatif, accord ou refus. L’auteur voit la réponse, avec le nom de la personne qui a répondu ; il peut annuler une demande en attente. Un responsable ne répond pas à sa propre demande : s’il est seul à ce statut, personne ne reçoit la demande, et l’auteur en est averti. Les jours fermés sont hachurés dans le calendrier, et ne peuvent plus être demandés. Un responsable ferme des dates, avec un motif facultatif, et peut les rouvrir. Il touche les jours à fermer dans un calendrier, un par un ou une semaine entière (le numéro de la semaine, à gauche) ; chaque suite de jours devient une période. La case « Prévenir tout le personnel », décochée par défaut, envoie une alerte à tout le personnel ; c’est alors seulement que le motif est montré au personnel. Les alertes sur le téléphone : une demande alerte les responsables, une réponse alerte son auteur, une fermeture annoncée alerte tout le personnel. Leur texte est générique : ni nom, ni date. Elles partent après l’enregistrement : si une alerte échoue, la demande ou la réponse reste enregistrée.

## 6. Données traitées

- Salariés : identifiant, nom, prénom, rôle, statut, compte créé ou non, désignation pour recevoir les demandes.
- Comptes : une adresse technique qui n'est jamais un courriel réel, et le code personnel, conservé sous forme d'empreinte par le service d'authentification et jamais affiché.
- Demandes : auteur, sujet, texte, disponibilités, état (traitée ou non, répondue ou non), date. Elles sont supprimées avec la personne qui les a envoyées, et leur auteur peut les supprimer à tout moment. Une pièce jointe (photo ou PDF) est rangée dans un espace privé : elle part avec sa demande, ou avec la personne qui l'a déposée.
- Réponses : texte, date et nom de la personne qui a répondu. Elles ne sont lisibles que par l'auteur de la demande et par la personne qui a répondu. Elles sont supprimées avec la demande. Si la personne qui a répondu est supprimée, la réponse reste à l'auteur.
- Dates de visite : pour chaque personne, la date où elle a ouvert pour la dernière fois « Mes demandes » et la boîte des demandes reçues. Elles ne servent qu'à signaler les nouveautés. Seule la personne peut les lire : aucun autre membre, administrateur compris, ne les voit. Elles sont supprimées avec la personne.
- Congés : type, dates, heures d’absence facultatives, motif, nombre de jours calculé, état (en attente, acceptée, refusée, annulée), date de décision, réponse facultative et nom de la personne qui a répondu. L’auteur voit ses demandes ; les responsables d’exploitation voient les demandes à valider des autres. Les demandes sont supprimées avec la personne qui les a faites. L’auteur peut retirer ses demandes annulées depuis « Mes demandes ». Si la personne qui a répondu est supprimée, la réponse reste à l’auteur, sans son nom.
- Périodes fermées : dates, motif, annonce ou non, date de l’alerte, réouverture éventuelle. Le motif n’est montré au personnel que si la fermeture est annoncée.
- Abonnements aux alertes : l’adresse que le navigateur fournit pour ce téléphone, et les deux clés de chiffrement de l’abonnement. Ils sont supprimés avec la personne, à la désactivation des alertes, ou quand le service de notification les déclare périmés (réponse 404 ou 410).
- Repère des actualités vues : une date par personne et par appareil, gardée dans le stockage local du navigateur, pour la pastille d’Actualités. Elle n’est jamais envoyée au serveur.
- Durée de conservation des demandes : proposition de six mois après traitement, pas encore automatisée.
- Contenus publiés, avec leur auteur.
- Hors périmètre : e-mail, téléphone, adresse, matricule, salaire, appartenance syndicale.
- Aucune statistique de lecture nominative.

## 7. Hors version 1

- Demande de conseil en cas de litige.
- Enregistrement de l’appartenance syndicale, ou d’une inscription auprès d’un représentant : donnée sensible, hors version 1. Les demandes passent par le menu « Conseil CSE », sans indication d’organisation.
- Fiches sur le droit du travail (à décider : version 1 ou version 2).
- Les avis ne s'affichent que dans l'application, relevés toutes les 60 secondes et au retour sur l'application.
- Modification ou retrait d'une réponse déjà envoyée.
- Échange de plusieurs messages sur une même demande.
- Validation à deux pour publier (possible en version 2).

## 8. Technique

- Application web installable sur l'écran d'accueil (iPhone et Android), sans passage par un store. Sur téléphone, une fenêtre invite à l'installer tant qu'elle ne l'est pas : Android propose un bouton, iPhone donne les trois étapes. « Plus tard » la ferme pour la visite ; « Ne plus afficher » la retire sur ce téléphone.
- Base de données, comptes et images : Supabase, projet dédié, région Europe.
- Infos du jour : franceinfo (titres et photos), Open-Meteo (météo), horoscope.fr (liens seulement), Force Ouvrière (trois articles et leur photo, relevés dans `web/force-ouvriere.json`), sans compte ni clé. L’application n’envoie à Open-Meteo que les coordonnées de sept villes, sans nom ni identifiant ; chaque site reçoit l’adresse de connexion de l’appareil, comme tout site web. Conditions d’usage à régler avant la mise en service : Open-Meteo, gratuit pour un usage non commercial seulement, avec mention de la source ; franceinfo, dont les conditions interdisent l’accès automatisé pour réutiliser ses contenus sans accord écrit ; Force Ouvrière, dont le site interdit la reproduction sans accord préalable : le CSE déclare avoir cet accord, à conserver par écrit. Sans cet accord, il faudrait revenir au lien seul.
- Création de compte : fonction serveur `inscrire`, appelée sans connexion. Elle ne crée un compte que pour une personne figurant sur la liste et n'ayant pas encore de compte. Elle ne précise jamais la raison d'un refus. À la création, la personne choisit son statut dans la liste (chauffeur-livreur, chef d’équipe, commercial, directeur, pharmacien, préparateur de commandes, réception, responsable d’exploitation, responsable pharmacien, secrétaire, standardiste) ; un administrateur peut le modifier dans « Salariés ». Le statut ne donne aucun droit.
- Gestion des personnes : fonction serveur `admin-membres`, réservée aux administrateurs.
- Réponses aux demandes : écrites par la fonction de la base `repondre_demande`, qui refuse elle-même : une personne non désignée, sa propre demande, une seconde réponse, un texte vide ou de plus de 2000 caractères.
- Avis dans l'application : fonctions de la base `avis_questions` (nombres seulement) et `marquer_vu` (date de visite de la personne connectée). L'application les appelle à l'ouverture de l'écran et toutes les 60 secondes.
- Les clés d'administration restent côté serveur : aucune n'est présente dans le navigateur.
- Pièces jointes aux demandes : bucket privé `pieces-jointes`, 50 Mo, photos (JPEG, réduites à 2000 px) et PDF. Une adresse temporaire d'une heure ne donne accès qu'à l'auteur de la demande et aux personnes désignées, et seulement pour une demande à laquelle le fichier est joint. La suppression d'une demande retire son fichier ; la suppression d'une personne (fonction `admin-membres`) retire tous ses fichiers.
- Le QR code est généré dans le navigateur : aucun service externe ne reçoit les liens ni les noms.
- Nom de l'application (« Espace CSE ») : réglé dans `web/config.js`. Le logo de la société (`web/logo-cerp.png`) est affiché centré en haut de l’en-tête, puis le titre en capitales dessous, « CSE » en vert du logo. Sur l’écran principal, le nom et la fonction de la personne sont sous le titre. Le même en-tête ouvre l’écran de connexion (avec la phrase d’aide sous le titre), l’écran « Créer mon compte » et l’affiche imprimée. Le nom de la société n’est écrit nulle part à l’écran : le logo le porte.
- Congés : tables `conges`, `periodes_fermees` et `abonnements_push` (migration `0010_conges.sql`), sans règle d’accès directe : l’application n’y accède que par les fonctions de la base. Le décompte, les règles et les droits sont écrits dans la base, qui refuse les demandes non conformes : jour passé, dates fermées, chevauchement avec une autre demande, heures hors de 5 h 00 à 20 h 30 ou non au quart d’heure, heures incomplètes ou sur plusieurs jours, aucun jour ouvré, réponse déjà donnée, réponse à sa propre demande, personne qui n’est pas responsable. Fonctions appelées par l’application : `mes_conges`, `conges_a_valider`, `demander_conge`, `repondre_conge`, `annuler_conge`, `marquer_reponses_vues`, `periodes_fermees_actives`, `fermer_periode`, `rouvrir_periode`, `enregistrer_abonnement`, `supprimer_abonnement`, `avis_conges`. `web/conges.js` ne sert qu’à l’aperçu.
- Congés, jours ouvrés : les samedis sont travaillés dans l’entreprise, donc ils comptent comme des jours ouvrés. Une demande peut porter sur un samedi, que le responsable accepte ou refuse comme les autres. Les dimanches, les onze jours fériés nationaux et les jours fermés ne se comptent pas.
- Alertes : fonction serveur `alertes`, qui vérifie le jeton et n’accepte que l’appel de la personne concernée (auteur d’une demande, personne qui a répondu, personne qui a annoncé la fermeture, éditeur qui publie un article). Elle envoie à des personnes actives, avec un texte générique, et retire les abonnements expirés. Les clés d’alerte sont dans les secrets du projet, créées par `scripts/generer-cles-push.mjs`. Le chiffrement et la signature (RFC 8291 et RFC 8292) sont écrits sans bibliothèque externe, et testés contre un déchiffrement indépendant (`tests/push.test.mjs`). Un clic sur l’alerte ouvre l’appli à la rubrique Congés.
- Démonstration : mode autonome avec données fictives, pour valider le parcours avant la mise en service. Dans la démonstration, l'onglet Info / météo n'appelle aucun site : la météo est fictive, et les titres sont une copie figée du 6 décembre 2026, sans photo. L'adresse `?infos=reelles` rétablit les appels réels, pour les tests.

## 9. Points ouverts

- Nom définitif de l'application et nom de domaine.
- Adresse du site des offres, pour les liens.
- Hébergement de la version en ligne.
- Comptes Supabase et domaine, au nom du CSE.
- Charte de publication, rédigée par le CSE.
- Fiches de paie en pièce jointe : une fiche de paie contient le salaire, donnée listée hors périmètre en section 6. Faut-il autoriser ces pièces, les limiter, ou les refuser ? Décision à prendre avant la mise en service.
- Pièces jointes : photos et PDF seulement, 50 Mo au maximum, une seule pièce par demande. À valider.
- Conservation des pièces jointes : elles suivent la demande, donc la même proposition de six mois après traitement, pas encore automatisée.
- Création de compte : faut-il qu'un administrateur valide chaque inscription ? C'est plus sûr, mais plus lourd pour les administrateurs.
- Premier à s'inscrire : une personne qui connaît le nom d'un collègue peut créer son compte avant lui. La réinitialisation permet de corriger ensuite. Un jeton à usage unique serait plus solide : point à trancher.
- Liste des personnes désignées pour recevoir les demandes : faut-il l'afficher aux salariés, pour la transparence ?
- Sujets des demandes : à valider.
- Une demande ne reçoit qu'une réponse. Faut-il permettre un échange de plusieurs messages ?
- Connexion sur iPhone : l'application installée et Safari ont en général des mémoires séparées. À vérifier sur un appareil réel.
- Congés, journée de 7 heures, base d’une absence partielle : à confirmer avec la direction et le CSE, car tout le décompte en dépend.
- Congés, jours fériés : le Vendredi saint et le 26 décembre comptent comme jours ouvrés, n’étant fériés que dans une partie du pays. À confirmer.
- Congés : un responsable seul à son statut ne reçoit pas ses propres demandes, qui vont à personne. Faut-il un suppléant ?
- Congés : le nom de la personne qui répond est montré à l’auteur de la demande. À confirmer.
- Congés : durée de conservation des demandes et des réponses, à fixer comme pour le Conseil CSE.
- Alertes sur le téléphone : jamais essayées sur un téléphone réel ni sur un projet Supabase réel. À tester avant la mise en service, sur Android et sur iPhone installé à l’écran d’accueil (iOS 16.4 ou plus récent).