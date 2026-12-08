-- Espace CSE, congés : l’auteur retire ses demandes annulées de « Mes demandes ».
-- À exécuter après 0012_motif_fermeture_facultatif.sql. Seules les demandes au statut « annulée » sont concernées :
-- une demande en attente, acceptée ou refusée ne peut pas être supprimée par son auteur.

-- Une demande annulée de la personne connectée.
create or replace function public.supprimer_conge(p_conge uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_membre uuid := public.mon_membre_id();
begin
  if v_membre is null then
    raise exception 'Connexion requise.';
  end if;
  delete from public.conges c
   where c.id = p_conge and c.membre_id = v_membre and c.statut = 'annule';
  if not found then
    raise exception 'Seules les demandes annulées peuvent être supprimées.';
  end if;
end;
$$;

-- Toutes les demandes annulées de la personne connectée. Renvoie le nombre supprimé.
create or replace function public.supprimer_annulations()
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_membre uuid := public.mon_membre_id();
  v_nombre integer;
begin
  if v_membre is null then
    raise exception 'Connexion requise.';
  end if;
  delete from public.conges c where c.membre_id = v_membre and c.statut = 'annule';
  get diagnostics v_nombre = row_count;
  return v_nombre;
end;
$$;

revoke execute on function public.supprimer_conge(uuid), public.supprimer_annulations() from public, anon;
grant execute on function public.supprimer_conge(uuid), public.supprimer_annulations() to authenticated;
