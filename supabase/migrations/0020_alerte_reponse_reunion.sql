-- Espace CSE : alerte sur le téléphone du directeur quand une personne convoquée répond (migration 0020).
-- À exécuter après 0019_reunions_reponses.sql.
-- La fonction alertes réserve l'alerte ici, en une seule écriture, puis l'envoie : une même réponse ne part jamais deux fois.

alter table public.reunion_participants add column if not exists alerte_reponse_le timestamptz;

-- Réserve l'alerte pour la réponse la plus récente de cette personne. Renvoie la personne qui organise la réunion
-- si l'alerte vient d'être réservée, sinon rien (pas de réponse, réponse déjà signalée, personne non convoquée).
-- Une réponse modifiée est un nouveau « repondu_le » : elle peut donc être signalée de nouveau.
create or replace function public.reserver_alerte_reponse_reunion(p_reunion uuid, p_membre uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_organisateur uuid;
begin
  update public.reunion_participants rp
    set alerte_reponse_le = rp.repondu_le
    from public.reunions r
    where rp.reunion_id = p_reunion
      and rp.membre_id = p_membre
      and r.id = rp.reunion_id
      and rp.repondu_le is not null
      and (rp.alerte_reponse_le is null or rp.alerte_reponse_le < rp.repondu_le)
    returning r.organisateur_id into v_organisateur;
  return v_organisateur;
end;
$$;

-- Réservée au serveur (la fonction alertes, avec la clé « service_role ») : l'appli ne l'appelle jamais directement.
revoke execute on function public.reserver_alerte_reponse_reunion(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserver_alerte_reponse_reunion(uuid, uuid) to service_role;
