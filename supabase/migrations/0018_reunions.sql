-- Espace CSE : réunions organisées par la personne au statut « Directeur ».
-- À exécuter après 0017_droits_alertes.sql.
-- Seule la personne au statut Directeur crée une réunion, choisit les personnes convoquées et peut la supprimer.
-- Les personnes convoquées voient la réunion, marquent la convocation comme lue (à l’ouverture de l’onglet),
-- et répondent : présence, ou absence avec un motif obligatoire, jusqu’au début de la réunion.
-- Le personnel n'est lu que par nom, prénom et fonction : aucun contact.
-- Le statut « Directeur » n'est plus proposé à l'inscription (fonction inscrire) : un administrateur l'attribue dans « Salariés ».
-- L'alerte sur le téléphone (fonction alertes, événement « reunion ») est notée dans reunions.alerte_le : une seule fois par réunion.

-- Vrai si la personne connectée est au statut « Directeur » (le statut ne donne que le droit d'organiser des réunions).
create or replace function public.est_directeur()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.membres m
    where m.id = public.mon_membre_id() and m.statut_personnel = 'directeur'
  );
$$;

create table if not exists public.reunions (
  id uuid primary key default gen_random_uuid(),
  titre text not null check (char_length(titre) between 1 and 150),
  debut timestamptz not null,
  fin timestamptz,
  lieu text check (lieu is null or char_length(lieu) <= 200),
  ordre_du_jour text check (ordre_du_jour is null or char_length(ordre_du_jour) <= 3000),
  organisateur_id uuid not null references public.membres (id) on delete cascade,
  cree_le timestamptz not null default now(),
  alerte_le timestamptz,
  constraint reunions_fin_apres_debut check (fin is null or fin > debut)
);

-- Une ligne par personne convoquée : lecture de la convocation, réponse (oui = présence, non = absence), motif de l'absence.
create table if not exists public.reunion_participants (
  reunion_id uuid not null references public.reunions (id) on delete cascade,
  membre_id uuid not null references public.membres (id) on delete cascade,
  lu_le timestamptz,
  reponse boolean,
  motif text check (motif is null or char_length(motif) <= 500),
  repondu_le timestamptz,
  primary key (reunion_id, membre_id),
  constraint reponse_complete check (
    (reponse is null and repondu_le is null and motif is null)
    or (reponse is not null and repondu_le is not null and (reponse or btrim(coalesce(motif, '')) <> ''))
  )
);

-- Droits. Les tables ne sont lues et écrites que par les fonctions ci-dessous.
alter table public.reunions enable row level security;
alter table public.reunion_participants enable row level security;

revoke all on public.reunions, public.reunion_participants from anon, authenticated;
grant select, insert, update, delete on public.reunions, public.reunion_participants to service_role;

-- Personnes qu'on peut convoquer : une ligne par personne active, avec sa fonction. Aucun contact.
create or replace function public.personnel_pour_reunion()
returns table (id uuid, prenom text, nom text, statut_personnel text, inscrit boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.est_directeur() then
    raise exception 'Réservé aux personnes au statut Directeur.' using errcode = '42501';
  end if;
  return query
    select m.id, m.prenom, m.nom, m.statut_personnel, (m.user_id is not null)
    from public.membres m
    where m.actif
    order by m.nom, m.prenom;
end;
$$;

-- Crée une réunion et ses personnes convoquées. Renvoie son identifiant.
create or replace function public.creer_reunion(
  p_titre text,
  p_debut timestamptz,
  p_fin timestamptz,
  p_lieu text,
  p_ordre_du_jour text,
  p_participants uuid[]
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_organisateur uuid := public.mon_membre_id();
  v_titre text := btrim(coalesce(p_titre, ''));
  v_lieu text := nullif(btrim(coalesce(p_lieu, '')), '');
  v_ordre text := nullif(btrim(coalesce(p_ordre_du_jour, '')), '');
  v_participants uuid[];
  v_id uuid;
begin
  if not public.est_directeur() then
    raise exception 'Réservé aux personnes au statut Directeur.' using errcode = '42501';
  end if;
  if v_titre = '' then
    raise exception 'Donnez un objet à la réunion.';
  end if;
  if char_length(v_titre) > 150 then
    raise exception 'L’objet compte 150 caractères au plus.';
  end if;
  if v_lieu is not null and char_length(v_lieu) > 200 then
    raise exception 'Le lieu compte 200 caractères au plus.';
  end if;
  if v_ordre is not null and char_length(v_ordre) > 3000 then
    raise exception 'L’ordre du jour compte 3000 caractères au plus.';
  end if;
  if p_debut is null then
    raise exception 'Indiquez le jour et l’heure de début.';
  end if;
  if p_debut <= now() then
    raise exception 'La réunion doit être prévue dans le futur.';
  end if;
  if p_fin is not null and p_fin <= p_debut then
    raise exception 'L’heure de fin doit être après l’heure de début.';
  end if;
  select coalesce(array_agg(distinct p.id), '{}') into v_participants
    from unnest(coalesce(p_participants, '{}')) as p(id);
  if cardinality(v_participants) = 0 then
    raise exception 'Choisissez au moins une personne convoquée.';
  end if;
  if exists (
    select 1 from unnest(v_participants) as p(id)
    where not exists (select 1 from public.membres m where m.id = p.id and m.actif)
  ) then
    raise exception 'Une personne choisie ne fait plus partie du personnel. Actualisez la liste.';
  end if;

  insert into public.reunions (titre, debut, fin, lieu, ordre_du_jour, organisateur_id)
    values (v_titre, p_debut, p_fin, v_lieu, v_ordre, v_organisateur)
    returning id into v_id;
  insert into public.reunion_participants (reunion_id, membre_id)
    select v_id, p.id from unnest(v_participants) as p(id);
  return v_id;
end;
$$;

-- Réunions où la personne connectée est organisatrice ou convoquée, de la plus proche à la plus lointaine.
-- Pour la personne convoquée : sa propre réponse et la lecture. Pour l'organisatrice : la réponse et la lecture de chaque personne.
drop function if exists public.mes_reunions();
create function public.mes_reunions()
returns table (
  id uuid,
  titre text,
  debut timestamptz,
  fin timestamptz,
  lieu text,
  ordre_du_jour text,
  organisateur text,
  est_organisateur boolean,
  convoques text[],
  ma_reponse boolean,
  mon_motif text,
  repondu_le timestamptz,
  lu_le timestamptz,
  reponses jsonb
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_moi uuid := public.mon_membre_id();
begin
  if v_moi is null then
    raise exception 'Connexion requise.' using errcode = '42501';
  end if;
  return query
    select r.id, r.titre, r.debut, r.fin, r.lieu, r.ordre_du_jour,
      concat_ws(' ', o.prenom, o.nom),
      (r.organisateur_id = v_moi),
      coalesce((
        select array_agg(concat_ws(' ', p.prenom, p.nom) order by p.nom, p.prenom)
        from public.reunion_participants rp
        join public.membres p on p.id = rp.membre_id
        where rp.reunion_id = r.id
      ), '{}'),
      mon.reponse, mon.motif, mon.repondu_le, mon.lu_le,
      case when r.organisateur_id = v_moi then coalesce((
        select jsonb_agg(jsonb_build_object(
            'prenom', p.prenom, 'nom', p.nom, 'reponse', rp.reponse, 'motif', rp.motif,
            'repondu_le', rp.repondu_le, 'lu_le', rp.lu_le)
          order by p.nom, p.prenom)
        from public.reunion_participants rp
        join public.membres p on p.id = rp.membre_id
        where rp.reunion_id = r.id
      ), '[]'::jsonb) end
    from public.reunions r
    join public.membres o on o.id = r.organisateur_id
    left join public.reunion_participants mon on mon.reunion_id = r.id and mon.membre_id = v_moi
    where r.organisateur_id = v_moi or mon.membre_id is not null
    order by r.debut;
end;
$$;

-- Supprime une réunion, seulement par la personne qui l'a organisée.
create or replace function public.supprimer_reunion(p_reunion uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.est_directeur() then
    raise exception 'Réservé aux personnes au statut Directeur.' using errcode = '42501';
  end if;
  delete from public.reunions r
    where r.id = p_reunion and r.organisateur_id = public.mon_membre_id();
  if not found then
    raise exception 'Cette réunion n’existe plus, ou elle n’a pas été organisée par vous.';
  end if;
end;
$$;

-- Marque comme lues toutes les convocations de la personne connectée. Appelée à l'ouverture de l'onglet Réunions.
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
end;
$$;

-- Réponse à une convocation : présence (p_presence = vrai) ou absence avec un motif (p_presence = faux).
-- Possible jusqu'au début de la réunion ; la réponse peut être changée tant que la réunion n'a pas commencé.
create or replace function public.repondre_reunion(p_reunion uuid, p_presence boolean, p_motif text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_moi uuid := public.mon_membre_id();
  v_debut timestamptz;
  v_motif text := nullif(btrim(coalesce(p_motif, '')), '');
begin
  if v_moi is null then
    raise exception 'Connexion requise.' using errcode = '42501';
  end if;
  select r.debut into v_debut
    from public.reunions r
    join public.reunion_participants rp on rp.reunion_id = r.id and rp.membre_id = v_moi
    where r.id = p_reunion;
  if not found then
    raise exception 'Cette réunion ne vous est pas adressée.' using errcode = '42501';
  end if;
  if v_debut <= now() then
    raise exception 'La réunion a déjà commencé : la réponse ne peut plus être modifiée.';
  end if;
  if p_presence is null then
    raise exception 'Indiquez si vous serez présent.';
  end if;
  if not p_presence and v_motif is null then
    raise exception 'Indiquez le motif de votre absence.';
  end if;
  if v_motif is not null and char_length(v_motif) > 500 then
    raise exception 'Le motif compte 500 caractères au plus.';
  end if;
  update public.reunion_participants rp
    set reponse = p_presence,
        motif = case when p_presence then null else v_motif end,
        repondu_le = now(),
        lu_le = coalesce(rp.lu_le, now())
    where rp.reunion_id = p_reunion and rp.membre_id = v_moi;
end;
$$;

-- Avis de l'écran : la personne est-elle au statut Directeur, combien de réunions à venir la concernent,
-- et combien de ces convocations elle n'a pas encore ouvertes (le repère « Réunions » en dépend).
-- Sans cette fonction (migration non exécutée), l'appli n'affiche pas l'onglet Réunions.
drop function if exists public.avis_reunions();
create function public.avis_reunions()
returns table (directeur boolean, a_venir integer, non_lues integer)
language plpgsql stable security definer set search_path = public as $$
declare
  v_moi uuid := public.mon_membre_id();
begin
  if v_moi is null then
    return query select false, 0, 0;
    return;
  end if;
  return query
    select public.est_directeur(),
      (select count(*)::integer from public.reunions r
        where r.debut > now()
          and (r.organisateur_id = v_moi
            or exists (select 1 from public.reunion_participants rp where rp.reunion_id = r.id and rp.membre_id = v_moi))),
      (select count(*)::integer from public.reunion_participants rp
        join public.reunions r on r.id = rp.reunion_id
        where rp.membre_id = v_moi and rp.lu_le is null and r.debut > now());
end;
$$;

-- Droits d'exécution : l'aide reste interne ; les fonctions de l'application sont ouvertes aux personnes connectées.
revoke execute on function public.est_directeur() from public, anon, authenticated;

revoke execute on function
  public.personnel_pour_reunion(),
  public.creer_reunion(text, timestamptz, timestamptz, text, text, uuid[]),
  public.mes_reunions(),
  public.supprimer_reunion(uuid),
  public.marquer_reunions_lues(),
  public.repondre_reunion(uuid, boolean, text),
  public.avis_reunions()
  from public, anon;
grant execute on function
  public.personnel_pour_reunion(),
  public.creer_reunion(text, timestamptz, timestamptz, text, text, uuid[]),
  public.mes_reunions(),
  public.supprimer_reunion(uuid),
  public.marquer_reunions_lues(),
  public.repondre_reunion(uuid, boolean, text),
  public.avis_reunions()
  to authenticated;
