-- Espace CSE, avis dans l'application : une réponse reçue (auteur), une question nouvelle ou non traitée
-- (personne désignée). À exécuter après 0005_pieces_jointes.sql. Aucune notification sur le téléphone :
-- les avis ne s'affichent que dans l'application.

-- Date de la dernière visite de « Mes questions » et de la boîte des questions reçues, une ligne par personne.
-- Elle ne sert qu'à signaler les nouveautés. Seule la personne la lit : aucun autre membre, administrateur compris.
create table if not exists public.consultations_questions (
  membre_id uuid primary key references public.membres (id) on delete cascade,
  reponses_vues timestamptz,
  questions_vues timestamptz
);

alter table public.consultations_questions enable row level security;

create policy "consultations : lecture par la personne" on public.consultations_questions
  for select to authenticated
  using (membre_id = public.mon_membre_id());

-- Avis de la personne connectée. Seuls des nombres sortent de la base, jamais le contenu des questions.
--   designee : vrai si la personne reçoit les questions ;
--   reponses_nouvelles : réponses reçues à ses questions depuis sa dernière visite de « Mes questions » ;
--   questions_nouvelles et questions_non_traitees : pour une personne désignée, sans les siennes.
create or replace function public.avis_questions()
returns table (
  designee boolean,
  reponses_nouvelles integer,
  questions_nouvelles integer,
  questions_non_traitees integer
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_membre uuid := public.mon_membre_id();
  v_designee boolean := public.est_destinataire();
  v_reponses_vues timestamptz;
  v_questions_vues timestamptz;
begin
  if v_membre is null then
    raise exception 'Connexion requise.';
  end if;
  select c.reponses_vues, c.questions_vues
    into v_reponses_vues, v_questions_vues
    from public.consultations_questions c
    where c.membre_id = v_membre;
  return query
  select
    v_designee,
    (select count(*)::integer
       from public.reponses_demandes r
       join public.demandes d on d.id = r.demande_id
      where d.membre_id = v_membre
        and r.cree_le > coalesce(v_reponses_vues, '-infinity'::timestamptz)),
    (select count(*)::integer
       from public.demandes d
      where v_designee and d.membre_id <> v_membre and not d.traitee
        and d.cree_le > coalesce(v_questions_vues, '-infinity'::timestamptz)),
    (select count(*)::integer
       from public.demandes d
      where v_designee and d.membre_id <> v_membre and not d.traitee);
end;
$$;

-- Marque un écran comme vu à l'instant, et renvoie la date de la visite précédente (vide la première fois).
-- L'application garde cette date pour signaler « Nouvelle » ce qui est arrivé depuis.
create or replace function public.marquer_vu(p_ecran text)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_membre uuid := public.mon_membre_id();
  v_avant timestamptz;
begin
  if v_membre is null then
    raise exception 'Connexion requise.';
  end if;
  if p_ecran not in ('reponses', 'questions') then
    raise exception 'Écran inconnu.';
  end if;
  insert into public.consultations_questions (membre_id) values (v_membre)
    on conflict (membre_id) do nothing;
  if p_ecran = 'reponses' then
    select c.reponses_vues into v_avant from public.consultations_questions c where c.membre_id = v_membre;
    update public.consultations_questions set reponses_vues = now() where membre_id = v_membre;
  else
    select c.questions_vues into v_avant from public.consultations_questions c where c.membre_id = v_membre;
    update public.consultations_questions set questions_vues = now() where membre_id = v_membre;
  end if;
  return v_avant;
end;
$$;

-- Droits : pas d'écriture directe dans la table, seulement les deux fonctions ci-dessus.
revoke all on public.consultations_questions from anon, authenticated;
grant select on public.consultations_questions to authenticated;

revoke execute on function public.avis_questions(), public.marquer_vu(text) from public, anon;
grant execute on function public.avis_questions(), public.marquer_vu(text) to authenticated;
