// Espace CSE : alertes sur le téléphone (Web Push) : congés, Conseil CSE, articles d’Info CSE et réunions.
// L’application les appelle après une demande de congé, une réponse, la fermeture d’une période annoncée au personnel,
// une question ou une réponse au Conseil CSE, la publication d’un article, une réunion organisée par le directeur,
// ou une réponse à une réunion (la personne convoquée prévient le directeur).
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

const reponse = (corps: unknown, statut = 200) => {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
};

// Une lecture qui échoue (droits, base injoignable…) n’est pas une ligne absente : elle remonte avec son motif, en erreur 500.
const lire = (resultat: { data: any; error: { message: string } | null }): any => {
  if (resultat.error) throw new Error(resultat.error.message);
  return resultat.data;
};

const EVENEMENTS = ['demande', 'reponse', 'fermeture', 'demande_conseil', 'reponse_conseil', 'article', 'reunion', 'reponse_reunion'];
const TEXTES: Record<string, string> = {
  reunion: 'Une réunion vous concerne. Ouvrez l’appli pour voir la date et répondre.',
  reponse_reunion: 'Une personne convoquée a répondu à votre réunion. Ouvrez l’appli pour voir le suivi.',
  demande: 'Une demande de congé est à valider.',
  reponse: 'Une de vos demandes de congé a reçu une réponse.',
  fermeture: 'Des dates sont fermées aux congés. Ouvrez l’appli pour voir lesquelles.',
  demande_conseil: 'Une nouvelle demande attend une réponse dans Conseil CSE. Ouvrez l’appli pour la voir.',
  reponse_conseil: 'Une réponse est arrivée à votre demande dans Conseil CSE. Ouvrez l’appli pour la lire.',
  article: 'Un nouvel article est publié dans Info CSE. Ouvrez l’appli pour le lire.',
};
// Où mène le clic sur l’alerte : les congés ouvrent l’onglet Congés, les réunions l’onglet Réunions, les autres l’appli.
const LIEN_CONGES = './#conges';
const LIEN_REUNIONS = './#reunions';
const LIEN_APPLI = './';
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
  const { data: moi, error: erreurMoi } = await admin
    .from('membres')
    .select('id, actif, statut_personnel, role')
    .eq('user_id', user.id)
    .maybeSingle();
  if (erreurMoi) {
    console.error('alertes, lecture des membres :', erreurMoi.message);
    return reponse({ erreur: erreurMoi.message }, 500);
  }
  if (!moi || !moi.actif) return reponse({ erreur: 'Connexion requise.' }, 403);

  const corps = (await req.json().catch(() => ({}))) as { evenement?: unknown; id?: unknown };
  const evenement = String(corps.evenement ?? '');
  const id = String(corps.id ?? '');
  if (!EVENEMENTS.includes(evenement)) return reponse({ erreur: 'Alerte inconnue.' }, 400);
  if (!UUID.test(id)) return reponse({ erreur: 'Identifiant incorrect.' }, 400);

  // Envoie le même texte à tous les téléphones de ces personnes. Un abonnement expiré (404 ou 410) est retiré.
  const envoyerA = async (membres: string[], texte: string, lien = LIEN_CONGES): Promise<number> => {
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
        resultat = await envoyerAlerte(abonnement, { titre: 'Espace CSE', corps: texte, url: lien }, cles);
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
      const conge = lire(await admin.from('conges').select('membre_id, statut').eq('id', id).maybeSingle());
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
      const conge = lire(
        await admin.from('conges').select('membre_id, decide_par, statut').eq('id', id).maybeSingle(),
      );
      if (!conge || conge.decide_par !== moi.id) return reponse({ erreur: 'Réponse introuvable.' }, 403);
      if (conge.statut === 'accepte' || conge.statut === 'refuse') {
        const { data: pose, error } = await admin
          .from('conges').update({ alerte_reponse_le: maintenant })
          .eq('id', id).is('alerte_reponse_le', null).select('id');
        if (error) throw new Error(error.message);
        if (pose && pose.length > 0) envoyees = await envoyerA([conge.membre_id], TEXTES.reponse);
      }
    } else if (evenement === 'demande_conseil') {
      // Seule la personne qui a posé la question la signale, une fois, aux personnes désignées pour la recevoir (sauf elle).
      const demande = lire(await admin.from('demandes').select('membre_id').eq('id', id).maybeSingle());
      if (!demande || demande.membre_id !== moi.id) return reponse({ erreur: 'Demande introuvable.' }, 403);
      const { data: pose, error } = await admin
        .from('demandes').update({ alerte_le: maintenant })
        .eq('id', id).is('alerte_le', null).select('id');
      if (error) throw new Error(error.message);
      if (pose && pose.length > 0) {
        const { data: designees, error: erreurDesignees } = await admin
          .from('destinataires_demandes').select('membre_id').neq('membre_id', moi.id);
        if (erreurDesignees) throw new Error(erreurDesignees.message);
        const idsDesignees = (designees ?? []).map((d) => d.membre_id);
        if (idsDesignees.length > 0) {
          const { data: actives, error: erreurActives } = await admin
            .from('membres').select('id').in('id', idsDesignees).eq('actif', true);
          if (erreurActives) throw new Error(erreurActives.message);
          envoyees = await envoyerA((actives ?? []).map((m) => m.id), TEXTES.demande_conseil, LIEN_APPLI);
        }
      }
    } else if (evenement === 'reponse_conseil') {
      // Seule la personne qui a répondu la signale, une fois, à la personne qui avait posé la question.
      const reponseConseil = lire(
        await admin.from('reponses_demandes').select('membre_id').eq('demande_id', id).maybeSingle(),
      );
      if (!reponseConseil || reponseConseil.membre_id !== moi.id) {
        return reponse({ erreur: 'Réponse introuvable.' }, 403);
      }
      const { data: pose, error } = await admin
        .from('reponses_demandes').update({ alerte_le: maintenant })
        .eq('demande_id', id).is('alerte_le', null).select('demande_id');
      if (error) throw new Error(error.message);
      if (pose && pose.length > 0) {
        const demande = lire(await admin.from('demandes').select('membre_id').eq('id', id).maybeSingle());
        if (demande) {
          const { data: auteur, error: erreurAuteur } = await admin
            .from('membres').select('id').eq('id', demande.membre_id).eq('actif', true).maybeSingle();
          if (erreurAuteur) throw new Error(erreurAuteur.message);
          if (auteur && auteur.id !== moi.id) envoyees = await envoyerA([auteur.id], TEXTES.reponse_conseil, LIEN_APPLI);
        }
      }
    } else if (evenement === 'article') {
      // Toute personne éditrice qui publie un article le signale, une fois, à tout le personnel sauf elle.
      // Même règle que la base : seuls les éditeurs et les administrateurs publient un article.
      if (!['editeur', 'admin'].includes(moi.role)) return reponse({ erreur: 'Réservé aux éditeurs.' }, 403);
      const article = lire(await admin.from('actualites').select('publie').eq('id', id).maybeSingle());
      if (!article) return reponse({ erreur: 'Article introuvable.' }, 403);
      if (article.publie) {
        const { data: pose, error } = await admin
          .from('actualites').update({ alerte_le: maintenant })
          .eq('id', id).is('alerte_le', null).select('id');
        if (error) throw new Error(error.message);
        if (pose && pose.length > 0) {
          const { data: personnel, error: erreurPersonnel } = await admin
            .from('membres').select('id').eq('actif', true).neq('id', moi.id);
          if (erreurPersonnel) throw new Error(erreurPersonnel.message);
          envoyees = await envoyerA((personnel ?? []).map((m) => m.id), TEXTES.article, LIEN_APPLI);
        }
      }
    } else if (evenement === 'reunion') {
      // Seule la personne au statut Directeur qui a organisé la réunion la signale, une fois, aux personnes convoquées (sauf elle).
      // Même règle que la base (migration 0018) : seul le statut Directeur organise une réunion.
      if (moi.statut_personnel !== 'directeur') {
        return reponse({ erreur: 'Réservé aux personnes au statut Directeur.' }, 403);
      }
      const reunion = lire(await admin.from('reunions').select('organisateur_id').eq('id', id).maybeSingle());
      if (!reunion || reunion.organisateur_id !== moi.id) return reponse({ erreur: 'Réunion introuvable.' }, 403);
      const { data: pose, error } = await admin
        .from('reunions').update({ alerte_le: maintenant })
        .eq('id', id).is('alerte_le', null).select('id');
      if (error) throw new Error(error.message);
      if (pose && pose.length > 0) {
        const { data: convoques, error: erreurConvoques } = await admin
          .from('reunion_participants').select('membre_id')
          .eq('reunion_id', id).neq('membre_id', moi.id);
        if (erreurConvoques) throw new Error(erreurConvoques.message);
        const idsConvoques = (convoques ?? []).map((c) => c.membre_id);
        if (idsConvoques.length > 0) {
          const { data: actives, error: erreurActives } = await admin
            .from('membres').select('id').in('id', idsConvoques).eq('actif', true);
          if (erreurActives) throw new Error(erreurActives.message);
          envoyees = await envoyerA((actives ?? []).map((m) => m.id), TEXTES.reunion, LIEN_REUNIONS);
        }
      }
    } else if (evenement === 'reponse_reunion') {
      // La personne convoquée qui vient de répondre le signale, une fois par réponse, à la personne qui organise (sauf elle).
      // La base réserve l’alerte en une seule écriture (migration 0020) : une même réponse ne part jamais deux fois.
      const { data: organisateur, error } = await admin.rpc('reserver_alerte_reponse_reunion', {
        p_reunion: id,
        p_membre: moi.id,
      });
      if (error) throw new Error(error.message);
      if (organisateur && organisateur !== moi.id) {
        const { data: actif, error: erreurActif } = await admin
          .from('membres').select('id').eq('id', organisateur).eq('actif', true).maybeSingle();
        if (erreurActif) throw new Error(erreurActif.message);
        if (actif) envoyees = await envoyerA([actif.id], TEXTES.reponse_reunion, LIEN_REUNIONS);
      }
    } else if (evenement === 'fermeture') {
      // Fermeture annoncée : seule la personne qui l’a créée la signale, une fois, à tout le personnel sauf elle.
      const periode = lire(
        await admin.from('periodes_fermees').select('cree_par, prevenir, rouverte_le').eq('id', id).maybeSingle(),
      );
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
    console.error('alertes :', erreur instanceof Error ? erreur.message : erreur);
    return reponse({ erreur: erreur instanceof Error ? erreur.message : 'Erreur inconnue.' }, 500);
  }
});
