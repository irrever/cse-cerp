-- Espace CSE, version 1 : tables, droits d'accès (RLS) et stockage des images.
-- À exécuter une fois dans l'éditeur SQL du projet Supabase.

-- Personnes : une ligne par personne, reliée à un compte d'authentification.
create table if not exists public.membres (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  identifiant text not null unique,
  nom text not null,
  prenom text not null,
  role text not null default 'salarie' check (role in ('salarie', 'editeur', 'admin')),
  actif boolean not null default true,
  doit_changer_code boolean not null default true,
  cree_le timestamptz not null default now()
);

create table if not exists public.actualites (
  id uuid primary key default gen_random_uuid(),
  titre text not null,
  texte text not null default '',
  lieu text not null default '',
  date_evenement timestamptz,
  media_path text,
  publie boolean not null default false,
  auteur_user_id uuid default auth.uid() references auth.users (id) on delete set null,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

create table if not exists public.offres (
  id uuid primary key default gen_random_uuid(),
  partenaire text not null,
  titre text not null,
  description text not null default '',
  url text not null default '',
  valable_jusqu_au date,
  media_path text,
  publie boolean not null default false,
  auteur_user_id uuid default auth.uid() references auth.users (id) on delete set null,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

-- Fonctions d'aide aux règles d'accès.
create or replace function public.est_membre_actif()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membres m where m.user_id = auth.uid() and m.actif);
$$;

create or replace function public.est_editeur()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.membres m
    where m.user_id = auth.uid() and m.actif and m.role in ('editeur', 'admin')
  );
$$;

create or replace function public.est_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.membres m
    where m.user_id = auth.uid() and m.actif and m.role = 'admin'
  );
$$;

create or replace function public.valider_nouveau_code()
returns void language sql security definer set search_path = public as $$
  update public.membres set doit_changer_code = false where user_id = auth.uid();
$$;

-- Règles d'accès.
alter table public.membres enable row level security;
alter table public.actualites enable row level security;
alter table public.offres enable row level security;

-- Personnes : chacun voit sa fiche, les administrateurs voient toutes les fiches.
-- Aucune écriture directe : tout passe par la fonction admin-membres.
create policy "membre : voit sa fiche" on public.membres
  for select to authenticated
  using (user_id = auth.uid() or public.est_admin());

-- Actualités.
create policy "actualites : lecture" on public.actualites
  for select to authenticated
  using ((publie and public.est_membre_actif()) or public.est_editeur());
create policy "actualites : ajout" on public.actualites
  for insert to authenticated
  with check (public.est_editeur() and auteur_user_id = auth.uid());
create policy "actualites : modification" on public.actualites
  for update to authenticated
  using (public.est_editeur()) with check (public.est_editeur());
create policy "actualites : suppression" on public.actualites
  for delete to authenticated
  using (public.est_editeur());

-- Offres.
create policy "offres : lecture" on public.offres
  for select to authenticated
  using ((publie and public.est_membre_actif()) or public.est_editeur());
create policy "offres : ajout" on public.offres
  for insert to authenticated
  with check (public.est_editeur() and auteur_user_id = auth.uid());
create policy "offres : modification" on public.offres
  for update to authenticated
  using (public.est_editeur()) with check (public.est_editeur());
create policy "offres : suppression" on public.offres
  for delete to authenticated
  using (public.est_editeur());

-- Droits de base : rien pour les visiteurs non connectés.
revoke all on public.membres, public.actualites, public.offres from anon, authenticated;
grant select on public.membres to authenticated;
grant select, insert, update, delete on public.actualites, public.offres to authenticated;

revoke execute on function public.est_membre_actif(), public.est_editeur(), public.est_admin(),
  public.valider_nouveau_code() from public, anon;
grant execute on function public.est_membre_actif(), public.est_editeur(), public.est_admin(),
  public.valider_nouveau_code() to authenticated;

-- Stockage des images : bucket privé, lecture réservée aux personnes actives.
insert into storage.buckets (id, name, public) values ('medias', 'medias', false)
on conflict (id) do nothing;

create policy "medias : lecture" on storage.objects
  for select to authenticated
  using (bucket_id = 'medias' and public.est_membre_actif());
create policy "medias : ajout" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'medias' and public.est_editeur());
create policy "medias : suppression" on storage.objects
  for delete to authenticated
  using (bucket_id = 'medias' and public.est_editeur());
