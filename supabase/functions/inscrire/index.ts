// Espace CSE : création du compte d'une personne inscrite sur la liste du personnel.
// Fonction publique : le QR code affiché au travail ouvre l'inscription sans connexion.
// Elle ne crée un compte que pour une ligne de la liste qui n'en a pas encore, et ne révèle pas la liste.
// La clé « service_role » n'est utilisée que côté serveur.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { identifiantDe } from '../_shared/identifiant.ts';
import { STATUTS, STATUTS_ATTRIBUES_PAR_ADMIN } from '../_shared/statuts.ts';

const DOMAINE = 'cse.invalid'; // identique à domaineEmail dans web/config.js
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

// Même message dans tous les cas de refus (absent de la liste, déjà inscrit, désactivé, erreur de saisie) :
// il ne permet pas de deviner qui figure sur la liste.
const REFUS =
  'Inscription impossible : vérifiez votre nom et votre prénom, ou demandez à un administrateur de vérifier la liste du personnel. Si vous avez déjà un compte, connectez-vous.';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reponse({ erreur: 'Méthode non autorisée.' }, 405);

  const corps = await req.json().catch(() => ({}));
  const nom = String(corps.nom ?? '').trim();
  const prenom = String(corps.prenom ?? '').trim();
  const code = String(corps.code ?? '');
  const statut = String(corps.statut ?? '');
  if (!nom || !prenom || nom.length > LONGUEUR_MAX || prenom.length > LONGUEUR_MAX) {
    return reponse({ erreur: REFUS }, 400);
  }
  if (!/^\d{6}$/.test(code)) {
    return reponse({ erreur: 'Le code personnel comporte exactement 6 chiffres.' }, 400);
  }
  // Un statut qui donne des droits (Directeur) est attribué par un administrateur, jamais choisi ici.
  if (!STATUTS.includes(statut) || STATUTS_ATTRIBUES_PAR_ADMIN.includes(statut)) {
    return reponse({ erreur: 'Choisissez votre statut dans la liste.' }, 400);
  }
  const identifiant = identifiantDe(nom, prenom);
  if (!identifiant) return reponse({ erreur: REFUS }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    // 1. La personne figure-t-elle sur la liste, active et sans compte ?
    const { data: ligne, error: erreurLecture } = await admin
      .from('membres')
      .select('id, user_id, actif, statut_personnel')
      .eq('identifiant', identifiant)
      .maybeSingle();
    if (erreurLecture) throw new Error(erreurLecture.message);
    if (!ligne || !ligne.actif || ligne.user_id) return reponse({ erreur: REFUS }, 400);

    // 2. Création du compte, confirmé d'emblée : aucun courriel n'est envoyé.
    // Si une adresse de ce nom existe déjà sans rattachement, la création échoue et la réponse reste la même.
    const { data: cree, error: erreurCompte } = await admin.auth.admin.createUser({
      email: `${identifiant}@${DOMAINE}`,
      password: code,
      email_confirm: true,
    });
    if (erreurCompte || !cree?.user) return reponse({ erreur: REFUS }, 400);

    // 3. Rattachement seulement si la ligne est toujours libre. Sinon, le compte créé est retiré.
    // Le statut choisi par la personne est enregistré dans la même écriture, sauf un statut attribué par un administrateur (Directeur) : il reste.
    const statutFinal = STATUTS_ATTRIBUES_PAR_ADMIN.includes(ligne.statut_personnel ?? '') ? ligne.statut_personnel : statut;
    const { data: rattachee, error: erreurRattachement } = await admin
      .from('membres')
      .update({ user_id: cree.user.id, statut_personnel: statutFinal })
      .eq('id', ligne.id)
      .is('user_id', null)
      .select('id');
    if (erreurRattachement || !rattachee?.length) {
      await admin.auth.admin.deleteUser(cree.user.id);
      return reponse({ erreur: REFUS }, 400);
    }
    return reponse({ ok: true });
  } catch (e) {
    console.error(e);
    return reponse(
      { erreur: 'Erreur serveur. Réessayez ; si le problème persiste, prévenez l’administrateur technique.' },
      500,
    );
  }
});
