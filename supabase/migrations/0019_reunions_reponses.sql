-- Espace CSE : réponses aux réunions, signalées au directeur par l'enveloppe Réunions (migration 0019).
-- À exécuter après 0018_reunions.sql.
-- Le directeur voit combien de réponses sont arrivées à ses réunions depuis sa dernière ouverture de l'onglet Réunions.
-- Une seule date par personne : la dernière ouverture de l'onglet. Elle n'est lue et écrite que par les fonctions ci-dessous.

create table if not exists public.consultations_reunions (
  membre_id uuid primary key references public.membres (id) on delete cascade,
  vues_le timestamptz
);

alter table public.consultations_reunions enable row level security;
revoke all on public.consultations_reunions from anon, authenticated;

-- Ouvrir l'onglet Réunions marque les convocations comme lues, et enregistre la visite :
-- les réponses reçues avant cette visite ne sont plus nouvelles pour l'organisateur.
create or replace function public.marquer_reunions_lues()
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_moi uuid := public.mon_membre_id();
begin
  if v_moi is null then
    raise exception 'Connexion requise.' using errcode = '42501';
  end if;
  update public.reunion_participants rp
    set lu_le = now()
    where rp.membre_id = v_moi and rp.lu_le is null;
  insert into public.consultations_reunions (membre_id, vues_le) values (v_moi, now())
    on conflict (membre_id) do update set vues_le = excluded.vues_le;
end;
$$;

-- Avis de l'écran : réunions à venir, convocations non lues, et réponses reçues depuis la dernière visite
-- (pour la personne qui organise). Seuls des nombres sortent de la base.
drop function if exists public.avis_reunions();
create function public.avis_reunions()
returns table (directeur boolean, a_venir integer, non_lues integer, reponses_nouvelles integer)
language plpgsql stable security definer set search_path = public as $$
declare
  v_moi uuid := public.mon_membre_id();
  v_vues timestamptz;
begin
  if v_moi is null then
    return query select false, 0, 0, 0;
    return;
  end if;
  select c.vues_le into v_vues from public.consultations_reunions c where c.membre_id = v_moi;
  return query
    select public.est_directeur(),
      (select count(*)::integer from public.reunions r
        where r.debut > now()
          and (r.organisateur_id = v_moi
            or exists (select 1 from public.reunion_participants rp where rp.reunion_id = r.id and rp.membre_id = v_moi))),
      (select count(*)::integer from public.reunion_participants rp
        join public.reunions r on r.id = rp.reunion_id
        where rp.membre_id = v_moi and rp.lu_le is null and r.debut > now()),
      (select count(*)::integer from public.reunion_participants rp
        join public.reunions r on r.id = rp.reunion_id
        where r.organisateur_id = v_moi and rp.membre_id <> v_moi
          and rp.repondu_le is not null and rp.repondu_le > coalesce(v_vues, '-infinity'::timestamptz));
end;
$$;

-- Droits d'exécution : comme la migration 0018, ouvertes aux personnes connectées seulement.
revoke execute on function public.marquer_reunions_lues() from public, anon;
grant execute on function public.marquer_reunions_lues() to authenticated;
revoke execute on function public.avis_reunions() from public, anon;
grant execute on function public.avis_reunions() to authenticated;
