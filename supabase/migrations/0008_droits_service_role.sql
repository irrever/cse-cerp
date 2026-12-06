-- Droits de la clé « service_role » sur la liste du personnel.
-- Les fonctions inscrire et admin-membres lisent et modifient la table membres avec cette clé.
-- Sur un projet récent, elle n'a pas ces droits par défaut : sans eux, la fonction échoue avec « permission denied for table membres ».
-- Cette clé contourne les règles de sécurité des lignes (RLS) ; elle n'est utilisée que côté serveur, par les fonctions.
grant select, insert, update, delete on public.membres to service_role;
