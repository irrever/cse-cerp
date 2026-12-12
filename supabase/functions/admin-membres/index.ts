// Espace CSE : gestion des personnes (réservée aux administrateurs).
// La clé « service_role » n'est utilisée que côté serveur : elle n'est jamais envoyée au navigateur.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { identifiantDe } from '../_shared/identifiant.ts';
import { STATUTS, STATUTS_UNIQUES } from '../_shared/statuts.ts';

const ROLES = ['salarie', 'editeur', 'admin'];
const MAX_PAR_ENVOI = 100;
const LONGUEUR_MAX = 60;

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

const texte = (v: unknown): string => String(v ?? '').trim();

type Personne = { nom: string; prenom: string; identifiant: string };

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reponse({ erreur: 'Méthode non autorisée.' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const cleAnon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const cleService = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // 1. Qui appelle ? Supabase vérifie le jeton de l'utilisateur connecté.
  // Le jeton est passé explicitement : getUser() sans argument lit une session stockée, absente ici.
  const jeton = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jeton) return reponse({ erreur: 'Connexion requise.' }, 401);
  const appelant = createClient(url, cleAnon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user } } = await appelant.auth.getUser(jeton);
  if (!user) return reponse({ erreur: 'Connexion requise.' }, 401);

  // 2. Doit être un administrateur actif.
  const admin = createClient(url, cleService, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: moi } = await admin
    .from('membres')
    .select('id, user_id, role, actif')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!moi || !moi.actif || moi.role !== 'admin') {
    return reponse({ erreur: 'Réservé aux administrateurs.' }, 403);
  }

  const corps = await req.json().catch(() => ({}));

  const cible = async (id: unknown) => {
    const { data } = await admin
      .from('membres')
      .select('id, user_id')
      .eq('id', String(id ?? ''))
      .maybeSingle();
    return data;
  };

  // Supprimer le compte retire seulement le lien (on delete set null) : la ligne de la liste reste.
  const retirerCompte = async (p: { user_id: string | null }) => {
    if (!p.user_id) return;
    const { error } = await admin.auth.admin.deleteUser(p.user_id);
    if (error) throw new Error(error.message);
  };

  // Les pièces jointes d'une personne sont rangées dans son dossier du bucket « pieces-jointes » : elles partent avec elle.
  // Liste et suppression par lots, jusqu'à ce que le dossier soit vide.
  const retirerPieces = async (membreId: string) => {
    for (let tour = 0; tour < 20; tour++) {
      const { data, error } = await admin.storage.from('pieces-jointes').list(membreId, { limit: 100 });
      if (error) throw new Error(error.message);
      const chemins = (data ?? []).filter((f) => f.id).map((f) => `${membreId}/${f.name}`);
      if (chemins.length === 0) return;
      const { error: erreurSuppression } = await admin.storage.from('pieces-jointes').remove(chemins);
      if (erreurSuppression) throw new Error(erreurSuppression.message);
    }
    throw new Error('Des pièces jointes restent dans le stockage.');
  };

  try {
    switch (corps.action) {
      case 'ajouter': {
        const liste: any[] = Array.isArray(corps.personnes) ? corps.personnes : [];
        if (liste.length === 0 || liste.length > MAX_PAR_ENVOI) {
          return reponse({ erreur: `Entre 1 et ${MAX_PAR_ENVOI} personnes par envoi.` }, 400);
        }
        const role = ROLES.includes(corps.role) ? corps.role : 'salarie';

        // Chaque ligne doit donner un identifiant : nom et prénom lisibles, pas trop longs.
        const fautives: number[] = [];
        const lignes: Personne[] = [];
        liste.forEach((p, i) => {
          const nom = texte(p?.nom);
          const prenom = texte(p?.prenom);
          const identifiant = identifiantDe(nom, prenom);
          if (!identifiant || nom.length > LONGUEUR_MAX || prenom.length > LONGUEUR_MAX) {
            fautives.push(i + 1);
          } else {
            lignes.push({ nom, prenom, identifiant });
          }
        });
        if (fautives.length) {
          return reponse({ erreur: `Lignes incorrectes : ${fautives.join(', ')}. Écrivez NOM;Prénom.` }, 400);
        }

        // Une même personne n'est ajoutée qu'une fois, et pas une seconde fois si elle est déjà sur la liste.
        const vus = new Set<string>();
        const uniques: Personne[] = [];
        const existants: string[] = [];
        for (const l of lignes) {
          if (vus.has(l.identifiant)) {
            existants.push(`${l.nom} ${l.prenom}`);
            continue;
          }
          vus.add(l.identifiant);
          uniques.push(l);
        }
        const { data: deja, error: erreurLecture } = await admin
          .from('membres')
          .select('identifiant')
          .in('identifiant', uniques.map((l) => l.identifiant));
        if (erreurLecture) throw new Error(erreurLecture.message);
        const presents = new Set((deja ?? []).map((x: { identifiant: string }) => x.identifiant));
        const nouvelles = uniques.filter((l) => {
          if (presents.has(l.identifiant)) {
            existants.push(`${l.nom} ${l.prenom}`);
            return false;
          }
          return true;
        });
        if (nouvelles.length) {
          const { error } = await admin.from('membres').insert(
            nouvelles.map((l) => ({ identifiant: l.identifiant, nom: l.nom, prenom: l.prenom, role })),
          );
          if (error) throw new Error(error.message);
        }
        return reponse({ ajoutes: nouvelles.length, existants });
      }

      case 'reinitialiser': {
        // Le compte est supprimé : la personne le recrée avec le QR code. La désignation pour les questions est retirée.
        const p = await cible(corps.membre_id);
        if (!p) return reponse({ erreur: 'Personne introuvable.' }, 404);
        if (p.id === moi.id) {
          return reponse({ erreur: 'Vous ne pouvez pas réinitialiser votre propre compte.' }, 400);
        }
        await retirerCompte(p);
        const { error } = await admin.from('destinataires_demandes').delete().eq('membre_id', p.id);
        if (error) throw new Error(error.message);
        return reponse({ ok: true });
      }

      case 'role': {
        if (corps.membre_id === moi.id) {
          return reponse({ erreur: 'Vous ne pouvez pas modifier votre propre rôle.' }, 400);
        }
        if (!ROLES.includes(corps.role)) return reponse({ erreur: 'Rôle inconnu.' }, 400);
        const { error } = await admin.from('membres').update({ role: corps.role }).eq('id', corps.membre_id);
        if (error) throw new Error(error.message);
        return reponse({ ok: true });
      }

      case 'statut': {
        if (corps.membre_id === moi.id) {
          return reponse({ erreur: 'Vous ne pouvez pas modifier votre propre statut.' }, 400);
        }
        const p = await cible(corps.membre_id);
        if (!p) return reponse({ erreur: 'Personne introuvable.' }, 404);
        const actif = corps.actif === true;
        if (p.user_id) {
          // Un compte désactivé ne peut plus se connecter.
          const { error } = await admin.auth.admin.updateUserById(p.user_id, {
            ban_duration: actif ? 'none' : '876000h',
          });
          if (error) throw new Error(error.message);
        }
        const { error } = await admin.from('membres').update({ actif }).eq('id', p.id);
        if (error) throw new Error(error.message);
        return reponse({ ok: true });
      }

      case 'statut_personnel': {
        // Le statut est la fonction exercée dans l'entreprise : il ne donne aucun droit. Vide = non renseigné.
        const p = await cible(corps.membre_id);
        if (!p) return reponse({ erreur: 'Personne introuvable.' }, 404);
        const statut = corps.statut ? String(corps.statut) : null;
        if (statut && !STATUTS.includes(statut)) return reponse({ erreur: 'Statut inconnu.' }, 400);
        if (statut && STATUTS_UNIQUES.includes(statut)) {
          // Un statut unique ne va pas à une deuxième personne : on nomme celle qui le détient déjà.
          const { data: autres, error: erreurAutres } = await admin
            .from('membres')
            .select('prenom, nom')
            .eq('statut_personnel', statut)
            .neq('id', p.id)
            .limit(1);
          if (erreurAutres) throw new Error(erreurAutres.message);
          if (autres && autres.length > 0) {
            return reponse({ erreur: `Ce statut est déjà attribué à ${autres[0].nom} ${autres[0].prenom}.` }, 409);
          }
        }
        const { error } = await admin.from('membres').update({ statut_personnel: statut }).eq('id', p.id);
        if (error) throw new Error(error.message);
        return reponse({ ok: true });
      }

      case 'supprimer': {
        if (corps.membre_id === moi.id) {
          return reponse({ erreur: 'Vous ne pouvez pas vous supprimer.' }, 400);
        }
        const p = await cible(corps.membre_id);
        if (!p) return reponse({ erreur: 'Personne introuvable.' }, 404);
        await retirerPieces(p.id);
        await retirerCompte(p);
        const { error } = await admin.from('membres').delete().eq('id', p.id);
        if (error) throw new Error(error.message);
        return reponse({ ok: true });
      }

      default:
        return reponse({ erreur: 'Action inconnue.' }, 400);
    }
  } catch (e) {
    console.error(e);
    return reponse(
      { erreur: 'Erreur serveur. Réessayez ; si le problème persiste, prévenez l’administrateur technique.' },
      500,
    );
  }
});
