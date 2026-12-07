// Espace CSE : alertes sur le téléphone (Web Push), pour les congés.
// L’application l’appelle après une demande, une réponse, ou la fermeture d’une période annoncée au personnel.
// Le texte des alertes est générique : aucun nom ni aucune date ne sort vers les services de notification.
// Chaque alerte ne part qu’une fois : le drapeau (alerte_…_le) est posé avant l’envoi, en une seule écriture.
// Les clés VAPID privées et la clé « service_role » ne sont lues que côté serveur.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { type ClesVapid, envoyerAlerte } from '../_shared/push.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const reponse = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), {
    status: statut,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });

const EVENEMENTS = ['demande', 'reponse', 'fermeture'];
const TEXTES: Record<string, string> = {
  demande: 'Une demande de congé est à valider.',
  reponse: 'Une de vos demandes de congé a reçu une réponse.',
  fermeture: 'Des dates sont fermées aux congés. Ouvrez l’appli pour voir lesquelles.',
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reponse({ erreur: 'Méthode non autorisée.' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const cleAnon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const cleService = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const cles: ClesVapid = {
    publique: Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
    privee: Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
    sujet: Deno.env.get('VAPID_SUJET') ?? '',
  };
  if (!cles.publique || !cles.privee || !cles.sujet) {
    return reponse({ erreur: 'Les alertes ne sont pas encore configurées.' }, 500);
  }

  // 1. Qui appelle ? Supabase vérifie le jeton de la personne connectée (même méthode que admin-membres).
  const jeton = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jeton) return reponse({ erreur: 'Connexion requise.' }, 401);
  const appelant = createClient(url, cleAnon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user } } = await appelant.auth.getUser(jeton);
  if (!user) return reponse({ erreur: 'Connexion requise.' }, 401);

  // 2. Doit être une personne active.
  const admin = createClient(url, cleService, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: moi } = await admin
    .from('membres')
    .select('id, actif, statut_personnel')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!moi || !moi.actif) return reponse({ erreur: 'Connexion requise.' }, 403);

  const corps = (await req.json().catch(() => ({}))) as { evenement?: unknown; id?: unknown };
  const evenement = String(corps.evenement ?? '');
  const id = String(corps.id ?? '');
  if (!EVENEMENTS.includes(evenement)) return reponse({ erreur: 'Alerte inconnue.' }, 400);
  if (!UUID.test(id)) return reponse({ erreur: 'Identifiant incorrect.' }, 400);

  // Envoie le même texte à tous les téléphones de ces personnes. Un abonnement expiré (404 ou 410) est retiré.
  const envoyerA = async (membres: string[], texte: string): Promise<number> => {
    if (membres.length === 0) return 0;
    const { data: abonnements, error } = await admin
      .from('abonnements_push')
      .select('endpoint, cle_p256dh, secret_auth')
      .in('membre_id', membres);
    if (error) throw new Error(error.message);
    let envoyees = 0;
    for (const abonnement of abonnements ?? []) {
      let resultat: string;
      try {
        resultat = await envoyerAlerte(abonnement, { titre: 'Espace CSE', corps: texte, url: './#conges' }, cles);
      } catch {
        resultat = 'echec'; // clé d’abonnement illisible : on passe au suivant
      }
      if (resultat === 'envoye') envoyees++;
      if (resultat === 'abonnement-expire') {
        await admin.from('abonnements_push').delete().eq('endpoint', abonnement.endpoint);
      }
    }
    return envoyees;
  };

  try {
    let envoyees = 0;
    const maintenant = new Date().toISOString();

    if (evenement === 'demande') {
      // Seule la personne qui a fait la demande la signale, une fois, tant qu’elle est en attente.
      const { data: conge } = await admin.from('conges').select('membre_id, statut').eq('id', id).maybeSingle();
      if (!conge || conge.membre_id !== moi.id) return reponse({ erreur: 'Demande introuvable.' }, 403);
      if (conge.statut === 'en_attente') {
        const { data: pose, error } = await admin
          .from('conges').update({ alerte_demande_le: maintenant })
          .eq('id', id).is('alerte_demande_le', null).select('id');
        if (error) throw new Error(error.message);
        if (pose && pose.length > 0) {
          const { data: responsables, error: erreurResponsables } = await admin
            .from('membres').select('id')
            .eq('actif', true).eq('statut_personnel', 'responsable_exploitation').neq('id', moi.id);
          if (erreurResponsables) throw new Error(erreurResponsables.message);
          envoyees = await envoyerA((responsables ?? []).map((m) => m.id), TEXTES.demande);
        }
      }
    } else if (evenement === 'reponse') {
      // Seule la personne qui a répondu la signale, une fois, à la personne qui avait demandé.
      const { data: conge } = await admin
        .from('conges').select('membre_id, decide_par, statut').eq('id', id).maybeSingle();
      if (!conge || conge.decide_par !== moi.id) return reponse({ erreur: 'Réponse introuvable.' }, 403);
      if (conge.statut === 'accepte' || conge.statut === 'refuse') {
        const { data: pose, error } = await admin
          .from('conges').update({ alerte_reponse_le: maintenant })
          .eq('id', id).is('alerte_reponse_le', null).select('id');
        if (error) throw new Error(error.message);
        if (pose && pose.length > 0) envoyees = await envoyerA([conge.membre_id], TEXTES.reponse);
      }
    } else {
      // Fermeture annoncée : seule la personne qui l’a créée la signale, une fois, à tout le personnel sauf elle.
      const { data: periode } = await admin
        .from('periodes_fermees').select('cree_par, prevenir, rouverte_le').eq('id', id).maybeSingle();
      if (!periode || periode.cree_par !== moi.id) return reponse({ erreur: 'Période introuvable.' }, 403);
      if (periode.prevenir && !periode.rouverte_le) {
        const { data: pose, error } = await admin
          .from('periodes_fermees').update({ alerte_le: maintenant })
          .eq('id', id).is('alerte_le', null).select('id');
        if (error) throw new Error(error.message);
        if (pose && pose.length > 0) {
          const { data: personnel, error: erreurPersonnel } = await admin
            .from('membres').select('id').eq('actif', true).neq('id', moi.id);
          if (erreurPersonnel) throw new Error(erreurPersonnel.message);
          envoyees = await envoyerA((personnel ?? []).map((m) => m.id), TEXTES.fermeture);
        }
      }
    }
    return reponse({ envoyees });
  } catch (erreur) {
    return reponse({ erreur: erreur instanceof Error ? erreur.message : 'Erreur inconnue.' }, 500);
  }
});
