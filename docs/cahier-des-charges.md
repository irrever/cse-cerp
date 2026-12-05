# Espace CSE : cahier des charges, version 1

## 1. Objet

Application installable sur le téléphone du personnel. Elle rassemble ce qui est aujourd'hui diffusé par affichettes et sur le site des offres du CSE : actualités, événements et offres partenaires.

## 2. Utilisateurs

| Rôle | Nombre | Peut |
|---|---|---|
| Salarié | environ 120 | consulter les actualités et les offres |
| Élu éditeur | une dizaine | publier, modifier, dépublier et supprimer actualités et offres |
| Administrateur | 2 | gérer les personnes, leurs codes, leurs rôles et leur statut |

## 3. Accès

- Chaque personne reçoit une carte nominative, remise en main propre. La carte porte un identifiant (6 caractères) et un code d'activation (8 caractères).
- Premier accès : identifiant et code d'activation, puis choix d'un code personnel à 6 chiffres.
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

## 6. Données traitées

- Personnes : identifiant, nom, prénom, rôle, statut.
- Contenus publiés, avec leur auteur.
- Hors périmètre : e-mail, téléphone, adresse, matricule, salaire, appartenance syndicale.
- Aucune statistique de lecture nominative.

## 7. Hors version 1

- Demande de conseil en cas de litige.
- Contact avec un représentant syndical (inscription volontaire, ouverte à toutes les organisations).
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
