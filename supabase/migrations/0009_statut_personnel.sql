-- Espace CSE, statut du personnel : la fonction exercée dans l'entreprise (directeur, préparateur de commandes, etc.).
-- À exécuter après 0008_droits_service_role.sql. La personne le choisit à la création de son compte ; un administrateur
-- peut le modifier dans « Salariés ». Le statut ne donne aucun droit : les droits restent ceux du rôle.
-- Les personnes déjà inscrites n'ont pas de statut (null) jusqu'à ce qu'un administrateur le renseigne.
-- La liste est la même que dans web/app.js (STATUTS) et supabase/functions/_shared/statuts.ts.

alter table public.membres add column if not exists statut_personnel text;

alter table public.membres drop constraint if exists membres_statut_personnel_check;
alter table public.membres add constraint membres_statut_personnel_check check (statut_personnel in (
  'chauffeur_livreur', 'chef_equipe', 'commercial', 'directeur', 'pharmacien', 'preparateur_commandes',
  'receptionnaire', 'responsable_exploitation', 'responsable_pharmacien', 'secretaire', 'standardiste'
));
