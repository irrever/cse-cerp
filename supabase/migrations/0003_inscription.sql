-- Espace CSE, inscription par le personnel : chacun crée son compte à partir du QR code affiché au travail.
-- À exécuter après 0001_init.sql et 0002_questions.sql.

-- Une personne de la liste peut exister avant d'avoir créé son compte.
alter table public.membres alter column user_id drop not null;

-- Supprimer ou réinitialiser un compte retire seulement le lien : la ligne de la liste reste.
alter table public.membres drop constraint if exists membres_user_id_fkey;
alter table public.membres
  add constraint membres_user_id_fkey foreign key (user_id)
  references auth.users (id) on delete set null;

-- Le code personnel est choisi à l'inscription : plus de changement de code à la première connexion.
drop function if exists public.valider_nouveau_code();
alter table public.membres drop column if exists doit_changer_code;

-- Une désignation pour recevoir les questions ne vise qu'une personne ayant créé son compte.
create or replace function public.est_inscrit(p_membre uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membres m where m.id = p_membre and m.user_id is not null);
$$;

drop policy if exists "destinataires : ajout" on public.destinataires_demandes;
create policy "destinataires : ajout" on public.destinataires_demandes
  for insert to authenticated
  with check (public.est_admin() and public.est_inscrit(membre_id));

revoke execute on function public.est_inscrit(uuid) from public, anon;
grant execute on function public.est_inscrit(uuid) to authenticated;
