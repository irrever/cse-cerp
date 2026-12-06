-- Espace CSE, pièces jointes aux questions : une photo ou un PDF (par exemple une fiche de paie).
-- À exécuter après 0004_reponses.sql. Les fichiers sont privés : seules la personne qui pose la question
-- et les personnes désignées peuvent les ouvrir, et seulement pour une question à laquelle le fichier est joint.

-- Bucket privé, limité à 5 Mo, aux photos (converties en JPEG par le navigateur) et aux PDF.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pieces-jointes', 'pieces-jointes', false, 5242880, array['image/jpeg', 'application/pdf'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Une question peut porter un fichier : son chemin dans le bucket, et son type.
alter table public.demandes add column if not exists piece_jointe text
  check (piece_jointe is null or char_length(piece_jointe) <= 200);
alter table public.demandes add column if not exists piece_type text
  check (piece_type is null or piece_type in ('image/jpeg', 'application/pdf'));

-- L'envoi ne peut joindre qu'un fichier rangé dans le dossier de son auteur (le dossier porte son identifiant).
drop policy if exists "demandes : envoi" on public.demandes;
create policy "demandes : envoi" on public.demandes
  for insert to authenticated
  with check (
    membre_id = public.mon_membre_id()
    and (piece_jointe is null or piece_jointe like (public.mon_membre_id()::text || '/%'))
  );
grant insert (piece_jointe, piece_type) on public.demandes to authenticated;

-- Vrai si la personne connectée peut ouvrir ce fichier : elle a posé la question à laquelle il est joint,
-- ou elle est désignée pour recevoir les questions.
create or replace function public.peut_lire_piece(p_chemin text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.demandes d
    where d.piece_jointe = p_chemin
      and (d.membre_id = public.mon_membre_id() or public.est_destinataire())
  );
$$;

-- Dépôt : chacun dépose seulement dans son propre dossier, et seulement dans ce bucket.
create policy "pieces : depot" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'pieces-jointes' and name like (public.mon_membre_id()::text || '/%'));

-- Lecture : son propre dossier (pour retrouver ce qu'on vient de déposer), ou un fichier joint à une question
-- que l'on peut lire. Un fichier qui n'est joint à aucune question n'est lisible que par son dépositaire.
create policy "pieces : lecture" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'pieces-jointes'
    and (name like (public.mon_membre_id()::text || '/%') or public.peut_lire_piece(name))
  );

-- Suppression : son propre dossier, ou une personne désignée pour un fichier joint à une question.
-- Le fichier part avec la question. Un fichier joint à aucune question ne se retire que par son dépositaire.
create policy "pieces : suppression" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'pieces-jointes'
    and (
      name like (public.mon_membre_id()::text || '/%')
      or (public.est_destinataire() and exists (select 1 from public.demandes d where d.piece_jointe = name))
    )
  );

revoke execute on function public.peut_lire_piece(text) from public, anon;
grant execute on function public.peut_lire_piece(text) to authenticated;
