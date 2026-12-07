-- Alertes sur le téléphone pour le Conseil CSE et les articles d’Info CSE (migration 0011).
-- Un drapeau par élément, posé avant l’envoi en une seule écriture : une alerte ne part qu’une fois.
-- Rien d’autre ne change : pas de nouvelle table, aucun droit modifié. La fonction « alertes » écrit ces drapeaux
-- avec la clé « service_role », comme pour les congés.

alter table public.demandes add column if not exists alerte_le timestamptz;
alter table public.reponses_demandes add column if not exists alerte_le timestamptz;
alter table public.actualites add column if not exists alerte_le timestamptz;

-- Ce qui existe déjà est marqué comme prévenu : corriger un ancien article ne doit pas alerter tout le personnel.
-- Un brouillon reste sans drapeau : sa première publication, elle, alerte.
update public.demandes set alerte_le = now() where alerte_le is null;
update public.reponses_demandes set alerte_le = now() where alerte_le is null;
update public.actualites set alerte_le = now() where publie and alerte_le is null;
