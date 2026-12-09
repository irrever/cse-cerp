-- Espace CSE, congés : les samedis sont travaillés dans l’entreprise, donc ce sont des jours ouvrés.
-- Ne se comptent plus que les dimanches, les onze jours fériés nationaux et les jours fermés.
-- À exécuter après 0015_pieces_jointes_50_mo.sql, sur un projet déjà en service.
-- Cette migration remplace seulement la fonction jours_ouvres (écrite dans la migration 0010) : le reste ne change pas.

create or replace function public.jours_ouvres(p_debut date, p_fin date, p_heure_debut time, p_heure_fin time)
returns numeric language plpgsql stable set search_path = public as $$
declare
  v_jour date;
  v_total numeric := 0;
begin
  for v_jour in select g::date from generate_series(p_debut, p_fin, interval '1 day') as g loop
    continue when extract(isodow from v_jour) = 7 or public.est_ferie(v_jour) or public.est_fermee(v_jour);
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
