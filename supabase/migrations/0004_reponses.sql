-- Espace CSE, réponses aux questions : une personne désignée répond à l'auteur de la question, et à lui seul.
-- À exécuter après 0001_init.sql, 0002_questions.sql et 0003_inscription.sql.

-- Une question reçoit « répondue » dès qu'une réponse est envoyée. Les autres personnes désignées
-- voient ce repère, jamais le texte de la réponse.
alter table public.demandes add column if not exists repondue boolean not null default false;

-- Une seule réponse par question. Le nom de la personne qui a répondu est recopié à l'envoi :
-- l'auteur garde sa réponse même si la fiche de cette personne est supprimée ensuite.
create table if not exists public.reponses_demandes (
  demande_id uuid primary key references public.demandes (id) on delete cascade,
  membre_id uuid references public.membres (id) on delete set null,
  repondant text not null,
  texte text not null check (char_length(texte) between 1 and 2000),
  cree_le timestamptz not null default now()
);
create index if not exists reponses_demandes_membre_idx on public.reponses_demandes (membre_id);

-- Vrai si la personne connectée a posé la question demande_id.
create or replace function public.est_auteur_demande(p_demande uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.demandes d where d.id = p_demande and d.membre_id = public.mon_membre_id()
  );
$$;

alter table public.reponses_demandes enable row level security;

-- La réponse se lit seulement par son auteur et par la personne qui a répondu.
create policy "reponses : lecture" on public.reponses_demandes
  for select to authenticated
  using (membre_id = public.mon_membre_id() or public.est_auteur_demande(demande_id));

-- L'auteur d'une question la lit, avec son état et sa réponse.
create policy "demandes : lecture par l'auteur" on public.demandes
  for select to authenticated
  using (membre_id = public.mon_membre_id());

-- Envoi d'une réponse : seule une personne désignée répond, à une question qu'elle n'a pas posée,
-- et une seule fois. La question est alors marquée répondue et traitée.
create or replace function public.repondre_demande(p_demande uuid, p_texte text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_membre uuid := public.mon_membre_id();
  v_auteur uuid;
  v_texte text := btrim(coalesce(p_texte, ''));
begin
  if v_membre is null or not public.est_destinataire() then
    raise exception 'Seule une personne désignée peut répondre à une question.';
  end if;
  if char_length(v_texte) not between 1 and 2000 then
    raise exception 'La réponse doit comporter entre 1 et 2000 caractères.';
  end if;
  select d.membre_id into v_auteur from public.demandes d where d.id = p_demande for update;
  if not found then
    raise exception 'Cette question n''existe plus.';
  end if;
  if v_auteur = v_membre then
    raise exception 'On ne répond pas à sa propre question.';
  end if;
  if exists (select 1 from public.reponses_demandes r where r.demande_id = p_demande) then
    raise exception 'Cette question a déjà reçu une réponse.';
  end if;
  insert into public.reponses_demandes (demande_id, membre_id, repondant, texte)
    values (p_demande, v_membre, public.mon_nom_complet(), v_texte);
  update public.demandes set repondue = true, traitee = true where id = p_demande;
end;
$$;

-- Droits : la réponse ne s'écrit que par la fonction ; « répondue » ne se modifie pas directement.
revoke all on public.reponses_demandes from anon, authenticated;
grant select on public.reponses_demandes to authenticated;

revoke update on public.demandes from authenticated;
grant update (traitee) on public.demandes to authenticated;

revoke execute on function public.est_auteur_demande(uuid), public.repondre_demande(uuid, text)
  from public, anon;
grant execute on function public.est_auteur_demande(uuid), public.repondre_demande(uuid, text)
  to authenticated;
