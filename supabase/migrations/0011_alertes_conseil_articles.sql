-- Alertes sur le téléphone pour le Conseil CSE et les articles d’Info CSE (migration 0011).
-- Un drapeau par élément, posé avant l’envoi en une seule écriture : une alerte ne part qu’une fois.
-- Rien d’autre ne change : pas de nouvelle table, aucun droit modifié. La fonction « alertes » écrit ces drapeaux
-- avec la clé « service_role », comme pour les congés.

alter table public.demandes add column if not exists alerte_le timestamptz;
alter table public.reponses_demandes add column if not exists alerte_le timestamptz;
alter table public.actualites add column if not exists alerte_le timestamptz;
