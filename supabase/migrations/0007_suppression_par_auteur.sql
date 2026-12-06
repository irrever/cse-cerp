-- Espace CSE, suppression par l'auteur : une personne peut supprimer ses propres questions, répondues ou non.
-- La réponse part avec la question (cascade, 0004). Le fichier joint se retire avec la règle de stockage de 0005
-- (le dossier de l'auteur). À exécuter après 0006_notifications.sql. Aucun redéploiement de fonction n'est nécessaire.

drop policy if exists "demandes : suppression par l'auteur" on public.demandes;
create policy "demandes : suppression par l'auteur" on public.demandes
  for delete to authenticated
  using (membre_id = public.mon_membre_id());
