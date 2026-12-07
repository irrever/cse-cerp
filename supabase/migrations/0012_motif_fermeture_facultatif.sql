-- Migration 0012 : motif facultatif pour une fermeture de dates aux congés.
-- Avant : un motif de 1 à 300 caractères était exigé, par la contrainte de la table et par fermer_periode.
-- Après : le motif peut être vide (il est alors enregistré vide, et la liste affiche « Sans motif. »). 300 caractères au maximum.
-- Sur un projet déjà en service, exécuter cette migration après 0011. Aucun redéploiement de fonction n'est nécessaire.

-- 1. Remplacer la contrainte de longueur de la table. Son nom n'a pas à être connu : on le cherche.
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.periodes_fermees'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%char_length(btrim(motif))%'
  loop
    execute format('alter table public.periodes_fermees drop constraint %I', c.conname);
  end loop;
end
$$;

alter table public.periodes_fermees
  add constraint periodes_fermees_motif_check check (char_length(btrim(motif)) <= 300);

-- 2. fermer_periode accepte un motif vide. Elle refuse seulement un motif de plus de 300 caractères.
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
  if char_length(v_motif) > 300 then
    raise exception 'Le motif dépasse 300 caractères.';
  end if;
  insert into public.periodes_fermees (debut, fin, motif, prevenir, cree_par)
    values (p_debut, p_fin, v_motif, coalesce(p_prevenir, false), public.mon_membre_id())
    returning id into v_id;
  return v_id;
end;
$$;
