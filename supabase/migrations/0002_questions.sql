-- Espace CSE : questions du personnel adressées aux personnes désignées.
-- À exécuter après 0001_init.sql. Les personnes désignées sont choisies par un administrateur
-- et peuvent changer à tout moment. Le formulaire ne demande aucune appartenance syndicale.

-- Identité de la personne connectée, sans accès aux fiches des autres.
create or replace function public.mon_membre_id()
returns uuid language sql stable security definer set search_path = public as $$
  select m.id from public.membres m where m.user_id = auth.uid() and m.actif;
$$;

create or replace function public.mon_nom_complet()
returns text language sql stable security definer set search_path = public as $$
  select m.prenom || ' ' || m.nom from public.membres m where m.user_id = auth.uid();
$$;

-- Personnes désignées pour recevoir les questions : une ligne par personne désignée.
create table if not exists public.destinataires_demandes (
  membre_id uuid primary key references public.membres (id) on delete cascade,
  ajoute_le timestamptz not null default now()
);

-- Questions. L'auteur est noté à l'envoi : la personne désignée le voit
-- sans pouvoir lire la fiche de l'auteur.
create table if not exists public.demandes (
  id uuid primary key default gen_random_uuid(),
  membre_id uuid not null default public.mon_membre_id() references public.membres (id) on delete cascade,
  auteur text not null default public.mon_nom_complet(),
  sujet text not null check (sujet in ('droit_travail', 'fiche_paie', 'autre')),
  question text not null check (char_length(question) between 1 and 2000),
  disponibilites text not null default '' check (char_length(disponibilites) <= 300),
  traitee boolean not null default false,
  cree_le timestamptz not null default now()
);

create or replace function public.est_destinataire()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.destinataires_demandes d where d.membre_id = public.mon_membre_id()
  );
$$;

alter table public.destinataires_demandes enable row level security;
alter table public.demandes enable row level security;

-- Désignations : chacun voit s'il est désigné ; les administrateurs voient toutes les désignations.
create policy "destinataires : lecture" on public.destinataires_demandes
  for select to authenticated
  using (public.est_admin() or membre_id = public.mon_membre_id());
create policy "destinataires : ajout" on public.destinataires_demandes
  for insert to authenticated
  with check (public.est_admin());
create policy "destinataires : retrait" on public.destinataires_demandes
  for delete to authenticated
  using (public.est_admin());

-- Questions : tout membre actif envoie la sienne. Seules les personnes désignées les lisent,
-- les marquent comme traitées et les suppriment.
create policy "demandes : envoi" on public.demandes
  for insert to authenticated
  with check (membre_id = public.mon_membre_id());
create policy "demandes : lecture" on public.demandes
  for select to authenticated
  using (public.est_destinataire());
create policy "demandes : traitement" on public.demandes
  for update to authenticated
  using (public.est_destinataire()) with check (public.est_destinataire());
create policy "demandes : suppression" on public.demandes
  for delete to authenticated
  using (public.est_destinataire());

-- Droits de base : aucun accès pour les visiteurs ; à l'envoi, seules les colonnes saisies
-- par la personne sont autorisées ; au traitement, seule la case « traitée » est modifiable.
revoke all on public.destinataires_demandes, public.demandes from anon, authenticated;
grant select, insert, delete on public.destinataires_demandes to authenticated;
grant select, delete on public.demandes to authenticated;
grant insert (sujet, question, disponibilites) on public.demandes to authenticated;
grant update (traitee) on public.demandes to authenticated;

revoke execute on function public.mon_membre_id(), public.mon_nom_complet(), public.est_destinataire()
  from public, anon;
grant execute on function public.mon_membre_id(), public.mon_nom_complet(), public.est_destinataire()
  to authenticated;
