import { CONFIG } from './config.js';
import { qrcode } from './vendor/qrcode-generator.js';

// Espace CSE : application côté navigateur.
// Deux sources de données, au même format : la démonstration (fictive, dans le navigateur)
// et Supabase (réel). Le reste de l'application ne change pas.

const ROLES = { salarie: 'Salarié', editeur: 'Élu éditeur', admin: 'Administrateur' };
const SUJETS = { droit_travail: 'Droit du travail', fiche_paie: 'Fiche de paie', autre: 'Autre sujet' };
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const app = document.getElementById('app');
const etat = {
  api: null, membre: null, onglet: 'actus', filtre: '',
  cartes: null, edition: null, flash: null, cache: {}, membres: [],
  identifiantPre: '', avisConnexion: '',
};

// ---------- utilitaires ----------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);
const paragraphe = (v) => esc(v).replace(/\n/g, '<br>');
const texte = (v) => String(v ?? '').trim();
const nettoyer = (v) => String(v ?? '').toUpperCase().replace(/[\s-]/g, '');
const aleatoire = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (o) => ALPHABET[o % ALPHABET.length]).join('');
const formaterCode = (c) => `${c.slice(0, 4)}-${c.slice(4)}`;
const dateLongue = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const dateHeure = (d) => (d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '');
const versChampLocal = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const estEditeur = () => ['editeur', 'admin'].includes(etat.membre?.role);
const estAdmin = () => etat.membre?.role === 'admin';
const flash = (message, type = 'succes') => { etat.flash = { message, type }; };

// Réduit une photo (jusqu'à 1200 px, JPEG) avant envoi : plus léger sur le réseau.
async function compresserImage(fichier, max = 1200) {
  const url = URL.createObjectURL(fichier);
  try {
    const img = await new Promise((ok, ko) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => ko(new Error('Image illisible.'));
      i.src = url;
    });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canevas = document.createElement('canvas');
    canevas.width = Math.round(img.naturalWidth * k);
    canevas.height = Math.round(img.naturalHeight * k);
    canevas.getContext('2d').drawImage(img, 0, 0, canevas.width, canevas.height);
    const blob = await new Promise((ok) => canevas.toBlob(ok, 'image/jpeg', 0.8));
    return new File([blob], 'image.jpg', { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- source 1 : démonstration (données fictives) ----------
const CLE_DEMO = 'espace-cse-demo-v2';

const visuel = (titre, sous, couleur) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">`
    + `<rect width="800" height="450" fill="${couleur}"/>`
    + `<text x="400" y="190" text-anchor="middle" font-family="Arial,sans-serif" font-size="64" font-weight="700" fill="#fff">${esc(titre)}</text>`
    + `<text x="400" y="280" text-anchor="middle" font-family="Arial,sans-serif" font-size="46" fill="#fff">${esc(sous)}</text>`
    + `<text x="400" y="390" text-anchor="middle" font-family="Arial,sans-serif" font-size="24" fill="#fff" opacity=".8">Visuel d’exemple</text>`
    + `</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
};

function semerDemo() {
  const d = {
    session: null,
    membres: [
      { id: 'demo-admin', identifiant: 'ADM001', code: 'DEMO2026', nom: 'Démo', prenom: 'Administrateur', role: 'admin', actif: true, doit_changer_code: false },
      { id: 'demo-editeur', identifiant: 'ED0001', code: 'DEMO2026', nom: 'Démo', prenom: 'Élu éditeur', role: 'editeur', actif: true, doit_changer_code: false },
      { id: 'demo-salarie', identifiant: 'SAL001', code: 'DEMO2026', nom: 'Démo', prenom: 'Salarié', role: 'salarie', actif: true, doit_changer_code: true },
    ],
    destinataires: ['demo-admin'],
    demandes: [
      {
        id: 'q1', membre_id: 'demo-salarie', auteur: 'Salarié Démo', sujet: 'fiche_paie',
        question: 'Exemple de question : je souhaite un point sur ma fiche de paie de novembre.',
        disponibilites: 'Plutôt en fin de journée', traitee: false, cree_le: '2026-12-05T08:30:00.000Z',
      },
    ],
    actualites: [
      { id: 'a1', titre: 'Soirée de fin d’année', texte: 'Texte d’exemple : le programme, le lieu et les modalités apparaîtront ici.', lieu: 'Lieu à préciser', date_evenement: '2026-12-18T19:00:00', media_path: '', publie: true, cree_le: '2026-12-01T09:00:00.000Z' },
      { id: 'a2', titre: 'Permanence du CSE', texte: 'Exemple de brouillon, visible seulement par les élus éditeurs.', lieu: '', date_evenement: null, media_path: '', publie: false, cree_le: '2026-12-04T10:00:00.000Z' },
    ],
    offres: [
      { id: 'o1', partenaire: 'Piscine (exemple)', titre: 'Entrée à -50 %', description: 'Tarif réduit sur présentation de votre carte.', url: 'https://example.org/piscine', valable_jusqu_au: '2026-12-31', media_path: visuel('Piscine', 'Entrée à -50 %', '#1f6fb2'), publie: true, cree_le: '2026-12-02T09:00:00.000Z' },
      { id: 'o2', partenaire: 'Cinéma (exemple)', titre: 'Places à tarif réduit', description: 'Exemple de description.', url: 'https://example.org/cinema', valable_jusqu_au: '', media_path: visuel('Cinéma', 'Tarif réduit', '#7a3e9d'), publie: true, cree_le: '2026-12-03T09:00:00.000Z' },
      { id: 'o3', partenaire: 'Partenaire (exemple)', titre: 'Offre en brouillon', description: '', url: '', valable_jusqu_au: '', media_path: '', publie: false, cree_le: '2026-12-04T11:00:00.000Z' },
    ],
  };
  ecrireDemo(d);
  return d;
}
// Stockage de la démonstration : le navigateur si disponible, sinon la mémoire de la page.
// Certaines visionneuses bloquent localStorage : l'application reste utilisable dans tous les cas.
const memoireDemo = new Map();
const stockage = (() => {
  try {
    localStorage.setItem('test-' + CLE_DEMO, '1');
    localStorage.removeItem('test-' + CLE_DEMO);
    return localStorage;
  } catch (_) {
    return {
      getItem: (cle) => (memoireDemo.has(cle) ? memoireDemo.get(cle) : null),
      setItem: (cle, valeur) => { memoireDemo.set(cle, String(valeur)); },
    };
  }
})();
const lireDemo = () => JSON.parse(stockage.getItem(CLE_DEMO) || 'null') || semerDemo();
const ecrireDemo = (d) => stockage.setItem(CLE_DEMO, JSON.stringify(d));

function apiDemo() {
  const trouver = (d, id) => d.membres.find((m) => m.id === id);
  const moi = (d) => trouver(d, d.session);
  const publique = ({ code, ...reste }) => reste;
  const exiger = (d) => {
    const m = moi(d);
    if (!m || !m.actif) throw new Error('Session expirée, reconnectez-vous.');
    return m;
  };
  const exigerEditeur = (d) => {
    const m = exiger(d);
    if (!['editeur', 'admin'].includes(m.role)) throw new Error('Réservé aux élus éditeurs.');
    return m;
  };
  const exigerAdmin = (d) => {
    const m = exiger(d);
    if (m.role !== 'admin') throw new Error('Réservé aux administrateurs.');
    return m;
  };
  // Désignation pour recevoir les questions : même règle que dans la base (table destinataires_demandes).
  const designe = (d) => {
    const m = moi(d);
    return Boolean(m && m.actif && d.destinataires.includes(m.id));
  };
  const exigerDestinataire = (d) => {
    const m = exiger(d);
    if (!d.destinataires.includes(m.id)) throw new Error('Réservé aux personnes désignées pour recevoir les questions.');
    return m;
  };
  const enFichier = (fichier) => new Promise((ok, ko) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(lecteur.result);
    lecteur.onerror = () => ko(lecteur.error);
    lecteur.readAsDataURL(fichier);
  });

  return {
    mode: 'demo',

    async session() {
      const m = moi(lireDemo());
      return m && m.actif ? publique(m) : null;
    },
    async connexion(identifiant, code) {
      const d = lireDemo();
      const m = d.membres.find((x) => x.identifiant === nettoyer(identifiant) && x.code === nettoyer(code) && x.actif);
      if (!m) throw new Error('Identifiant ou code incorrect.');
      d.session = m.id;
      ecrireDemo(d);
      return publique(m);
    },
    async changerCode(code) {
      const d = lireDemo();
      const m = exiger(d);
      m.code = nettoyer(code);
      m.doit_changer_code = false;
      ecrireDemo(d);
    },
    async deconnexion() {
      const d = lireDemo();
      d.session = null;
      ecrireDemo(d);
    },

    async lister(table) {
      const d = lireDemo();
      const editeur = ['editeur', 'admin'].includes(moi(d)?.role);
      return d[table]
        .filter((x) => editeur || x.publie)
        .sort((a, b) => (b.cree_le || '').localeCompare(a.cree_le || ''));
    },
    async enregistrer(table, objet) {
      const d = lireDemo();
      exigerEditeur(d);
      const maintenant = new Date().toISOString();
      if (objet.id) {
        const i = d[table].findIndex((x) => x.id === objet.id);
        if (i < 0) throw new Error('Élément introuvable.');
        d[table][i] = { ...d[table][i], ...objet, modifie_le: maintenant };
      } else {
        d[table].push({ ...objet, id: aleatoire(20).toLowerCase(), cree_le: maintenant, modifie_le: maintenant });
      }
      ecrireDemo(d);
    },
    async supprimer(table, id) {
      const d = lireDemo();
      exigerEditeur(d);
      d[table] = d[table].filter((x) => x.id !== id);
      ecrireDemo(d);
    },
    async media(fichier) { return enFichier(fichier); },
    async urlMedia(chemin) { return chemin || ''; },

    async membres() {
      const d = lireDemo();
      exigerAdmin(d);
      return d.membres
        .map((m) => ({ ...publique(m), destinataire: d.destinataires.includes(m.id) }))
        .sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr'));
    },
    async creerMembres(personnes) {
      const d = lireDemo();
      exigerAdmin(d);
      const resultats = personnes.map((p) => {
        let identifiant;
        do { identifiant = aleatoire(6); } while (d.membres.some((m) => m.identifiant === identifiant));
        const code = aleatoire(8);
        d.membres.push({
          id: aleatoire(20).toLowerCase(), identifiant, code,
          nom: p.nom, prenom: p.prenom, role: p.role, actif: true, doit_changer_code: true,
        });
        return { identifiant, code: formaterCode(code), nom: p.nom, prenom: p.prenom };
      });
      ecrireDemo(d);
      return { resultats, erreurs: [] };
    },
    async nouveauCode(id) {
      const d = lireDemo();
      exigerAdmin(d);
      const m = trouver(d, id);
      if (!m) throw new Error('Personne introuvable.');
      const code = aleatoire(8);
      m.code = code;
      m.doit_changer_code = true;
      ecrireDemo(d);
      return { identifiant: m.identifiant, code: formaterCode(code) };
    },
    async changerRole(id, role) {
      const d = lireDemo();
      exigerAdmin(d);
      if (id === d.session) throw new Error('Vous ne pouvez pas modifier votre propre rôle.');
      trouver(d, id).role = role;
      ecrireDemo(d);
    },
    async changerStatut(id, actif) {
      const d = lireDemo();
      exigerAdmin(d);
      if (id === d.session) throw new Error('Vous ne pouvez pas modifier votre propre statut.');
      trouver(d, id).actif = actif;
      ecrireDemo(d);
    },
    async supprimerMembre(id) {
      const d = lireDemo();
      exigerAdmin(d);
      if (id === d.session) throw new Error('Vous ne pouvez pas vous supprimer.');
      d.membres = d.membres.filter((m) => m.id !== id);
      d.destinataires = d.destinataires.filter((x) => x !== id);
      d.demandes = d.demandes.filter((q) => q.membre_id !== id);
      ecrireDemo(d);
    },
    async estDestinataire() {
      return designe(lireDemo());
    },
    async demandes() {
      const d = lireDemo();
      if (!designe(d)) return [];
      return [...d.demandes].sort((a, b) => b.cree_le.localeCompare(a.cree_le));
    },
    async envoyerDemande(demande) {
      const d = lireDemo();
      const m = exiger(d);
      d.demandes.push({
        ...demande,
        id: aleatoire(20).toLowerCase(),
        membre_id: m.id,
        auteur: `${m.prenom} ${m.nom}`,
        traitee: false,
        cree_le: new Date().toISOString(),
      });
      ecrireDemo(d);
    },
    async changerTraitee(id, traitee) {
      const d = lireDemo();
      exigerDestinataire(d);
      const q = d.demandes.find((x) => x.id === id);
      if (!q) throw new Error('Question introuvable.');
      q.traitee = traitee;
      ecrireDemo(d);
    },
    async supprimerDemande(id) {
      const d = lireDemo();
      exigerDestinataire(d);
      d.demandes = d.demandes.filter((x) => x.id !== id);
      ecrireDemo(d);
    },
    async changerDestinataire(id, actif) {
      const d = lireDemo();
      exigerAdmin(d);
      if (!trouver(d, id)) throw new Error('Personne introuvable.');
      d.destinataires = d.destinataires.filter((x) => x !== id);
      if (actif) d.destinataires.push(id);
      ecrireDemo(d);
    },
  };
}

// ---------- source 2 : Supabase (réel) ----------
function apiSupabase(sb) {
  const courriel = (identifiant) => `${nettoyer(identifiant).toLowerCase()}@${CONFIG.domaineEmail}`;

  const moi = async () => {
    const { data: { user }, error: erreurUtilisateur } = await sb.auth.getUser();
    if (erreurUtilisateur || !user) throw new Error('Session expirée, reconnectez-vous.');
    const { data, error } = await sb.from('membres').select('*').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    if (!data || !data.actif) {
      await sb.auth.signOut();
      throw new Error('Accès non autorisé.');
    }
    return data;
  };

  const fonction = async (action, corps = {}) => {
    const { data, error } = await sb.functions.invoke('admin-membres', { body: { action, ...corps } });
    if (error) {
      let message = error.message;
      try { message = (await error.context.json()).erreur || message; } catch (_) { /* réponse non JSON */ }
      throw new Error(message);
    }
    return data;
  };

  return {
    mode: 'supabase',

    async session() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      try { return await moi(); } catch (_) { return null; }
    },
    async connexion(identifiant, code) {
      const { error } = await sb.auth.signInWithPassword({ email: courriel(identifiant), password: nettoyer(code) });
      if (error) throw new Error('Identifiant ou code incorrect.');
      return moi();
    },
    async changerCode(code) {
      const { error } = await sb.auth.updateUser({ password: nettoyer(code) });
      if (error) throw new Error('Le code n’a pas pu être enregistré. Réessayez.');
      const { error: erreurProfil } = await sb.rpc('valider_nouveau_code');
      if (erreurProfil) throw new Error('Code enregistré, mais la mise à jour du profil a échoué. Réessayez.');
    },
    async deconnexion() { await sb.auth.signOut(); },

    async lister(table) {
      const { data, error } = await sb.from(table).select('*').order('cree_le', { ascending: false });
      if (error) throw error;
      return data;
    },
    async enregistrer(table, objet) {
      const { id, ...champs } = objet;
      const { error } = id
        ? await sb.from(table).update({ ...champs, modifie_le: new Date().toISOString() }).eq('id', id)
        : await sb.from(table).insert(champs);
      if (error) throw error;
    },
    async supprimer(table, id) {
      const { error } = await sb.from(table).delete().eq('id', id);
      if (error) throw error;
    },
    async media(fichier, dossier) {
      const chemin = `${dossier}/${new Date().getFullYear()}/${aleatoire(20).toLowerCase()}.jpg`;
      const { error } = await sb.storage.from('medias').upload(chemin, fichier, { contentType: 'image/jpeg' });
      if (error) throw error;
      return chemin;
    },
    async urlMedia(chemin) {
      if (!chemin) return '';
      const { data, error } = await sb.storage.from('medias').createSignedUrl(chemin, 3600);
      return error ? '' : data.signedUrl;
    },

    async membres() {
      const [{ data, error }, { data: designes, error: erreurDesignes }] = await Promise.all([
        sb.from('membres').select('*').order('nom'),
        sb.from('destinataires_demandes').select('membre_id'),
      ]);
      if (error) throw error;
      if (erreurDesignes) throw erreurDesignes;
      const ids = new Set(designes.map((x) => x.membre_id));
      return data.map((m) => ({ ...m, destinataire: ids.has(m.id) }));
    },
    async estDestinataire() {
      const { data, error } = await sb.rpc('est_destinataire');
      if (error) throw error;
      return data === true;
    },
    async demandes() {
      const { data, error } = await sb.from('demandes').select('*').order('cree_le', { ascending: false });
      if (error) throw error;
      return data;
    },
    async envoyerDemande(demande) {
      const { error } = await sb.from('demandes').insert(demande);
      if (error) throw error;
    },
    async changerTraitee(id, traitee) {
      const { error } = await sb.from('demandes').update({ traitee }).eq('id', id);
      if (error) throw error;
    },
    async supprimerDemande(id) {
      const { error } = await sb.from('demandes').delete().eq('id', id);
      if (error) throw error;
    },
    async changerDestinataire(id, actif) {
      const { error } = actif
        ? await sb.from('destinataires_demandes').insert({ membre_id: id })
        : await sb.from('destinataires_demandes').delete().eq('membre_id', id);
      if (error) throw error;
    },
    creerMembres: (personnes) => fonction('creer', { personnes }),
    nouveauCode: (id) => fonction('reinitialiser', { membre_id: id }),
    changerRole: (id, role) => fonction('role', { membre_id: id, role }),
    changerStatut: (id, actif) => fonction('statut', { membre_id: id, actif }),
    supprimerMembre: (id) => fonction('supprimer', { membre_id: id }),
  };
}

async function creerApi() {
  if (CONFIG.supabaseUrl && CONFIG.supabaseAnonKey) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    return apiSupabase(createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey));
  }
  return apiDemo();
}

// ---------- écrans ----------
const VUES = {
  actus: () => vueActus(),
  offres: () => vueOffres(),
  publier: () => vuePublier(),
  membres: () => vueMembres(),
  questions: () => vueQuestions(),
};

async function rendre() {
  if (!etat.membre) { app.innerHTML = vueConnexion(); return; }
  if (etat.membre.doit_changer_code) { app.innerHTML = vueNouveauCode(); return; }
  if ((etat.onglet === 'publier' && !estEditeur()) || (etat.onglet === 'membres' && !estAdmin())) {
    etat.onglet = 'actus';
  }
  app.innerHTML = `
    ${etat.api.mode === 'demo' ? '<div class="bandeau-demo no-print">Mode démonstration : données fictives</div>' : ''}
    <header class="entete no-print">
      <div>
        <h1>${esc(CONFIG.nomAppli)}</h1>
        <small>${esc(etat.membre.prenom)} ${esc(etat.membre.nom)} · ${esc(ROLES[etat.membre.role] ?? '')}</small>
      </div>
      <button class="btn petit secondaire" data-action="deconnexion">Quitter</button>
    </header>
    <main class="contenu" id="contenu"></main>
    <nav class="onglets no-print">${navigation()}</nav>`;
  await afficherOnglet();
}

function navigation() {
  const liste = [['actus', 'Actualités'], ['offres', 'Offres'], ['questions', 'Questions']];
  if (estEditeur()) liste.push(['publier', 'Publier']);
  if (estAdmin()) liste.push(['membres', 'Personnes']);
  return liste
    .map(([id, libelle]) => `<button data-action="onglet" data-val="${id}" ${etat.onglet === id ? 'aria-current="page"' : ''}>${libelle}</button>`)
    .join('');
}

async function afficherOnglet() {
  const zone = document.getElementById('contenu');
  if (!zone) return;
  const notice = etat.flash ? `<p class="${etat.flash.type}">${esc(etat.flash.message)}</p>` : '';
  etat.flash = null;
  zone.innerHTML = `${notice}<p class="muet">Chargement…</p>`;
  try {
    zone.innerHTML = notice + (await VUES[etat.onglet]());
  } catch (e) {
    zone.innerHTML = `${notice}<p class="erreur">${esc(e.message)}</p>`;
  }
}

function vueConnexion() {
  const aide = etat.api?.mode === 'demo'
    ? '<p class="meta">Démonstration : identifiants ADM001 (administrateur), ED0001 (élu éditeur) ou SAL001 (premier accès), code DEMO2026.</p>'
    : '';
  return `
  <section class="connexion">
    <h1>${esc(CONFIG.nomAppli)}</h1>
    ${etat.avisConnexion ? `<p class="erreur">${esc(etat.avisConnexion)}</p>` : ''}
    <p class="muet">Connectez-vous avec l’identifiant et le code de votre carte.</p>
    <form class="formulaire" data-form="connexion">
      <label>Identifiant <input name="identifiant" value="${esc(etat.identifiantPre)}" autocomplete="username" autocapitalize="characters" spellcheck="false" required></label>
      <label>Code <input name="code" type="password" autocomplete="current-password" autocapitalize="characters" spellcheck="false" required></label>
      <button class="btn" type="submit">Se connecter</button>
      <p class="message" role="alert"></p>
    </form>
    ${aide}
  </section>`;
}

function vueNouveauCode() {
  return `
  <section class="connexion">
    <h1>Bienvenue</h1>
    <p class="muet">Choisissez votre code personnel à 6 chiffres. Il remplacera le code de votre carte.</p>
    <form class="formulaire" data-form="nouveau-code">
      <label>Code personnel (6 chiffres)
        <input name="code" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="new-password" required>
      </label>
      <label>Confirmez le code
        <input name="confirmation" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="new-password" required>
      </label>
      <button class="btn" type="submit">Enregistrer mon code</button>
      <p class="message" role="alert"></p>
    </form>
    <button class="btn secondaire" data-action="deconnexion">Annuler</button>
  </section>`;
}

async function vueActus() {
  const items = await etat.api.lister('actualites');
  if (!items.length) return '<p class="muet">Aucune actualité pour le moment.</p>';
  const images = await Promise.all(items.map((a) => etat.api.urlMedia(a.media_path)));
  return items.map((a, i) => `
    <article class="carte">
      ${images[i] ? `<img src="${esc(images[i])}" alt="">` : ''}
      <div class="meta">${a.date_evenement ? `Le ${esc(dateHeure(a.date_evenement))}` : ''}${a.lieu ? ` · ${esc(a.lieu)}` : ''}${a.publie ? '' : ' <span class="badge">Brouillon</span>'}</div>
      <h2>${esc(a.titre)}</h2>
      ${a.texte ? `<p>${paragraphe(a.texte)}</p>` : ''}
    </article>`).join('');
}

async function vueOffres() {
  const items = await etat.api.lister('offres');
  if (!items.length) return '<p class="muet">Aucune offre pour le moment.</p>';
  const images = await Promise.all(items.map((o) => etat.api.urlMedia(o.media_path)));
  return items.map((o, i) => {
    const lien = /^https?:\/\//i.test(o.url || '') ? o.url : '';
    return `
    <article class="carte">
      ${images[i] ? `<img src="${esc(images[i])}" alt="">` : ''}
      <div class="partenaire">${esc(o.partenaire)}${o.publie ? '' : ' <span class="badge">Brouillon</span>'}</div>
      <h2>${esc(o.titre)}</h2>
      ${o.description ? `<p>${paragraphe(o.description)}</p>` : ''}
      ${o.valable_jusqu_au ? `<p class="meta">Valable jusqu’au ${esc(dateLongue(o.valable_jusqu_au))}</p>` : ''}
      ${lien ? `<a class="btn" href="${esc(lien)}" target="_blank" rel="noopener noreferrer">Voir l’offre sur le site</a>` : ''}
    </article>`;
  }).join('');
}

async function vuePublier() {
  const [actus, offres] = await Promise.all([etat.api.lister('actualites'), etat.api.lister('offres')]);
  etat.cache = { actualites: actus, offres };
  const modifActu = etat.edition?.table === 'actualites' ? etat.edition.objet : null;
  const modifOffre = etat.edition?.table === 'offres' ? etat.edition.objet : null;
  const lignes = [
    ...actus.map((a) => ligne('actualites', a, a.titre)),
    ...offres.map((o) => ligne('offres', o, `${o.partenaire} : ${o.titre}`)),
  ];
  return `
    <section class="bloc">
      <h2>${modifActu ? 'Modifier l’actualité' : 'Nouvelle actualité ou événement'}</h2>
      ${formActualite(modifActu || {})}
    </section>
    <section class="bloc">
      <h2>${modifOffre ? 'Modifier l’offre' : 'Nouvelle offre partenaire'}</h2>
      ${formOffre(modifOffre || {})}
    </section>
    <section class="bloc">
      <h2>Contenus existants</h2>
      ${lignes.join('') || '<p class="muet">Rien pour l’instant.</p>'}
    </section>`;
}

function formActualite(a = {}) {
  return `
  <form class="formulaire" data-form="actualite">
    <input type="hidden" name="id" value="${esc(a.id ?? '')}">
    <label>Titre <input name="titre" required value="${esc(a.titre ?? '')}"></label>
    <label>Texte <textarea name="texte">${esc(a.texte ?? '')}</textarea></label>
    <label>Date et heure de l’événement (facultatif)
      <input name="date_evenement" type="datetime-local" value="${esc(versChampLocal(a.date_evenement))}">
    </label>
    <label>Lieu (facultatif) <input name="lieu" value="${esc(a.lieu ?? '')}"></label>
    <label>Image (facultatif) <input name="image" type="file" accept="image/*"></label>
    ${a.media_path ? '<p class="meta">Une image est déjà jointe. En choisir une autre la remplacera.</p>' : ''}
    <label class="case"><input type="checkbox" name="publie" ${a.publie ? 'checked' : ''}> Publier maintenant</label>
    <div class="actions">
      <button class="btn" type="submit">Enregistrer</button>
      ${a.id ? '<button class="btn secondaire" type="button" data-action="annuler-edition">Annuler</button>' : ''}
    </div>
    <p class="message" role="alert"></p>
  </form>`;
}

function formOffre(o = {}) {
  return `
  <form class="formulaire" data-form="offre">
    <input type="hidden" name="id" value="${esc(o.id ?? '')}">
    <label>Partenaire <input name="partenaire" required value="${esc(o.partenaire ?? '')}"></label>
    <label>Titre de l’offre <input name="titre" required value="${esc(o.titre ?? '')}"></label>
    <label>Description <textarea name="description">${esc(o.description ?? '')}</textarea></label>
    <label>Lien vers le site <input name="url" type="url" placeholder="https://" value="${esc(o.url ?? '')}"></label>
    <label>Valable jusqu’au (facultatif) <input name="valable_jusqu_au" type="date" value="${esc(o.valable_jusqu_au ?? '')}"></label>
    <label>Image (facultatif) <input name="image" type="file" accept="image/*"></label>
    ${o.media_path ? '<p class="meta">Une image est déjà jointe. En choisir une autre la remplacera.</p>' : ''}
    <label class="case"><input type="checkbox" name="publie" ${o.publie ? 'checked' : ''}> Publier maintenant</label>
    <div class="actions">
      <button class="btn" type="submit">Enregistrer</button>
      ${o.id ? '<button class="btn secondaire" type="button" data-action="annuler-edition">Annuler</button>' : ''}
    </div>
    <p class="message" role="alert"></p>
  </form>`;
}

function ligne(table, x, libelle) {
  return `
  <div class="carte">
    <div class="meta">${x.publie ? 'Publié' : '<span class="badge">Brouillon</span>'}</div>
    <strong>${esc(libelle)}</strong>
    <div class="actions marge">
      <button class="btn petit secondaire" data-action="editer" data-table="${table}" data-id="${esc(x.id)}">Modifier</button>
      <button class="btn petit secondaire" data-action="basculer" data-table="${table}" data-id="${esc(x.id)}" data-val="${x.publie ? '0' : '1'}">${x.publie ? 'Dépublier' : 'Publier'}</button>
      <button class="btn petit danger" data-action="supprimer" data-table="${table}" data-id="${esc(x.id)}">Supprimer</button>
    </div>
  </div>`;
}

// ---------- questions du personnel ----------
async function vueQuestions() {
  const estDesigne = await etat.api.estDestinataire();
  const recues = estDesigne ? await etat.api.demandes() : [];
  return `
    ${estDesigne ? blocDemandes(recues) : ''}
    <section class="bloc">
      <h2>Poser une question</h2>
      <p class="meta">Votre question est lue seulement par les personnes désignées pour la recevoir.</p>
      ${formQuestion()}
    </section>`;
}

function blocDemandes(liste) {
  const cartes = liste.map((q) => `
    <article class="carte">
      <div class="meta">${q.traitee ? 'Traitée' : '<span class="badge">Non traitée</span>'} · ${esc(dateHeure(q.cree_le))}</div>
      <strong>De : ${esc(q.auteur)}</strong>
      <div class="meta">${esc(SUJETS[q.sujet] ?? q.sujet)}</div>
      <p>${paragraphe(q.question)}</p>
      ${q.disponibilites ? `<p class="meta">Disponibilités : ${esc(q.disponibilites)}</p>` : ''}
      <div class="actions marge">
        <button class="btn petit secondaire" data-action="basculer-demande" data-id="${esc(q.id)}" data-val="${q.traitee ? '0' : '1'}">${q.traitee ? 'Rouvrir' : 'Marquer comme traitée'}</button>
        <button class="btn petit danger" data-action="supprimer-demande" data-id="${esc(q.id)}">Supprimer</button>
      </div>
    </article>`).join('');
  return `
    <section class="bloc">
      <h2>Questions reçues</h2>
      ${cartes || '<p class="muet">Aucune question reçue pour le moment.</p>'}
    </section>`;
}

function formQuestion() {
  const sujets = Object.entries(SUJETS).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  return `
  <form class="formulaire" data-form="question">
    <label>Sujet <select name="sujet">${sujets}</select></label>
    <label>Votre question ou votre demande
      <textarea name="question" maxlength="2000" required></textarea>
    </label>
    <label>Vos disponibilités pour un échange (facultatif)
      <input name="disponibilites" maxlength="300" placeholder="Exemple : mardi ou jeudi après-midi">
    </label>
    <button class="btn" type="submit">Envoyer</button>
    <p class="message" role="alert"></p>
  </form>`;
}

async function vueMembres() {
  if (etat.cartes) return vueCartes(etat.cartes);
  etat.membres = await etat.api.membres();
  const roles = Object.entries(ROLES).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  return `
  <section class="bloc">
    <h2>Ajouter des personnes</h2>
    <form class="formulaire" data-form="creer-membres">
      <label>Une personne par ligne, au format NOM;Prénom
        <textarea name="liste" rows="6" required></textarea>
      </label>
      <label>Rôle <select name="role">${roles}</select></label>
      <button class="btn" type="submit">Créer les comptes et préparer les cartes</button>
      <p class="message" role="alert"></p>
    </form>
    <p class="meta">100 personnes au maximum par envoi. Intérimaires et CDD : même procédure. Au départ d’une personne, désactivez-la ou supprimez-la.</p>
  </section>
  <section class="bloc">
    <h2>Personnes (${etat.membres.length})</h2>
    <p class="meta">Cochez « Questions » pour désigner les personnes qui reçoivent les questions du personnel. Un administrateur ne lit ces questions que s’il est lui-même désigné. Les désignations se modifient à tout moment.</p>
    <label>Rechercher <input data-input="filtre" value="${esc(etat.filtre)}" placeholder="Nom, prénom ou identifiant"></label>
    <div class="tableau" id="liste-membres">${tableauMembres()}</div>
  </section>`;
}

function tableauMembres() {
  const f = etat.filtre.trim().toLowerCase();
  const liste = etat.membres.filter((m) => !f || `${m.nom} ${m.prenom} ${m.identifiant}`.toLowerCase().includes(f));
  if (!liste.length) return '<p class="muet" style="padding:12px">Aucune personne trouvée.</p>';
  const roles = (m) => Object.entries(ROLES)
    .map(([v, l]) => `<option value="${v}" ${m.role === v ? 'selected' : ''}>${esc(l)}</option>`)
    .join('');
  return `
  <table>
    <thead><tr><th>Nom</th><th>Prénom</th><th>Identifiant</th><th>Rôle</th><th>Statut</th><th>Questions</th><th></th></tr></thead>
    <tbody>
      ${liste.map((m) => {
        const soi = m.id === etat.membre.id;
        return `
        <tr>
          <td>${esc(m.nom)}</td>
          <td>${esc(m.prenom)}</td>
          <td><code>${esc(m.identifiant)}</code></td>
          <td><select data-change="role" data-id="${esc(m.id)}" ${soi ? 'disabled' : ''}>${roles(m)}</select></td>
          <td>${m.actif ? 'Actif' : '<span class="badge">Désactivé</span>'}</td>
          <td><input type="checkbox" data-change="destinataire" data-id="${esc(m.id)}" ${m.destinataire ? 'checked' : ''} aria-label="Reçoit les questions du personnel"></td>
          <td>
            <div class="actions">
              <button class="btn petit secondaire" data-action="nouveau-code" data-id="${esc(m.id)}">Nouveau code</button>
              <button class="btn petit secondaire" data-action="statut" data-id="${esc(m.id)}" data-val="${m.actif ? '0' : '1'}" ${soi ? 'disabled' : ''}>${m.actif ? 'Désactiver' : 'Réactiver'}</button>
              <button class="btn petit danger" data-action="supprimer-membre" data-id="${esc(m.id)}" ${soi ? 'disabled' : ''}>Supprimer</button>
            </div>
          </td>
        </tr>`;
      }).join('')}
    </tbody>
  </table>`;
}

function vueCartes(liste) {
  const adresse = location.origin + location.pathname;
  return `
  <section class="bloc">
    <div class="actions no-print">
      <button class="btn" data-action="imprimer">Imprimer les cartes</button>
      <button class="btn secondaire" data-action="fermer-cartes">Terminé</button>
    </div>
    <p class="meta no-print">Les codes ne seront plus affichés après cette page. Pour un nouveau code, utilisez « Nouveau code » dans la liste. Le QR code reprend le code de la carte : remettez-la en main propre.</p>
    <div class="zone-cartes">
      ${liste.map((p) => `
      <div class="carte-imprimable">
        <div class="corps">
          <div class="textes">
            <h3>${esc(CONFIG.nomAppli)}</h3>
            <div class="nom">${esc(p.prenom)} ${esc(p.nom)}</div>
            <div>Identifiant : <span class="cle">${esc(p.identifiant)}</span></div>
            <div>Code : <span class="cle">${esc(p.code)}</span></div>
          </div>
          <div class="qr">${qrConnexion(p, adresse)}</div>
        </div>
        <small>Scannez le QR code, ou ouvrez ${esc(adresse)}. Puis choisissez votre code personnel à 6 chiffres.</small>
      </div>`).join('')}
    </div>
  </section>`;
}

// QR code de la carte, généré dans le navigateur de l'administrateur : aucun service externe ne reçoit les codes.
function qrConnexion(p, adresse) {
  const lien = `${adresse}#i=${encodeURIComponent(p.identifiant)}&c=${encodeURIComponent(p.code.replace(/-/g, ''))}`;
  const qr = qrcode(0, 'M');
  qr.addData(lien);
  qr.make();
  return qr.createSvgTag({ cellSize: 2, scalable: true, alt: 'QR code de connexion' });
}

// ---------- actions ----------
async function enregistrerContenu(fd, table) {
  const titre = texte(fd.get('titre'));
  if (!titre) throw new Error('Le titre est obligatoire.');
  const objet = { titre, publie: fd.get('publie') === 'on' };
  if (fd.get('id')) objet.id = String(fd.get('id'));

  if (table === 'actualites') {
    objet.texte = texte(fd.get('texte'));
    objet.lieu = texte(fd.get('lieu'));
    const date = fd.get('date_evenement');
    objet.date_evenement = date ? new Date(date).toISOString() : null;
  } else {
    objet.partenaire = texte(fd.get('partenaire'));
    if (!objet.partenaire) throw new Error('Indiquez le partenaire.');
    objet.description = texte(fd.get('description'));
    objet.url = texte(fd.get('url'));
    if (objet.url && !/^https?:\/\//i.test(objet.url)) throw new Error('Le lien doit commencer par https://');
    objet.valable_jusqu_au = fd.get('valable_jusqu_au') || null;
  }

  const image = fd.get('image');
  if (image && image.size > 0) {
    objet.media_path = await etat.api.media(await compresserImage(image), table);
  }

  await etat.api.enregistrer(table, objet);
  etat.edition = null;
  flash(objet.publie ? 'Enregistré et publié.' : 'Enregistré en brouillon.');
  await afficherOnglet();
}

async function creerDepuisFormulaire(fd) {
  const lignes = String(fd.get('liste') ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lignes.length) throw new Error('Saisissez au moins une personne.');
  if (lignes.length > 100) throw new Error('100 personnes au maximum par envoi.');
  const role = String(fd.get('role') || 'salarie');
  const personnes = lignes.map((ligneTexte, i) => {
    const [nom = '', prenom = ''] = ligneTexte.split(';').map((x) => x.trim());
    if (!nom || !prenom) throw new Error(`Ligne ${i + 1} : écrivez NOM;Prénom.`);
    return { nom, prenom, role };
  });
  const { resultats, erreurs } = await etat.api.creerMembres(personnes);
  etat.cartes = resultats;
  if (erreurs.length) {
    flash(`${resultats.length} compte(s) créé(s), ${erreurs.length} en échec : ${erreurs.map((e) => `${e.nom} ${e.prenom}`).join(', ')}.`, 'erreur');
  } else {
    flash(`${resultats.length} compte(s) créé(s). Imprimez les cartes avant de quitter cette page.`);
  }
  await afficherOnglet();
}

async function traiter(form) {
  const type = form.dataset.form;
  const fd = new FormData(form);

  if (type === 'connexion') {
    etat.avisConnexion = '';
    etat.membre = await etat.api.connexion(fd.get('identifiant'), fd.get('code'));
    etat.identifiantPre = '';
    return rendre();
  }
  if (type === 'nouveau-code') {
    const code = String(fd.get('code') ?? '');
    if (!/^\d{6}$/.test(code)) throw new Error('Le code doit comporter exactement 6 chiffres.');
    if (code !== String(fd.get('confirmation') ?? '')) throw new Error('Les deux codes ne correspondent pas.');
    await etat.api.changerCode(code);
    etat.membre = { ...etat.membre, doit_changer_code: false };
    flash('Votre code personnel est enregistré.');
    return rendre();
  }
  if (type === 'actualite') return enregistrerContenu(fd, 'actualites');
  if (type === 'offre') return enregistrerContenu(fd, 'offres');
  if (type === 'creer-membres') return creerDepuisFormulaire(fd);
  if (type === 'question') {
    const question = texte(fd.get('question'));
    const disponibilites = texte(fd.get('disponibilites'));
    const sujet = String(fd.get('sujet') ?? '');
    if (!question) throw new Error('Écrivez votre question ou votre demande.');
    if ([...question].length > 2000) throw new Error('Votre question dépasse 2000 caractères.');
    if ([...disponibilites].length > 300) throw new Error('Les disponibilités dépassent 300 caractères.');
    if (!SUJETS[sujet]) throw new Error('Choisissez un sujet.');
    await etat.api.envoyerDemande({ sujet, question, disponibilites });
    flash('Votre question est envoyée. Les personnes désignées la liront.');
    await afficherOnglet();
  }
}

// ---------- événements ----------
document.addEventListener('submit', async (ev) => {
  const form = ev.target;
  if (!form.dataset.form) return;
  ev.preventDefault();
  const bouton = form.querySelector('button[type="submit"]');
  const message = form.querySelector('.message');
  if (message) { message.textContent = ''; message.className = 'message'; }
  if (bouton) bouton.disabled = true;
  try {
    await traiter(form);
  } catch (e) {
    if (message) { message.textContent = e.message; message.className = 'message erreur'; }
    if (bouton) bouton.disabled = false;
  }
});

document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const { action, id, table, val } = el.dataset;
  try {
    switch (action) {
      case 'onglet':
        etat.onglet = val;
        etat.cartes = null;
        await rendre();
        break;
      case 'deconnexion':
        await etat.api.deconnexion();
        Object.assign(etat, { membre: null, cartes: null, edition: null, flash: null });
        await rendre();
        break;
      case 'editer': {
        const objet = (etat.cache[table] || []).find((x) => x.id === id);
        etat.edition = objet ? { table, objet } : null;
        etat.onglet = 'publier';
        await rendre();
        break;
      }
      case 'annuler-edition':
        etat.edition = null;
        await afficherOnglet();
        break;
      case 'basculer':
        await etat.api.enregistrer(table, { id, publie: val === '1' });
        flash(val === '1' ? 'Publié.' : 'Repassé en brouillon.');
        await afficherOnglet();
        break;
      case 'supprimer':
        // Confirmation dans la page (confirm() est bloqué dans certaines visionneuses).
        if (el.dataset.confirme !== '1') {
          el.dataset.confirme = '1';
          el.textContent = 'Confirmer la suppression';
          break;
        }
        await etat.api.supprimer(table, id);
        flash('Supprimé.');
        await afficherOnglet();
        break;
      case 'statut':
        await etat.api.changerStatut(id, val === '1');
        flash(val === '1' ? 'Personne réactivée.' : 'Personne désactivée.');
        await afficherOnglet();
        break;
      case 'nouveau-code': {
        const r = await etat.api.nouveauCode(id);
        const p = etat.membres.find((m) => m.id === id) || {};
        etat.cartes = [{ identifiant: r.identifiant, code: r.code, nom: p.nom ?? '', prenom: p.prenom ?? '' }];
        await afficherOnglet();
        break;
      }
      case 'supprimer-membre':
        // Même confirmation dans la page que pour les contenus.
        if (el.dataset.confirme !== '1') {
          el.dataset.confirme = '1';
          el.textContent = 'Confirmer';
          break;
        }
        await etat.api.supprimerMembre(id);
        flash('Personne supprimée.');
        await afficherOnglet();
        break;
      case 'basculer-demande':
        await etat.api.changerTraitee(id, val === '1');
        flash(val === '1' ? 'Question marquée comme traitée.' : 'Question rouverte.');
        await afficherOnglet();
        break;
      case 'supprimer-demande':
        // Même confirmation dans la page que pour les autres suppressions.
        if (el.dataset.confirme !== '1') {
          el.dataset.confirme = '1';
          el.textContent = 'Confirmer la suppression';
          break;
        }
        await etat.api.supprimerDemande(id);
        flash('Question supprimée.');
        await afficherOnglet();
        break;
      case 'imprimer':
        window.print();
        break;
      case 'fermer-cartes':
        etat.cartes = null;
        await afficherOnglet();
        break;
    }
  } catch (e) {
    flash(e.message, 'erreur');
    await afficherOnglet();
  }
});

document.addEventListener('change', async (ev) => {
  const el = ev.target;
  if (el.dataset.change !== 'role' && el.dataset.change !== 'destinataire') return;
  try {
    if (el.dataset.change === 'role') {
      await etat.api.changerRole(el.dataset.id, el.value);
      flash('Rôle mis à jour.');
    } else {
      await etat.api.changerDestinataire(el.dataset.id, el.checked);
      flash(el.checked ? 'Personne désignée pour recevoir les questions.' : 'Désignation retirée.');
    }
  } catch (e) {
    flash(e.message, 'erreur');
  }
  await afficherOnglet();
});

document.addEventListener('input', (ev) => {
  if (ev.target.dataset.input !== 'filtre') return;
  etat.filtre = ev.target.value;
  const zone = document.getElementById('liste-membres');
  if (zone) zone.innerHTML = tableauMembres();
});

// ---------- carte nominative (QR code) ----------
// Le QR code ouvre l'adresse avec l'identifiant et le code dans la partie après « # » : cette partie
// n'est jamais envoyée au serveur. L'adresse est nettoyée dès la lecture.
function lireCarteQr() {
  if (!location.hash) return null;
  const parametres = new URLSearchParams(location.hash.slice(1));
  try { history.replaceState(null, '', location.pathname + location.search); } catch (_) { /* adresse non modifiable */ }
  const identifiant = nettoyer(parametres.get('i'));
  const code = nettoyer(parametres.get('c'));
  if (!/^[A-Z0-9]{6}$/.test(identifiant) || !/^[A-Z0-9]{8}$/.test(code)) return null;
  return { identifiant, code };
}

// Premier accès : connexion automatique, puis choix du code personnel.
// Carte déjà utilisée : l'application le dit, sans rien demander de plus.
async function ouvrirParCarte({ identifiant, code }) {
  if (etat.membre) {
    if (etat.membre.identifiant !== identifiant) {
      flash('Ce téléphone est connecté à un autre compte. Quittez-le pour utiliser cette carte.', 'erreur');
    } else if (!etat.membre.doit_changer_code) {
      flash('Vous avez déjà un compte sur ce téléphone : c’est terminé, vous êtes connecté.');
    }
    return;
  }
  try {
    etat.membre = await etat.api.connexion(identifiant, code);
  } catch (_) {
    etat.identifiantPre = identifiant;
    etat.avisConnexion = 'Ce code de carte n’est plus valable. Si vous avez déjà un compte, saisissez votre code personnel à 6 chiffres ci-dessous. Si vous avez reçu une nouvelle carte, scannez-la. Sinon, demandez un nouveau code à un administrateur.';
  }
}

// ---------- démarrage ----------
async function demarrer() {
  etat.api = await creerApi();
  const carte = lireCarteQr();
  etat.membre = await etat.api.session();
  if (carte) await ouvrirParCarte(carte);
  await rendre();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

demarrer().catch((e) => {
  app.innerHTML = `<p class="erreur" style="margin:16px">Impossible de démarrer l’application : ${esc(e.message)}</p>`;
});
