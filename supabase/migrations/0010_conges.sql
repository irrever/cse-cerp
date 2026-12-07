-- Espace CSE, congés : demandes de congé, périodes fermées et alertes sur le téléphone.
-- À exécuter après 0009_statut_personnel.sql.
-- Les demandes sont reçues par les personnes au statut « Responsable d’exploitation ». Une seule réponse par demande :
-- la première personne qui répond décide, les autres voient que la demande est traitée.
-- Le décompte se fait ici, dans la base : une journée compte 7 heures ; une absence partielle se compte en heures, sans retrait de pause.
-- Ne se comptent pas : les samedis et dimanches, les 11 jours fériés nationaux et les jours fermés.
-- À confirmer avec le CSE : la durée de 7 h, base d’une absence partielle.
-- Les alertes sur le téléphone sont envoyées par la fonction « alertes », avec la clé de service : voir le README.

-- Périodes fermées : le responsable d’exploitation ferme des dates aux congés, avec un motif.
-- « prevenir » : tout le personnel reçoit une alerte. Sans cela, les salariés voient seulement les jours hachurés,
-- et le motif n’est pas affiché pour eux (voir periodes_fermees_actives).
create table if not exists public.periodes_fermees (
  id uuid primary key default gen_random_uuid(),
  debut date not null,
  fin date not null,
  motif text not null check (char_length(btrim(motif)) between 1 and 300),
  prevenir boolean not null default false,
  cree_par uuid references public.membres (id) on delete set null,
  cree_le timestamptz not null default now(),
  alerte_le timestamptz,
  rouverte_le timestamptz,
  check (fin >= debut)
);

-- Demandes de congé. Les heures vont ensemble et ne valent que pour une seule journée : sans heures, la journée est entière.
-- « nombre » est calculé à l’envoi par la base, jamais par le navigateur.
create table if not exists public.conges (
  id uuid primary key default gen_random_uuid(),
  membre_id uuid not null references public.membres (id) on delete cascade,
  type text not null check (type in ('payes', 'sans')),
  debut date not null,
  fin date not null,
  heure_debut time,
  heure_fin time,
  nombre numeric(5, 2) not null check (nombre > 0),
  motif text not null default '' check (char_length(motif) <= 500),
  statut text not null default 'en_attente' check (statut in ('en_attente', 'accepte', 'refuse', 'annule')),
  cree_le timestamptz not null default now(),
  decide_par uuid references public.membres (id) on delete set null,
  decide_le timestamptz,
  reponse text not null default '' check (char_length(reponse) <= 500),
  vue_par_demandeur boolean not null default false,
  alerte_demande_le timestamptz,
  alerte_reponse_le timestamptz,
  check (fin >= debut),
  check (heure_debut is null or (heure_debut between time '05:00' and time '20:30' and mod(extract(minute from heure_debut)::integer, 15) = 0)),
  check (heure_fin is null or (heure_fin between time '05:00' and time '20:30' and mod(extract(minute from heure_fin)::integer, 15) = 0)),
  check ((heure_debut is null) = (heure_fin is null)),
  check (heure_debut is null or (fin = debut and heure_fin > heure_debut))
);
create index if not exists conges_membre_idx on public.conges (membre_id);
create index if not exists conges_statut_idx on public.conges (statut);

-- Abonnements aux alertes : un par téléphone et par navigateur. Les clés ne sortent jamais de la base.
create table if not exists public.abonnements_push (
  endpoint text primary key check (endpoint like 'https://%' and char_length(endpoint) <= 2000),
  membre_id uuid not null references public.membres (id) on delete cascade,
  cle_p256dh text not null check (char_length(cle_p256dh) between 20 and 200),
  secret_auth text not null check (char_length(secret_auth) between 10 and 100),
  cree_le timestamptz not null default now()
);
create index if not exists abonnements_push_membre_idx on public.abonnements_push (membre_id);

-- Fonctions d'aide.

-- Vrai si la personne connectée est au statut « Responsable d’exploitation » (le statut ne donne aucun autre droit).
create or replace function public.est_responsable()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.membres m
    where m.id = public.mon_membre_id() and m.statut_personnel = 'responsable_exploitation'
  );
$$;

-- Dimanche de Pâques (algorithme de Meeus, Jones et Butcher, calendrier grégorien).
create or replace function public.paques(p_annee integer)
returns date language plpgsql immutable as $$
declare
  a integer := p_annee % 19;
  b integer := p_annee / 100;
  c integer := p_annee % 100;
  d integer := b / 4;
  e integer := b % 4;
  f integer := (b + 8) / 25;
  g integer := (b - f + 1) / 3;
  h integer := (19 * a + b - d - g + 15) % 30;
  i integer := c / 4;
  k integer := c % 4;
  l integer := (32 + 2 * e + 2 * i - h - k) % 7;
  m integer := (a + 11 * h + 22 * l) / 451;
  mois integer := (h + l - 7 * m + 114) / 31;
  jour integer := ((h + l - 7 * m + 114) % 31) + 1;
begin
  return make_date(p_annee, mois, jour);
end;
$$;

-- Les 11 jours fériés nationaux. Le 26 décembre et le Vendredi saint (Alsace-Moselle) ne sont pas comptés.
create or replace function public.est_ferie(p_jour date)
returns boolean language plpgsql immutable as $$
declare
  annee integer := extract(year from p_jour)::integer;
  dimanche date := public.paques(annee);
begin
  return p_jour in (
    make_date(annee, 1, 1),
    dimanche + 1,
    make_date(annee, 5, 1),
    make_date(annee, 5, 8),
    dimanche + 39,
    dimanche + 50,
    make_date(annee, 7, 14),
    make_date(annee, 8, 15),
    make_date(annee, 11, 1),
    make_date(annee, 11, 11),
    make_date(annee, 12, 25)
  );
end;
$$;

-- Vrai si le jour tombe dans une période fermée encore active.
create or replace function public.est_fermee(p_jour date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.periodes_fermees p
    where p.rouverte_le is null and p_jour between p.debut and p.fin
  );
$$;

-- Minutes d’absence entre deux heures (en minutes depuis minuit), dans la plage de 5 h 00 à 20 h 30. Aucune pause n’est retirée.
create or replace function public.minutes_absentes(p_debut integer, p_fin integer)
returns integer language sql immutable as $$
  select greatest(0, least(p_fin, 1230) - greatest(p_debut, 300));
$$;

-- Nombre de jours ouvrés d’une demande. Une journée compte 7 heures (420 minutes) : sans heures, chaque jour ouvré compte pour 1 ;
-- avec des heures (une seule journée), l’absence se compte en heures, sans dépasser un jour.
create or replace function public.jours_ouvres(p_debut date, p_fin date, p_heure_debut time, p_heure_fin time)
returns numeric language plpgsql stable set search_path = public as $$
declare
  v_jour date;
  v_total numeric := 0;
begin
  for v_jour in select g::date from generate_series(p_debut, p_fin, interval '1 day') as g loop
    continue when extract(isodow from v_jour) in (6, 7) or public.est_ferie(v_jour) or public.est_fermee(v_jour);
    if p_heure_debut is null or p_heure_fin is null or p_debut <> p_fin then
      v_total := v_total + 1;
    else
      v_total := v_total + least(1, public.minutes_absentes(
        extract(hour from p_heure_debut)::integer * 60 + extract(minute from p_heure_debut)::integer,
        extract(hour from p_heure_fin)::integer * 60 + extract(minute from p_heure_fin)::integer) / 420.0);
    end if;
  end loop;
  return round(v_total, 2);
end;
$$;

-- Demande de congé. Toutes les règles sont vérifiées ici ; le navigateur ne fait que les rappeler.
create or replace function public.demander_conge(
  p_type text,
  p_debut date,
  p_fin date,
  p_heure_debut time default null,
  p_heure_fin time default null,
  p_motif text default ''
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_membre uuid := public.mon_membre_id();
  v_motif text := btrim(coalesce(p_motif, ''));
  v_nombre numeric;
  v_conge public.conges;
  v_destinataires integer;
begin
  if v_membre is null then
    raise exception 'Connexion requise.';
  end if;
  if p_type not in ('payes', 'sans') then
    raise exception 'Choisissez le type de congé.';
  end if;
  if p_debut is null or p_fin is null or p_fin < p_debut then
    raise exception 'La date de fin doit être le jour du départ ou après.';
  end if;
  if p_debut < (now() at time zone 'Europe/Paris')::date then
    raise exception 'On ne demande pas de congé pour un jour passé.';
  end if;
  if (p_heure_debut is null) <> (p_heure_fin is null) then
    raise exception 'Donnez l’heure de début et l’heure de fin, ou aucune des deux.';
  end if;
  if p_heure_debut is not null and p_fin <> p_debut then
    raise exception 'Les heures ne se donnent que pour une seule journée : pour une absence partielle sur plusieurs jours, faites une demande par jour.';
  end if;
  if (p_heure_debut is not null and not (p_heure_debut between time '05:00' and time '20:30'
        and mod(extract(minute from p_heure_debut)::integer, 15) = 0))
     or (p_heure_fin is not null and not (p_heure_fin between time '05:00' and time '20:30'
        and mod(extract(minute from p_heure_fin)::integer, 15) = 0)) then
    raise exception 'Les heures d’absence vont de 5 h 00 à 20 h 30, au quart d’heure près.';
  end if;
  if p_heure_debut is not null and p_heure_fin <= p_heure_debut then
    raise exception 'L’heure de retour doit être après l’heure de départ.';
  end if;
  if char_length(v_motif) > 500 then
    raise exception 'Le motif dépasse 500 caractères.';
  end if;
  if exists (
    select 1 from public.periodes_fermees p
    where p.rouverte_le is null and p.debut <= p_fin and p.fin >= p_debut
  ) then
    raise exception 'Cette période est fermée aux congés. Choisissez d’autres dates.';
  end if;
  if exists (
    select 1 from public.conges c
    where c.membre_id = v_membre and c.statut in ('en_attente', 'accepte')
      and c.debut <= p_fin and c.fin >= p_debut
  ) then
    raise exception 'Vous avez déjà une demande sur ces dates.';
  end if;
  v_nombre := public.jours_ouvres(p_debut, p_fin, p_heure_debut, p_heure_fin);
  if v_nombre <= 0 then
    raise exception 'Aucun jour ouvré à demander : changez les dates ou les heures.';
  end if;
  insert into public.conges (membre_id, type, debut, fin, heure_debut, heure_fin, nombre, motif)
    values (v_membre, p_type, p_debut, p_fin, p_heure_debut, p_heure_fin, v_nombre, v_motif)
    returning * into v_conge;
  select count(*)::integer into v_destinataires
    from public.membres m
    where m.actif and m.statut_personnel = 'responsable_exploitation' and m.id <> v_membre;
  return jsonb_build_object('id', v_conge.id, 'nombre', v_conge.nombre, 'destinataires', v_destinataires);
end;
$$;

-- Mes demandes, la plus récente en tête. La réponse et le nom de la personne qui a répondu ne sortent qu’ici.
create or replace function public.mes_conges()
returns table (
  id uuid,
  type text,
  debut date,
  fin date,
  heure_debut time,
  heure_fin time,
  nombre numeric,
  motif text,
  statut text,
  cree_le timestamptz,
  decide_le timestamptz,
  reponse text,
  vue_par_demandeur boolean,
  repondant text
)
language sql stable security definer set search_path = public as $$
  select c.id, c.type, c.debut, c.fin, c.heure_debut, c.heure_fin, c.nombre, c.motif, c.statut,
         c.cree_le, c.decide_le, c.reponse, c.vue_par_demandeur,
         r.prenom || ' ' || r.nom
  from public.conges c
  left join public.membres r on r.id = c.decide_par
  where c.membre_id = public.mon_membre_id()
  order by c.cree_le desc
  limit 100;
$$;

-- Demandes à valider : seulement pour le responsable d’exploitation, sans ses propres demandes.
create or replace function public.conges_a_valider()
returns table (
  id uuid,
  nom text,
  prenom text,
  statut_personnel text,
  type text,
  debut date,
  fin date,
  heure_debut time,
  heure_fin time,
  nombre numeric,
  motif text,
  cree_le timestamptz
)
language sql stable security definer set search_path = public as $$
  select c.id, m.nom, m.prenom, m.statut_personnel, c.type, c.debut, c.fin, c.heure_debut, c.heure_fin,
         c.nombre, c.motif, c.cree_le
  from public.conges c
  join public.membres m on m.id = c.membre_id
  where public.est_responsable() and c.statut = 'en_attente' and c.membre_id <> public.mon_membre_id()
  order by c.debut, c.cree_le;
$$;

-- Réponse à une demande : accepter ou refuser, avec un message facultatif. Une seule réponse, jamais à sa propre demande.
create or replace function public.repondre_conge(p_conge uuid, p_decision text, p_reponse text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_membre uuid := public.mon_membre_id();
  v_demandeur uuid;
  v_statut text;
  v_reponse text := btrim(coalesce(p_reponse, ''));
begin
  if v_membre is null or not public.est_responsable() then
    raise exception 'Réservé aux personnes au statut Responsable d’exploitation.';
  end if;
  if p_decision not in ('accepte', 'refuse') then
    raise exception 'Choisissez d’accepter ou de refuser.';
  end if;
  if char_length(v_reponse) > 500 then
    raise exception 'Le message dépasse 500 caractères.';
  end if;
  select c.membre_id, c.statut into v_demandeur, v_statut
    from public.conges c where c.id = p_conge for update;
  if not found then
    raise exception 'Cette demande n’existe plus.';
  end if;
  if v_statut = 'annule' then
    raise exception 'Cette demande a été annulée par la personne qui l’a faite.';
  end if;
  if v_statut <> 'en_attente' then
    raise exception 'Cette demande a déjà reçu une réponse.';
  end if;
  if v_demandeur = v_membre then
    raise exception 'On ne répond pas à sa propre demande.';
  end if;
  update public.conges
    set statut = p_decision, decide_par = v_membre, decide_le = now(), reponse = v_reponse
    where id = p_conge;
end;
$$;

-- Annulation par la personne qui a fait la demande, tant qu’elle n’a pas de réponse.
create or replace function public.annuler_conge(p_conge uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.mon_membre_id() is null then
    raise exception 'Connexion requise.';
  end if;
  update public.conges set statut = 'annule'
    where id = p_conge and membre_id = public.mon_membre_id() and statut = 'en_attente';
  if not found then
    raise exception 'Cette demande ne peut plus être annulée.';
  end if;
end;
$$;

-- Marque les réponses reçues comme lues (ouverture de « Mes demandes ») ; renvoie leur nombre.
create or replace function public.marquer_reponses_vues()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_membre uuid := public.mon_membre_id();
  v_nombre integer;
begin
  if v_membre is null then
    raise exception 'Connexion requise.';
  end if;
  update public.conges c set vue_par_demandeur = true
    where c.membre_id = v_membre and c.statut in ('accepte', 'refuse') and not c.vue_par_demandeur;
  get diagnostics v_nombre = row_count;
  return v_nombre;
end;
$$;

-- Avis de la personne connectée : seulement des nombres.
--   responsable : vrai si la personne valide les demandes ;
--   a_valider : demandes en attente d’une réponse, sans les siennes (responsable seulement) ;
--   reponses_nouvelles : réponses reçues à ses propres demandes, pas encore lues.
create or replace function public.avis_conges()
returns table (responsable boolean, a_valider integer, reponses_nouvelles integer)
language sql stable security definer set search_path = public as $$
  select public.est_responsable(),
    (select count(*)::integer from public.conges c
       where public.est_responsable() and c.statut = 'en_attente' and c.membre_id <> public.mon_membre_id()),
    (select count(*)::integer from public.conges c
       where c.membre_id = public.mon_membre_id() and c.statut in ('accepte', 'refuse') and not c.vue_par_demandeur);
$$;

-- Périodes fermées. Le motif n’est montré au personnel que si la période a été annoncée (« prevenir »).
create or replace function public.periodes_fermees_actives()
returns table (
  id uuid,
  debut date,
  fin date,
  motif text,
  prevenir boolean,
  cree_le timestamptz,
  prevenu_le timestamptz
)
language sql stable security definer set search_path = public as $$
  select p.id, p.debut, p.fin,
         case when public.est_responsable() or p.prevenir then p.motif else null end,
         p.prevenir, p.cree_le, p.alerte_le
  from public.periodes_fermees p
  where p.rouverte_le is null and p.fin >= (now() at time zone 'Europe/Paris')::date
  order by p.debut;
$$;

-- Fermer une période : responsable d’exploitation seulement. « prevenir » : l’alerte part ensuite, par la fonction « alertes ».
create or replace function public.fermer_periode(p_debut date, p_fin date, p_motif text, p_prevenir boolean)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_motif text := btrim(coalesce(p_motif, ''));
  v_id uuid;
begin
  if not public.est_responsable() then
    raise exception 'Réservé aux personnes au statut Responsable d’exploitation.';
  end if;
  if p_debut is null or p_fin is null or p_fin < p_debut then
    raise exception 'La date de fin doit être le jour du début ou après.';
  end if;
  if p_fin < (now() at time zone 'Europe/Paris')::date then
    raise exception 'Cette période est déjà passée.';
  end if;
  if char_length(v_motif) < 1 or char_length(v_motif) > 300 then
    raise exception 'Écrivez le motif de la fermeture (300 caractères au maximum).';
  end if;
  insert into public.periodes_fermees (debut, fin, motif, prevenir, cree_par)
    values (p_debut, p_fin, v_motif, coalesce(p_prevenir, false), public.mon_membre_id())
    returning id into v_id;
  return v_id;
end;
$$;

-- Rouvrir une période : elle disparaît du calendrier, sans être effacée (son historique reste).
create or replace function public.rouvrir_periode(p_periode uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.est_responsable() then
    raise exception 'Réservé aux personnes au statut Responsable d’exploitation.';
  end if;
  update public.periodes_fermees set rouverte_le = now()
    where id = p_periode and rouverte_le is null;
  if not found then
    raise exception 'Cette période n’est plus fermée.';
  end if;
end;
$$;

-- Alertes : un téléphone (navigateur) par abonnement. Le lien et les clés sont rangés ici, jamais affichés.
create or replace function public.enregistrer_abonnement(p_endpoint text, p_cle_p256dh text, p_secret_auth text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_membre uuid := public.mon_membre_id();
begin
  if v_membre is null then
    raise exception 'Connexion requise.';
  end if;
  insert into public.abonnements_push (endpoint, membre_id, cle_p256dh, secret_auth)
    values (p_endpoint, v_membre, p_cle_p256dh, p_secret_auth)
    on conflict (endpoint) do update
      set membre_id = excluded.membre_id, cle_p256dh = excluded.cle_p256dh, secret_auth = excluded.secret_auth;
end;
$$;

create or replace function public.supprimer_abonnement(p_endpoint text)
returns void
language sql security definer set search_path = public as $$
  delete from public.abonnements_push
    where endpoint = p_endpoint and membre_id = public.mon_membre_id();
$$;

-- Droits. Les tables ne sont lues et écrites que par les fonctions ci-dessus, et par la fonction « alertes » (clé de service).
alter table public.periodes_fermees enable row level security;
alter table public.conges enable row level security;
alter table public.abonnements_push enable row level security;

revoke all on public.periodes_fermees, public.conges, public.abonnements_push from anon, authenticated;
grant select, insert, update, delete on public.periodes_fermees, public.conges, public.abonnements_push to service_role;

-- Fonctions d'aide : seulement à l'intérieur des fonctions ci-dessus.
revoke execute on function public.est_responsable(), public.paques(integer), public.est_ferie(date),
  public.est_fermee(date), public.minutes_absentes(integer, integer), public.jours_ouvres(date, date, time, time)
  from public, anon, authenticated;

-- Fonctions appelées par l'application.
revoke execute on function
  public.demander_conge(text, date, date, time, time, text),
  public.mes_conges(),
  public.conges_a_valider(),
  public.repondre_conge(uuid, text, text),
  public.annuler_conge(uuid),
  public.marquer_reponses_vues(),
  public.avis_conges(),
  public.periodes_fermees_actives(),
  public.fermer_periode(date, date, text, boolean),
  public.rouvrir_periode(uuid),
  public.enregistrer_abonnement(text, text, text),
  public.supprimer_abonnement(text)
  from public, anon;
grant execute on function
  public.demander_conge(text, date, date, time, time, text),
  public.mes_conges(),
  public.conges_a_valider(),
  public.repondre_conge(uuid, text, text),
  public.annuler_conge(uuid),
  public.marquer_reponses_vues(),
  public.avis_conges(),
  public.periodes_fermees_actives(),
  public.fermer_periode(date, date, text, boolean),
  public.rouvrir_periode(uuid),
  public.enregistrer_abonnement(text, text, text),
  public.supprimer_abonnement(text)
  to authenticated;
