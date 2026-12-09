-- Droits de la clé « service_role » pour les alertes d’Info CSE et du Conseil CSE.
-- La fonction alertes lit et met à jour ces tables avec cette clé, comme pour la liste du personnel (migration 0008)
-- et les congés (migration 0010).
-- Sur un projet récent, la clé n’y a pas accès par défaut. Sans ces droits, la lecture de l’article échoue sans message :
-- la fonction répond « Article introuvable » (403) à chaque publication, et aucune alerte ne part.
-- Cette clé contourne les règles de sécurité des lignes (RLS) ; elle n’est utilisée que côté serveur, par la fonction.
grant select, update on public.actualites to service_role;
grant select, update on public.demandes, public.reponses_demandes to service_role;
grant select on public.destinataires_demandes to service_role;
