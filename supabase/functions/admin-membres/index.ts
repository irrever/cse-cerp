// Espace CSE : gestion des personnes (réservée aux administrateurs).
// La clé « service_role » n'est utilisée que côté serveur : elle n'est jamais envoyée au navigateur.
import { createClient } from 'npm:@supabase/supabase-js@2';

const DOMAINE = 'cse.invalid'; // identique à domaineEmail dans web/config.js
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROLES = ['salarie', 'editeur', 'admin'];
const MAX_PAR_ENVOI = 100;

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

const aleatoire = (n: number): string => {
  const octets = new Uint8Array(n);
  crypto.getRandomValues(octets);
  return Array.from(octets, (o) => ALPHABET[o % ALPHABET.length]).join('');
};
const formater = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;
const texte = (v: unknown, max = 80): string => String(v ?? '').trim().slice(0, max);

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

  const personne = async (id: string) => {
    const { data } = await admin
      .from('membres')
      .select('id, user_id, identifiant')
      .eq('id', id)
      .maybeSingle();
    return data;
  };

  const identifiantLibre = async (): Promise<string> => {
    for (let essai = 0; essai < 20; essai++) {
      const candidat = aleatoire(6);
      const { data } = await admin.from('membres').select('id').eq('identifiant', candidat).maybeSingle();
      if (!data) return candidat;
    }
    throw new Error('Aucun identifiant libre trouvé.');
  };

  try {
    switch (corps.action) {
      case 'creer': {
        const liste: any[] = Array.isArray(corps.personnes) ? corps.personnes : [];
        if (liste.length === 0 || liste.length > MAX_PAR_ENVOI) {
          return reponse({ erreur: `Entre 1 et ${MAX_PAR_ENVOI} personnes par envoi.` }, 400);
        }
        const resultats: { identifiant: string; code: string; nom: string; prenom: string }[] = [];
        const erreurs: { nom: string; prenom: string; message: string }[] = [];

        for (const p of liste) {
          const nom = texte(p?.nom);
          const prenom = texte(p?.prenom);
          const role = ROLES.includes(p?.role) ? p.role : 'salarie';
          if (!nom || !prenom) {
            erreurs.push({ nom, prenom, message: 'nom et prénom obligatoires' });
            continue;
          }
          try {
            const identifiant = await identifiantLibre();
            const code = aleatoire(8);
            const { data: cree, error: erreurCompte } = await admin.auth.admin.createUser({
              email: `${identifiant.toLowerCase()}@${DOMAINE}`,
              password: code,
              email_confirm: true,
            });
            if (erreurCompte || !cree?.user) {
              throw new Error(erreurCompte?.message ?? 'compte non créé');
            }
            const { error: erreurFiche } = await admin.from('membres').insert({
              user_id: cree.user.id,
              identifiant,
              nom,
              prenom,
              role,
              actif: true,
              doit_changer_code: true,
            });
            if (erreurFiche) {
              await admin.auth.admin.deleteUser(cree.user.id);
              throw new Error(erreurFiche.message);
            }
            resultats.push({ identifiant, code: formater(code), nom, prenom });
          } catch (e) {
            console.error('creation', e);
            erreurs.push({ nom, prenom, message: 'création impossible' });
          }
        }
        return reponse({ resultats, erreurs });
      }

      case 'reinitialiser': {
        const p = await personne(corps.membre_id);
        if (!p) return reponse({ erreur: 'Personne introuvable.' }, 404);
        const code = aleatoire(8);
        const { error } = await admin.auth.admin.updateUserById(p.user_id, { password: code });
        if (error) throw new Error(error.message);
        await admin.from('membres').update({ doit_changer_code: true }).eq('id', p.id);
        return reponse({ identifiant: p.identifiant, code: formater(code) });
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
        const p = await personne(corps.membre_id);
        if (!p) return reponse({ erreur: 'Personne introuvable.' }, 404);
        const actif = corps.actif === true;
        const { error } = await admin.auth.admin.updateUserById(p.user_id, {
          ban_duration: actif ? 'none' : '876000h',
        });
        if (error) throw new Error(error.message);
        await admin.from('membres').update({ actif }).eq('id', p.id);
        return reponse({ ok: true });
      }

      case 'supprimer': {
        if (corps.membre_id === moi.id) {
          return reponse({ erreur: 'Vous ne pouvez pas vous supprimer.' }, 400);
        }
        const p = await personne(corps.membre_id);
        if (!p) return reponse({ erreur: 'Personne introuvable.' }, 404);
        const { error } = await admin.auth.admin.deleteUser(p.user_id);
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
