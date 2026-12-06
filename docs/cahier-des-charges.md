# Espace CSE : cahier des charges, version 1

## 1. Objet

Application installable sur le téléphone du personnel. Elle rassemble ce qui est aujourd'hui diffusé par affichettes et sur le site des offres du CSE : actualités, événements et offres partenaires.

## 2. Utilisateurs

| Rôle | Nombre | Peut |
|---|---|---|
| Salarié | environ 120 | consulter les actualités et les offres, envoyer une question |
| Élu éditeur | une dizaine | publier, modifier, dépublier et supprimer actualités et offres |
| Administrateur | 2 | gérer les personnes, leurs codes, leurs rôles et leur statut |

Une personne désignée reçoit les questions du personnel. Un administrateur la désigne, quel que soit son rôle, et peut retirer la désignation à tout moment, par exemple après un vote du personnel.

## 3. Accès

- Chaque personne reçoit une carte nominative, remise en main propre. La carte porte un identifiant (6 caractères) et un code d'activation (8 caractères).
- Premier accès : identifiant et code d'activation, puis choix d'un code personnel à 6 chiffres.
- La carte porte aussi un QR code qui contient les mêmes éléments. Le scanner ouvre l'application et la connexion se fait seule ; il reste à choisir son code personnel.
- Une fois le code personnel choisi, le code de la carte ne sert plus. Scanner à nouveau la carte, sur le même téléphone, indique que le compte existe déjà.
- Un compte par personne. Seul un administrateur crée un compte, à partir de la liste. Une carte perdue se remplace par un nouveau code, sans second compte.
- Le QR code reprend le code d'activation : il vaut la carte elle-même. Les cartes se remettent en main propre.
- Pas de réinitialisation en ligne. Un administrateur génère un nouveau code et réédite la carte.
- Seul un identifiant présent dans la liste peut ouvrir un accès.
- Les identifiants ne reprennent pas les matricules RH.

## 4. Gestion des personnes

- Ajout par liste au format `NOM;Prénom`, 100 personnes au maximum par envoi. Les intérimaires et CDD suivent la même procédure.
- Désactivation (réversible) ou suppression (définitive) au départ d'une personne.
- Un administrateur ne peut pas modifier son propre rôle, ni son propre statut, ni se supprimer.

## 5. Contenus

- **Actualités et événements** : titre, texte, date et heure, lieu, image, publication ou brouillon. Ils remplacent les affichettes.
- **Offres partenaires** : partenaire, titre, description, image, lien vers le site du CSE, date limite. Le détail reste sur le site.
- Les brouillons ne sont visibles que des élus éditeurs.
- **Questions du personnel** : sujet (droit du travail, fiche de paie, autre), question, disponibilités pour un échange (facultatif). Seules les personnes désignées les lisent, les marquent comme traitées et les suppriment. Un administrateur ne les lit que s’il est désigné lui-même. Le formulaire ne demande aucune appartenance syndicale.

## 6. Données traitées

- Personnes : identifiant, nom, prénom, rôle, statut, désignation pour recevoir les questions.
- Questions : auteur, sujet, texte, disponibilités, état (traitée ou non), date. Elles sont supprimées avec la personne qui les a envoyées.
- Durée de conservation des questions : proposition de six mois après traitement, pas encore automatisée.
- Contenus publiés, avec leur auteur.
- Hors périmètre : e-mail, téléphone, adresse, matricule, salaire, appartenance syndicale.
- Aucune statistique de lecture nominative.

## 7. Hors version 1

- Demande de conseil en cas de litige.
- Enregistrement de l’appartenance syndicale, ou d’une inscription auprès d’un représentant : donnée sensible, hors version 1. Les questions passent par le menu « Questions », sans indication d’organisation.
- Fiches sur le droit du travail (à décider : version 1 ou version 2).
- Notifications push.
- Validation à deux pour publier (possible en version 2).

## 8. Technique

- Application web installable sur l'écran d'accueil (iPhone et Android), sans passage par un store.
- Base de données, comptes et images : Supabase, projet dédié, région Europe.
- Gestion des personnes : fonction serveur réservée aux administrateurs. Aucune clé d'administration n'est présente dans le navigateur.
- Démonstration : mode autonome avec données fictives, pour valider le parcours avant la mise en service.

## 9. Points ouverts

- Nom définitif de l'application et nom de domaine.
- Adresse du site des offres, pour les liens.
- Hébergement de la version en ligne.
- Comptes Supabase et domaine, au nom du CSE.
- Charte de publication, rédigée par le CSE.
- Liste des personnes désignées pour recevoir les questions : faut-il l’afficher aux salariés, pour la transparence ?
- Sujets des questions : à valider.
- Connexion sur iPhone : l'application installée et Safari ont en général des mémoires séparées. À vérifier sur un appareil réel.
