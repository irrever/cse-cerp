import { CONFIG } from './config.js';
import { qrcode } from './vendor/qrcode-generator.js';
import { proposerInstallation } from './installation.js';
import * as Conges from './conges.js';
import * as Reunions from './reunions.js';

// Espace CSE : application côté navigateur.
// Deux sources de données, au même format : la démonstration (fictive, dans le navigateur)
// et Supabase (réel). Le reste de l'application ne change pas.

const ROLES = { salarie: 'Salarié', editeur: 'Élu éditeur', admin: 'Administrateur' };
// Statut du personnel : la fonction exercée dans l’entreprise. La personne le choisit à la création de son compte (sauf « Directeur » et « Responsable d’exploitation », attribués par un administrateur),
// un administrateur peut le modifier dans « Salariés ». Même liste que supabase/functions/_shared/statuts.ts.
const STATUTS = {
  chauffeur_livreur: 'Chauffeur-livreur',
  chef_equipe: 'Chef d’équipe',
  commercial: 'Commercial',
  directeur: 'Directeur',
  pharmacien: 'Pharmacien',
  preparateur_commandes: 'Préparateur de commandes',
  receptionnaire: 'Réception',
  responsable_exploitation: 'Responsable d’exploitation',
  responsable_pharmacien: 'Responsable pharmacien',
  secretaire: 'Secrétaire',
  standardiste: 'Standardiste',
};
const estStatut = (v) => Object.prototype.hasOwnProperty.call(STATUTS, v);
// Statuts attribués par un administrateur seulement, car ils donnent des droits : l’inscription ne les propose pas.
const STATUTS_ATTRIBUES_PAR_ADMIN = ['directeur', 'responsable_exploitation'];
// Statuts qu’une seule personne peut détenir : une fois attribués, ils sont grisés dans les fiches des autres.
const STATUTS_UNIQUES = ['directeur', 'responsable_exploitation'];
// Statuts uniques détenus par une autre personne que « membre » : statut → « Nom Prénom » du détenteur.
const statutsPrisPar = (membre, membres) => new Map(membres
  .filter((x) => x.id !== membre.id && STATUTS_UNIQUES.includes(x.statut_personnel))
  .map((x) => [x.statut_personnel, `${x.nom} ${x.prenom}`]));
// Options du menu « Statut ». « premiere » ajoute une ligne vide en tête (« Non renseigné » dans la liste).
// « pris » (voir statutsPrisPar) grise les statuts déjà attribués à une autre personne, en indiquant laquelle.
const optionsStatuts = (valeur = '', premiere = null, exclus = [], pris = new Map()) => (premiere === null ? '' : `<option value="" ${valeur ? '' : 'selected'}>${esc(premiere)}</option>`)
  + Object.entries(STATUTS).filter(([v]) => !exclus.includes(v)).map(([v, l]) => {
    const detenteur = pris.get(v);
    return `<option value="${v}" ${valeur === v ? 'selected' : ''} ${detenteur ? 'disabled' : ''}>${esc(l)}${detenteur ? ` (attribué à ${esc(detenteur)})` : ''}</option>`;
  }).join('');
const SUJETS = { droit_travail: 'Droit du travail', fiche_paie: 'Fiche de paie', autre: 'Autre sujet' };
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ECHEC_CONNEXION = 'Nom, prénom ou code incorrect.';
const REFUS_INSCRIPTION = 'Inscription impossible : vérifiez votre nom et votre prénom, ou demandez à un administrateur de vérifier la liste du personnel. Si vous avez déjà un compte, connectez-vous.';
const MSG_STATUT = 'Choisissez votre statut dans la liste.';
const MSG_DEJA_REPONDU = 'Cette demande a déjà reçu une réponse.';
const MSG_PIECE_TROP_GROSSE = 'La pièce jointe dépasse 50 Mo. Prenez une photo plus petite ou un PDF plus léger.';
const MSG_FICHIER_TROP_GROS = 'Le fichier dépasse 50 Mo. Prenez un fichier plus léger.';
const PIECE_MAX = 50 * 1024 * 1024; // même limite que le bucket « pieces-jointes » de la base
const PIECE_LARGEUR_MAX = 2000; // une photo est réduite à 2000 px avant envoi
const app = document.getElementById('app');
const etat = {
  api: null, membre: null, ecran: 'connexion', onglet: 'actus', filtre: '',
  affiche: false, edition: null, cache: {}, membres: [],
  ouvertes: new Set(), // lignes et blocs repliés dans « Salariés », gardés entre deux affichages
  vuAvant: { reponses: null, questions: null }, // visite précédente de « Mes demandes » et de la boîte : ce qui est arrivé depuis est « Nouvelle »
  dispo: null, // choix du petit calendrier des disponibilités, dans le formulaire de question (voir dispoEtat)
  conge: null, // brouillon de la demande de congé (voir brouillonConge), gardé entre deux affichages
  congesOnglet: null, // « demander », « mes », « valider » ou « fermetures » ; null : choix automatique (voir vueConges)
  congeCache: null, // périodes fermées et demandes déjà lues, pour le calendrier (voir formulaireConge)
};

// ---------- utilitaires ----------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);
const paragraphe = (v) => esc(v).replace(/\n/g, '<br>');
const texte = (v) => String(v ?? '').trim();
// Recherche sans accents ni majuscules : « lea » trouve « Léa », « salarie » trouve « Salarié ».
const sansAccent = (v) => String(v ?? '')
  .replace(/œ/gi, 'oe').replace(/æ/gi, 'ae')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase();
const nettoyer = (v) => String(v ?? '').toUpperCase().replace(/[\s-]/g, '');
const aleatoire = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (o) => ALPHABET[o % ALPHABET.length]).join('');
const dateLongue = (d) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const dateHeure = (d) => (d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '');
const versChampLocal = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const estEditeur = () => ['editeur', 'admin'].includes(etat.membre?.role);
const estAdmin = () => etat.membre?.role === 'admin';
// Message bref : une page descend du haut de l’écran, reste le temps de la lire, puis remonte. Un nouveau message
// remplace celui qui est affiché. Ni la page ni le texte ne prennent le toucher.
let minuterieFlash = null;
const flash = (message, type = 'succes') => {
  const texte = String(message ?? '');
  const zone = document.getElementById('zone-volet');
  if (!zone) return;
  clearTimeout(minuterieFlash);
  zone.querySelectorAll('.feuille-message').forEach((ancien) => ancien.remove());
  const page = document.createElement('div');
  page.className = `feuille feuille-message feuille-${type}`;
  page.setAttribute('role', type === 'erreur' ? 'alert' : 'status');
  page.textContent = texte;
  zone.append(page);
  const duree = Math.min(15000, Math.max(4000, 2500 + [...texte].length * 45));
  minuterieFlash = setTimeout(() => retirerFeuille(page), duree);
};

// Une page qui a fini son temps remonte, puis disparaît.
function retirerFeuille(page) {
  page.classList.add('sort');
  setTimeout(() => page.remove(), 450);
}
// Dates lues dans la base (microsecondes possibles), comparées en millisecondes. Une visite jamais faite a la valeur null : tout est nouveau.
const millisecondes = (iso) => (iso ? Date.parse(String(iso).replace(/(\.\d{3})\d+/, '$1')) : -Infinity);
const estNouvelle = (cree, vuAvant) => millisecondes(cree) > millisecondes(vuAvant);
let dernierAvis = ''; // dernier relevé des avis : les enveloppes ne sont redessinées que s'il a changé
let avisCourant = null; // dernier relevé des avis, pour redessiner la barre du bas seule

// Identifiant technique « nom.prenom » : minuscules, sans accent, espace ni signe. Il retrouve la personne
// sur la liste et sert d'identifiant de connexion. Même règle que identifiantDe() côté serveur.
const radical = (v) => String(v ?? '')
  .replace(/œ/gi, 'oe').replace(/æ/gi, 'ae')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const identifiantDe = (nom, prenom) => {
  const n = radical(nom);
  const p = radical(prenom);
  return n && p ? `${n}.${p}` : '';
};

// Code personnel : 6 chiffres, lu dans le formulaire.
function lireCodePersonnel(fd) {
  const code = String(fd.get('code') ?? '').trim();
  if (!/^\d{6}$/.test(code)) throw new Error('Le code personnel comporte exactement 6 chiffres.');
  return code;
}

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
    if (!img.naturalWidth) throw new Error('Image illisible.');
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canevas = document.createElement('canvas');
    canevas.width = Math.round(img.naturalWidth * k);
    canevas.height = Math.round(img.naturalHeight * k);
    const contexte = canevas.getContext('2d');
    // Fond blanc : une image transparente (PNG) reste lisible en JPEG, au lieu de devenir noire.
    contexte.fillStyle = '#fff';
    contexte.fillRect(0, 0, canevas.width, canevas.height);
    contexte.drawImage(img, 0, 0, canevas.width, canevas.height);
    const blob = await new Promise((ok) => canevas.toBlob(ok, 'image/jpeg', 0.8));
    if (!blob) throw new Error('Image illisible.');
    return new File([blob], 'image.jpg', { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Pièce jointe d'une question : une photo (réduite, en JPEG) ou un PDF, 50 Mo au maximum.
// Renvoie null quand aucun fichier n'est choisi.
async function preparerPiece(fichier) {
  if (!fichier || fichier.size === 0) return null;
  const pdf = fichier.type === 'application/pdf' || (!fichier.type && /\.pdf$/i.test(fichier.name));
  if (pdf) {
    if (fichier.size > PIECE_MAX) throw new Error(MSG_PIECE_TROP_GROSSE);
    return { fichier, type: 'application/pdf' };
  }
  if (!fichier.type.startsWith('image/')) throw new Error('Joignez une photo ou un fichier PDF.');
  let photo;
  try {
    photo = await compresserImage(fichier, PIECE_LARGEUR_MAX);
  } catch (_) {
    throw new Error('Cette photo ne peut pas être lue. Essayez une autre photo, ou un PDF.');
  }
  if (photo.size > PIECE_MAX) throw new Error(MSG_PIECE_TROP_GROSSE);
  return { fichier: photo, type: 'image/jpeg' };
}

// Nom de fichier sûr pour le stockage : lettres, chiffres, tirets et tirets bas, sans accent ni espace. L'extension est gardée.
function nomSur(nom) {
  const sansAccent = String(nom || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const point = sansAccent.lastIndexOf('.');
  const base = (point > 0 ? sansAccent.slice(0, point) : sansAccent)
    .replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'fichier';
  const extension = point > 0 ? sansAccent.slice(point + 1).replace(/[^A-Za-z0-9]/g, '').toLowerCase().slice(0, 10) : '';
  return extension ? `${base}.${extension}` : base;
}

// Fichier joint à une publication. Un article accepte tous les formats : une photo est réduite en JPEG et s'affiche dans la carte ;
// tout autre fichier est envoyé tel quel, 50 Mo au maximum, et se télécharge. Une offre n'accepte que la photo.
async function preparerFichierPublication(fichier, table) {
  if (fichier.type.startsWith('image/')) {
    try {
      return { fichier: await compresserImage(fichier), photo: true };
    } catch (_) {
      if (table !== 'actualites') throw new Error('Cette photo ne peut pas être lue. Essayez une autre photo.');
      // Un format que le navigateur ne sait pas lire (HEIC, par exemple) est envoyé tel quel, comme un autre fichier.
    }
  } else if (table !== 'actualites') {
    throw new Error('Joignez une photo.');
  }
  if (fichier.size > PIECE_MAX) throw new Error(MSG_FICHIER_TROP_GROS);
  return { fichier, photo: false };
}

// ---------- source 1 : démonstration (données fictives) ----------
const CLE_DEMO = 'espace-cse-demo-v4';

const visuel = (titre, sous, couleur) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">`
    + `<rect width="800" height="450" fill="${couleur}"/>`
    + `<text x="400" y="190" text-anchor="middle" font-family="Arial,sans-serif" font-size="64" font-weight="700" fill="#fff">${esc(titre)}</text>`
    + `<text x="400" y="280" text-anchor="middle" font-family="Arial,sans-serif" font-size="46" fill="#fff">${esc(sous)}</text>`
    + `<text x="400" y="390" text-anchor="middle" font-family="Arial,sans-serif" font-size="24" fill="#fff" opacity=".8">Visuel d’exemple</text>`
    + `</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
};

// Dates de démonstration : un jour ouvré (ni dimanche, ni jour férié), à n jours d’aujourd’hui.
const jourOuvreDans = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  let k = Conges.cleDeDate(d);
  while (Conges.jourSemaine(k) === 0 || Conges.estFerie(k)) {
    d.setDate(d.getDate() + 1);
    k = Conges.cleDeDate(d);
  }
  return k;
};
// Une demande de congé de démonstration : son nombre de jours est calculé comme le fait la base.
const congeExemple = (c) => ({
  heure_debut: null, heure_fin: null, motif: '', decide_par: null, decide_le: null, reponse: '',
  vue_par_demandeur: false, alerte_demande_le: null, alerte_reponse_le: null, ...c,
  nombre: Conges.decompte({ debut: c.debut, fin: c.fin, heureDebut: c.heure_debut ?? '', heureFin: c.heure_fin ?? '' }),
});
function semerDemo() {
  // Une personne de la liste : inscrite (code 123456) ou pas encore inscrite.
  const membre = (id, nom, prenom, role, inscrit, statut = null) => ({
    id, identifiant: identifiantDe(nom, prenom), nom, prenom, role, actif: true, statut_personnel: statut,
    inscrit, code: inscrit ? '123456' : null, cree_le: '2026-11-02T09:00:00.000Z',
  });
  const d = {
    session: null,
    membres: [
      membre('demo-admin', 'Démo', 'Administrateur', 'admin', true, 'directeur'),
      membre('demo-editeur', 'Démo', 'Élu éditeur', 'editeur', true, 'responsable_exploitation'),
      membre('demo-salarie', 'Démo', 'Salarié', 'salarie', true, 'preparateur_commandes'),
      membre('demo-lea', 'Dupont', 'Léa', 'salarie', false),
    ],
    destinataires: ['demo-admin'],
    reunions: [],
    reponses: [],
    vues: {},
    demandes: [
      {
        id: 'q1', membre_id: 'demo-salarie', auteur: 'Salarié Démo', sujet: 'fiche_paie',
        question: 'Exemple de demande : je souhaite un point sur ma fiche de paie de novembre.',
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
    conges: [
      congeExemple({ id: 'c1', membre_id: 'demo-admin', type: 'payes', debut: jourOuvreDans(26), fin: jourOuvreDans(28), motif: 'Démarches personnelles', statut: 'en_attente', cree_le: '2026-12-06T10:00:00.000Z' }),
      congeExemple({ id: 'c2', membre_id: 'demo-salarie', type: 'payes', debut: jourOuvreDans(30), fin: jourOuvreDans(30), heure_debut: '11:00', heure_fin: '16:30', statut: 'accepte', cree_le: '2026-12-04T14:00:00.000Z', decide_par: 'demo-editeur', decide_le: '2026-12-05T09:30:00.000Z', reponse: 'Bien noté, bonne fin de journée.' }),
    ],
    periodes: [
      { id: 'p1', debut: jourOuvreDans(10), fin: jourOuvreDans(22), motif: 'Inventaire annuel : entrepôt fermé aux congés.', prevenir: true, cree_par: 'demo-editeur', cree_le: '2026-12-02T09:00:00.000Z', alerte_le: '2026-12-02T09:05:00.000Z', rouverte_le: null },
      { id: 'p2', debut: jourOuvreDans(40), fin: jourOuvreDans(44), motif: 'Forte activité : congés non ouverts cette semaine-là.', prevenir: false, cree_par: 'demo-editeur', cree_le: '2026-12-03T09:00:00.000Z', alerte_le: null, rouverte_le: null },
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
      removeItem: (cle) => { memoireDemo.delete(cle); },
    };
  }
})();
// Rester connecté : case cochée à la connexion. Cochée, la session reste sur ce téléphone ; décochée, elle ne vaut que pour
// cette visite de l'application (sessionStorage) : à la prochaine ouverture, il faut se reconnecter.
const CLE_RESTER = 'espace-cse-rester-connecte';
const CLE_SESSION_DEMO = 'espace-cse-session-demo';
const memoireVisite = new Map();
const visite = (() => {
  try {
    sessionStorage.setItem('test-' + CLE_RESTER, '1');
    sessionStorage.removeItem('test-' + CLE_RESTER);
    return sessionStorage;
  } catch (_) {
    return {
      getItem: (cle) => (memoireVisite.has(cle) ? memoireVisite.get(cle) : null),
      setItem: (cle, valeur) => { memoireVisite.set(cle, String(valeur)); },
      removeItem: (cle) => { memoireVisite.delete(cle); },
    };
  }
})();
const restePermanent = () => stockage.getItem(CLE_RESTER) === '1';
const preferenceRester = (rester) => stockage.setItem(CLE_RESTER, rester ? '1' : '0');
// Session de Supabase : rangée là où la case l'indique.
const stockageSession = {
  getItem: (cle) => (restePermanent() ? stockage : visite).getItem(cle),
  setItem: (cle, valeur) => (restePermanent() ? stockage : visite).setItem(cle, valeur),
  removeItem: (cle) => { stockage.removeItem(cle); visite.removeItem(cle); },
};

// Démonstration : la session est rangée comme la case l'indique (voir ci-dessus).
const lireDemo = () => {
  const d = JSON.parse(stockage.getItem(CLE_DEMO) || 'null') || semerDemo();
  if (!restePermanent()) d.session = visite.getItem(CLE_SESSION_DEMO) || null;
  return d;
};
const ecrireDemo = (d) => {
  if (restePermanent()) {
    visite.removeItem(CLE_SESSION_DEMO);
    stockage.setItem(CLE_DEMO, JSON.stringify(d));
  } else {
    visite.setItem(CLE_SESSION_DEMO, d.session ?? '');
    stockage.setItem(CLE_DEMO, JSON.stringify({ ...d, session: null }));
  }
};

function apiDemo() {
  const trouver = (d, id) => d.membres.find((m) => m.id === id);
  const moi = (d) => trouver(d, d.session);
  const publique = ({ code, ...reste }) => reste;
  const exiger = (d) => {
    const m = moi(d);
    if (!m || !m.actif || !m.inscrit) throw new Error('Session expirée, reconnectez-vous.');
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
  // Statut Directeur (réunions) : même règle que dans la base, migration 0018.
  const exigerDirecteur = (d) => {
    const m = exiger(d);
    if (m.statut_personnel !== 'directeur') throw new Error('Réservé aux personnes au statut Directeur.');
    return m;
  };
  // Désignation pour recevoir les demandes : même règle que dans la base (table destinataires_demandes).
  const designe = (d) => {
    const m = moi(d);
    return Boolean(m && m.actif && m.inscrit && d.destinataires.includes(m.id));
  };
  const exigerDestinataire = (d) => {
    const m = exiger(d);
    if (!d.destinataires.includes(m.id)) throw new Error('Réservé aux personnes désignées pour recevoir les demandes.');
    return m;
  };
  const enFichier = (fichier) => new Promise((ok, ko) => {
    const lecteur = new FileReader();
    lecteur.onload = () => ok(lecteur.result);
    lecteur.onerror = () => ko(lecteur.error);
    lecteur.readAsDataURL(fichier);
  });
  // Donnée de la démonstration (fichier rangé en texte) : devient une adresse ouvrable dans le navigateur.
  const adresseDonnees = (valeur) => {
    if (!valeur) return '';
    const [entete, donnees] = valeur.split(',');
    const type = entete.slice(5, entete.indexOf(';'));
    const octets = Uint8Array.from(atob(donnees), (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([octets], { type }));
  };

  // Réponse visible seulement par son auteur et par la personne qui a répondu (même règle que dans la base).
  const avecReponse = (d, q, m) => {
    const r = (d.reponses ?? []).find((x) => x.demande_id === q.id && (x.membre_id === m.id || q.membre_id === m.id));
    return { ...q, reponse: r ? { repondant: r.repondant, texte: r.texte, cree_le: r.cree_le } : null };
  };

  // ---------- congés (démonstration) : mêmes règles que dans la base, migration 0010 ----------
  const responsable = (m) => m?.statut_personnel === 'responsable_exploitation';
  const exigerResponsable = (d) => {
    const m = exiger(d);
    if (!responsable(m)) throw new Error('Réservé aux personnes au statut Responsable d’exploitation.');
    return m;
  };
  const aujourdhuiCle = () => Conges.cleDeDate(new Date());
  const fermeeDemo = (d) => (k) => (d.periodes ?? []).some((p) => !p.rouverte_le && k >= p.debut && k <= p.fin);
  const chevaucheDemo = (d, m) => (debut, fin) => (d.conges ?? []).some((c) => c.membre_id === m.id
    && ['en_attente', 'accepte'].includes(c.statut) && c.debut <= fin && c.fin >= debut);
  const nomDe = (d, id) => {
    const m = trouver(d, id);
    return m ? `${m.prenom} ${m.nom}` : null;
  };

  return {
    mode: 'demo',

    async session() {
      const m = moi(lireDemo());
      return m && m.actif && m.inscrit ? publique(m) : null;
    },
    async connexion(nom, prenom, code) {
      const d = lireDemo();
      const identifiant = identifiantDe(nom, prenom);
      const m = identifiant && d.membres.find((x) => x.identifiant === identifiant && x.inscrit && x.actif && x.code === nettoyer(code));
      if (!m) throw new Error(ECHEC_CONNEXION);
      d.session = m.id;
      ecrireDemo(d);
      return publique(m);
    },
    async inscrire(nom, prenom, code, statut) {
      const d = lireDemo();
      if (!estStatut(statut) || STATUTS_ATTRIBUES_PAR_ADMIN.includes(statut)) throw new Error(MSG_STATUT);
      const identifiant = identifiantDe(nom, prenom);
      const m = identifiant && d.membres.find((x) => x.identifiant === identifiant);
      if (!m || m.inscrit || !m.actif) throw new Error(REFUS_INSCRIPTION);
      m.code = nettoyer(code);
      // Un statut attribué par un administrateur (Directeur) reste tel quel, comme dans la base.
      m.statut_personnel = STATUTS_ATTRIBUES_PAR_ADMIN.includes(m.statut_personnel) ? m.statut_personnel : statut;
      m.inscrit = true;
      d.session = m.id;
      ecrireDemo(d);
      return publique(m);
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
    // Un fichier de la démonstration (donnée) devient une adresse ouvrable ; une photo reste l'adresse elle-même.
    async urlMedia(chemin) { return chemin?.startsWith('data:') && !estPhoto(chemin) ? adresseDonnees(chemin) : chemin || ''; },
    // Pièce de la démonstration : rangée avec la question, elle devient une adresse ouvrable dans le navigateur.
    async urlPiece(valeur) { return adresseDonnees(valeur); },

    async membres() {
      const d = lireDemo();
      exigerAdmin(d);
      return d.membres
        .map((m) => ({ ...publique(m), destinataire: d.destinataires.includes(m.id) }))
        .sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr'));
    },
    async ajouter(personnes, role) {
      const d = lireDemo();
      exigerAdmin(d);
      const maintenant = new Date().toISOString();
      const existants = [];
      let ajoutes = 0;
      for (const p of personnes) {
        const identifiant = identifiantDe(p.nom, p.prenom);
        if (!identifiant) throw new Error('Nom ou prénom non reconnu.');
        if (d.membres.some((m) => m.identifiant === identifiant)) {
          existants.push(`${p.nom} ${p.prenom}`);
          continue;
        }
        d.membres.push({
          id: aleatoire(20).toLowerCase(), identifiant, nom: p.nom, prenom: p.prenom,
          role, actif: true, inscrit: false, code: null, cree_le: maintenant,
        });
        ajoutes += 1;
      }
      ecrireDemo(d);
      return { ajoutes, existants };
    },
    async reinitialiser(id) {
      const d = lireDemo();
      exigerAdmin(d);
      if (id === d.session) throw new Error('Vous ne pouvez pas réinitialiser votre propre compte.');
      const m = trouver(d, id);
      if (!m) throw new Error('Personne introuvable.');
      m.inscrit = false;
      m.code = null;
      d.destinataires = d.destinataires.filter((x) => x !== id);
      ecrireDemo(d);
    },
    async changerRole(id, role) {
      const d = lireDemo();
      exigerAdmin(d);
      if (id === d.session) throw new Error('Vous ne pouvez pas modifier votre propre rôle.');
      trouver(d, id).role = role;
      ecrireDemo(d);
    },
    async changerStatutPersonnel(id, statut) {
      const d = lireDemo();
      exigerAdmin(d);
      if (statut && !estStatut(statut)) throw new Error('Statut inconnu.');
      // Comme le serveur : un statut unique ne va pas à une deuxième personne.
      if (statut && STATUTS_UNIQUES.includes(statut)) {
        const detenteur = d.membres.find((x) => x.id !== id && x.statut_personnel === statut);
        if (detenteur) throw new Error(`Ce statut est déjà attribué à ${detenteur.nom} ${detenteur.prenom}.`);
      }
      trouver(d, id).statut_personnel = statut || null;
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
      if (d.vues) delete d.vues[id];
      // Comme dans la base : la réponse reste à l'auteur même si la personne qui a répondu est supprimée.
      d.reponses = (d.reponses ?? [])
        .filter((r) => d.demandes.some((q) => q.id === r.demande_id))
        .map((r) => (r.membre_id === id ? { ...r, membre_id: null } : r));
      ecrireDemo(d);
    },
    async estDestinataire() {
      return designe(lireDemo());
    },
    // Questions reçues : seulement pour une personne désignée, sans les siennes.
    async recues() {
      const d = lireDemo();
      if (!designe(d)) return [];
      const m = moi(d);
      return d.demandes
        .filter((q) => q.membre_id !== m.id)
        .map((q) => avecReponse(d, q, m))
        .sort((a, b) => b.cree_le.localeCompare(a.cree_le));
    },
    // Questions envoyées par la personne connectée, avec sa réponse quand elle existe.
    async mesDemandes() {
      const d = lireDemo();
      const m = exiger(d);
      return d.demandes
        .filter((q) => q.membre_id === m.id)
        .map((q) => avecReponse(d, q, m))
        .sort((a, b) => b.cree_le.localeCompare(a.cree_le));
    },
    // Même ordre de contrôle que la fonction repondre_demande de la base.
    async repondre(id, texte) {
      const d = lireDemo();
      const m = exiger(d);
      if (!d.destinataires.includes(m.id)) throw new Error('Seule une personne désignée peut répondre à une demande.');
      const reponse = String(texte ?? '').trim();
      if (!reponse || [...reponse].length > 2000) throw new Error('La réponse doit comporter entre 1 et 2000 caractères.');
      const q = d.demandes.find((x) => x.id === id);
      if (!q) throw new Error('Cette demande n’existe plus.');
      if (q.membre_id === m.id) throw new Error('On ne répond pas à sa propre demande.');
      d.reponses = d.reponses ?? [];
      if (d.reponses.some((r) => r.demande_id === id)) throw new Error('Cette demande a déjà reçu une réponse.');
      d.reponses.push({
        demande_id: id, membre_id: m.id, repondant: `${m.prenom} ${m.nom}`, texte: reponse, cree_le: new Date().toISOString(),
      });
      q.repondue = true;
      q.traitee = true;
      ecrireDemo(d);
    },
    // Avis : réponses reçues à ses questions, et pour une personne désignée, questions nouvelles et non traitées.
    async avis() {
      const d = lireDemo();
      const m = exiger(d);
      const vu = d.vues?.[m.id] ?? {};
      const designee = d.destinataires.includes(m.id);
      const reponsesNouvelles = (d.reponses ?? []).filter((r) => r.cree_le > (vu.reponses ?? '')
        && d.demandes.some((q) => q.id === r.demande_id && q.membre_id === m.id)).length;
      const aTraiter = designee ? d.demandes.filter((q) => q.membre_id !== m.id && !q.traitee) : [];
      return {
        designee,
        reponsesNouvelles,
        questionsNouvelles: aTraiter.filter((q) => q.cree_le > (vu.questions ?? '')).length,
        questionsNonTraitees: aTraiter.length,
        responsableConges: responsable(m),
        congesAValider: responsable(m) ? (d.conges ?? []).filter((c) => c.statut === 'en_attente' && c.membre_id !== m.id).length : 0,
        congesReponses: (d.conges ?? []).filter((c) => c.membre_id === m.id && ['accepte', 'refuse'].includes(c.statut) && !c.vue_par_demandeur).length,
        reunionsDirecteur: m.statut_personnel === 'directeur',
        reunionsAVenir: (d.reunions ?? []).filter((r) => r.debut > new Date().toISOString() && (r.organisateur_id === m.id || r.participants.includes(m.id))).length,
        reunionsNonLues: (d.reunions ?? []).filter((r) => r.debut > new Date().toISOString() && r.participants.includes(m.id) && !r.suivi?.[m.id]?.lu_le).length,
        // Réponses reçues à mes réunions depuis ma dernière ouverture de l’onglet (même règle que la base, migration 0019).
        reunionsReponsesNouvelles: (d.reunions ?? [])
          .filter((r) => r.organisateur_id === m.id)
          .reduce((total, r) => total + Object.entries(r.suivi ?? {})
            .filter(([id, x]) => id !== m.id && x.repondu_le && x.repondu_le > (d.reunionsVues?.[m.id] ?? '')).length, 0),
      };
    },
    // ---------- réunions (démonstration) : mêmes règles que dans la base, migration 0018 ----------
    async personnelPourReunion() {
      const d = lireDemo();
      exigerDirecteur(d);
      return d.membres.filter((x) => x.actif)
        .map((x) => ({ id: x.id, prenom: x.prenom, nom: x.nom, statut_personnel: x.statut_personnel ?? null, inscrit: Boolean(x.inscrit) }))
        .sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr'));
    },
    async creerReunion(r) {
      const d = lireDemo();
      const m = exigerDirecteur(d);
      if (new Date(r.debut) <= new Date()) throw new Error('La réunion doit être prévue dans le futur.');
      if (r.fin && new Date(r.fin) <= new Date(r.debut)) throw new Error('L’heure de fin doit être après l’heure de début.');
      if (!r.participants.length || !r.participants.every((id) => d.membres.some((x) => x.id === id && x.actif))) {
        throw new Error('Une personne choisie ne fait plus partie du personnel. Actualisez la liste.');
      }
      const id = aleatoire(20).toLowerCase();
      d.reunions = d.reunions ?? [];
      d.reunions.push({
        id, titre: r.titre, debut: r.debut, fin: r.fin, lieu: r.lieu, ordre_du_jour: r.ordre_du_jour,
        organisateur_id: m.id, participants: [...r.participants], suivi: {}, cree_le: new Date().toISOString(),
      });
      ecrireDemo(d);
      return id;
    },
    async mesReunions() {
      const d = lireDemo();
      const m = exiger(d);
      return (d.reunions ?? [])
        .filter((r) => r.organisateur_id === m.id || r.participants.includes(m.id))
        .sort((a, b) => a.debut.localeCompare(b.debut))
        .map((r) => {
          const mon = r.suivi?.[m.id] ?? {};
          return {
            id: r.id, titre: r.titre, debut: r.debut, fin: r.fin, lieu: r.lieu, ordre_du_jour: r.ordre_du_jour,
            organisateur: nomDe(d, r.organisateur_id), est_organisateur: r.organisateur_id === m.id,
            convoques: r.participants.map((id) => nomDe(d, id)).filter(Boolean),
            ma_reponse: mon.reponse ?? null, mon_motif: mon.motif ?? null, repondu_le: mon.repondu_le ?? null, lu_le: mon.lu_le ?? null,
            // Suivi réservé à l’organisateur : réponse et lecture de chaque personne convoquée.
            reponses: r.organisateur_id !== m.id ? null : r.participants.map((id) => {
              const x = r.suivi?.[id] ?? {};
              const p = d.membres.find((y) => y.id === id) ?? {};
              return {
                prenom: p.prenom ?? '', nom: p.nom ?? '', reponse: x.reponse ?? null, motif: x.motif ?? null,
                repondu_le: x.repondu_le ?? null, lu_le: x.lu_le ?? null,
              };
            }).sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr')),
          };
        });
    },
    async marquerReunionsLues() {
      const d = lireDemo();
      const m = exiger(d);
      const maintenant = new Date().toISOString();
      for (const r of d.reunions ?? []) {
        if (!r.participants.includes(m.id)) continue;
        r.suivi ??= {};
        r.suivi[m.id] ??= {};
        r.suivi[m.id].lu_le ??= maintenant;
      }
      d.reunionsVues = { ...(d.reunionsVues ?? {}), [m.id]: maintenant };
      ecrireDemo(d);
    },
    async repondreReunion(id, presence, motif) {
      const d = lireDemo();
      const m = exiger(d);
      const r = (d.reunions ?? []).find((x) => x.id === id);
      if (!r || !r.participants.includes(m.id)) throw new Error('Cette réunion ne vous est pas adressée.');
      if (new Date(r.debut) <= new Date()) throw new Error('La réunion a déjà commencé : la réponse ne peut plus être modifiée.');
      const saisie = Reunions.validerReponse({ presence, motif });
      r.suivi ??= {};
      const precedent = r.suivi[m.id] ?? {};
      r.suivi[m.id] = {
        ...precedent, reponse: saisie.presence, motif: saisie.motif,
        repondu_le: new Date().toISOString(), lu_le: precedent.lu_le ?? new Date().toISOString(),
      };
      ecrireDemo(d);
    },
    async supprimerReunion(id) {
      const d = lireDemo();
      const m = exigerDirecteur(d);
      const index = (d.reunions ?? []).findIndex((r) => r.id === id && r.organisateur_id === m.id);
      if (index < 0) throw new Error('Cette réunion n’existe plus, ou elle n’a pas été organisée par vous.');
      d.reunions.splice(index, 1);
      ecrireDemo(d);
    },
    // Marque l'écran comme vu maintenant ; renvoie la date de la visite précédente (null la première fois).
    async marquerVu(ecran) {
      const d = lireDemo();
      const m = exiger(d);
      if (!['reponses', 'questions'].includes(ecran)) throw new Error('Écran inconnu.');
      d.vues = d.vues ?? {};
      const vu = d.vues[m.id] ?? {};
      d.vues[m.id] = { ...vu, [ecran]: new Date().toISOString() };
      ecrireDemo(d);
      return vu[ecran] ?? null;
    },
    async envoyerDemande(demande, piece) {
      const d = lireDemo();
      const m = exiger(d);
      // La pièce est rangée avec la question, comme le reste de la démonstration.
      const pieceJointe = piece ? await enFichier(piece.fichier) : null;
      d.demandes.push({
        ...demande,
        id: aleatoire(20).toLowerCase(),
        membre_id: m.id,
        auteur: `${m.prenom} ${m.nom}`,
        piece_jointe: pieceJointe,
        piece_type: piece ? piece.type : null,
        traitee: false,
        repondue: false,
        cree_le: new Date().toISOString(),
      });
      try {
        ecrireDemo(d);
      } catch (e) {
        if (!piece) throw e;
        throw new Error('Démonstration : le navigateur ne peut pas garder ce fichier. Essayez une photo plus petite.');
      }
    },
    async changerTraitee(id, traitee) {
      const d = lireDemo();
      exigerDestinataire(d);
      const q = d.demandes.find((x) => x.id === id);
      if (!q) throw new Error('Demande introuvable.');
      q.traitee = traitee;
      ecrireDemo(d);
    },
    async supprimerDemande(id) {
      const d = lireDemo();
      const m = exiger(d);
      const q = d.demandes.find((x) => x.id === id);
      // Même règle que dans la base : l’auteur de la question, ou une personne désignée.
      if (q && q.membre_id !== m.id && !designe(d)) throw new Error('Seule l’auteur de la demande ou une personne désignée peut la supprimer.');
      d.demandes = d.demandes.filter((x) => x.id !== id);
      d.reponses = (d.reponses ?? []).filter((r) => r.demande_id !== id);
      ecrireDemo(d);
    },
    async congesMes() {
      const d = lireDemo();
      const m = exiger(d);
      return (d.conges ?? [])
        .filter((c) => c.membre_id === m.id)
        .sort((a, b) => b.cree_le.localeCompare(a.cree_le))
        .map((c) => ({ ...c, repondant: nomDe(d, c.decide_par) }));
    },
    async congesAValider() {
      const d = lireDemo();
      const m = exiger(d);
      if (!responsable(m)) return [];
      return (d.conges ?? [])
        .filter((c) => c.statut === 'en_attente' && c.membre_id !== m.id)
        .sort((a, b) => a.debut.localeCompare(b.debut) || a.cree_le.localeCompare(b.cree_le))
        .map((c) => {
          const demandeur = trouver(d, c.membre_id);
          return {
            id: c.id, nom: demandeur.nom, prenom: demandeur.prenom, statut_personnel: demandeur.statut_personnel,
            type: c.type, debut: c.debut, fin: c.fin, heure_debut: c.heure_debut, heure_fin: c.heure_fin,
            nombre: c.nombre, motif: c.motif, cree_le: c.cree_le,
          };
        });
    },
    async congesDemander(demande) {
      const d = lireDemo();
      const m = exiger(d);
      if (!Conges.TYPES_CONGE[demande.type]) throw new Error('Choisissez le type de congé.');
      const fin = demande.fin || demande.debut;
      const motif = String(demande.motif ?? '').trim();
      if ([...motif].length > 500) throw new Error('Le motif dépasse 500 caractères.');
      const bilan = Conges.bilanDemande({
        debut: demande.debut, fin, heureDebut: demande.heure_debut ?? '', heureFin: demande.heure_fin ?? '',
        aujourdhui: aujourdhuiCle(), ferme: fermeeDemo(d), chevauche: chevaucheDemo(d, m),
      });
      if (bilan.erreur) throw new Error(bilan.erreur);
      const conge = {
        id: aleatoire(20).toLowerCase(), membre_id: m.id, type: demande.type, debut: demande.debut, fin,
        heure_debut: demande.heure_debut || null, heure_fin: demande.heure_fin || null, nombre: bilan.nombre, motif,
        statut: 'en_attente', cree_le: new Date().toISOString(), decide_par: null, decide_le: null, reponse: '',
        vue_par_demandeur: false, alerte_demande_le: null, alerte_reponse_le: null,
      };
      d.conges = [...(d.conges ?? []), conge];
      ecrireDemo(d);
      const destinataires = d.membres.filter((x) => x.actif && responsable(x) && x.id !== m.id).length;
      return { id: conge.id, nombre: conge.nombre, destinataires };
    },
    async congesRepondre(id, decision, reponse) {
      const d = lireDemo();
      const m = exigerResponsable(d);
      if (!['accepte', 'refuse'].includes(decision)) throw new Error('Choisissez d’accepter ou de refuser.');
      const message = String(reponse ?? '').trim();
      if ([...message].length > 500) throw new Error('Le message dépasse 500 caractères.');
      const c = (d.conges ?? []).find((x) => x.id === id);
      if (!c) throw new Error('Cette demande n’existe plus.');
      if (c.statut === 'annule') throw new Error('Cette demande a été annulée par la personne qui l’a faite.');
      if (c.statut !== 'en_attente') throw new Error('Cette demande a déjà reçu une réponse.');
      if (c.membre_id === m.id) throw new Error('On ne répond pas à sa propre demande.');
      Object.assign(c, { statut: decision, decide_par: m.id, decide_le: new Date().toISOString(), reponse: message });
      ecrireDemo(d);
    },
    async congesAnnuler(id) {
      const d = lireDemo();
      const m = exiger(d);
      const c = (d.conges ?? []).find((x) => x.id === id && x.membre_id === m.id && x.statut === 'en_attente');
      if (!c) throw new Error('Cette demande ne peut plus être annulée.');
      c.statut = 'annule';
      ecrireDemo(d);
    },
    async congesSupprimer(id) {
      const d = lireDemo();
      const m = exiger(d);
      const c = (d.conges ?? []).find((x) => x.id === id && x.membre_id === m.id && x.statut === 'annule');
      if (!c) throw new Error('Seules les demandes annulées peuvent être supprimées.');
      d.conges = d.conges.filter((x) => x !== c);
      ecrireDemo(d);
    },
    async congesSupprimerAnnulations() {
      const d = lireDemo();
      const m = exiger(d);
      d.conges = (d.conges ?? []).filter((x) => !(x.membre_id === m.id && x.statut === 'annule'));
      ecrireDemo(d);
    },
    async congesMarquerVus() {
      const d = lireDemo();
      const m = exiger(d);
      let nombre = 0;
      (d.conges ?? []).forEach((c) => {
        if (c.membre_id === m.id && ['accepte', 'refuse'].includes(c.statut) && !c.vue_par_demandeur) {
          c.vue_par_demandeur = true;
          nombre += 1;
        }
      });
      ecrireDemo(d);
      return nombre;
    },
    async periodesFermees() {
      const d = lireDemo();
      const m = exiger(d);
      const aujourdhui = aujourdhuiCle();
      return (d.periodes ?? [])
        .filter((p) => !p.rouverte_le && p.fin >= aujourdhui)
        .sort((a, b) => a.debut.localeCompare(b.debut))
        .map((p) => ({
          id: p.id, debut: p.debut, fin: p.fin, motif: responsable(m) || p.prevenir ? p.motif : null,
          prevenir: p.prevenir, cree_le: p.cree_le, prevenu_le: p.alerte_le ?? null,
        }));
    },
    async fermerPeriode({ debut, fin, motif, prevenir }) {
      const d = lireDemo();
      const m = exigerResponsable(d);
      const libelle = String(motif ?? '').trim();
      if (!debut || !fin || fin < debut) throw new Error('La date de fin doit être le jour du début ou après.');
      if (fin < aujourdhuiCle()) throw new Error('Cette période est déjà passée.');
      if ([...libelle].length > 300) throw new Error('Le motif dépasse 300 caractères.');
      const periode = {
        id: aleatoire(20).toLowerCase(), debut, fin, motif: libelle, prevenir: prevenir === true, cree_par: m.id,
        cree_le: new Date().toISOString(), alerte_le: null, rouverte_le: null,
      };
      d.periodes = [...(d.periodes ?? []), periode];
      ecrireDemo(d);
      return periode.id;
    },
    async rouvrirPeriode(id) {
      const d = lireDemo();
      exigerResponsable(d);
      const periode = (d.periodes ?? []).find((p) => p.id === id && !p.rouverte_le);
      if (!periode) throw new Error('Cette période n’est plus fermée.');
      periode.rouverte_le = new Date().toISOString();
      ecrireDemo(d);
    },
    // Alertes : rien n’est envoyé en démonstration.
    async abonner() {},
    async desabonner() {},
    async alerter() {
      return { envoyees: 0 };
    },
    async changerDestinataire(id, actif) {
      const d = lireDemo();
      exigerAdmin(d);
      const m = trouver(d, id);
      if (!m) throw new Error('Personne introuvable.');
      if (actif && !m.inscrit) throw new Error('Cette personne doit d’abord créer son compte.');
      d.destinataires = d.destinataires.filter((x) => x !== id);
      if (actif) d.destinataires.push(id);
      ecrireDemo(d);
    },
  };
}

// ---------- source 2 : Supabase (réel) ----------
function apiSupabase(sb) {
  const courriel = (nom, prenom) => `${identifiantDe(nom, prenom)}@${CONFIG.domaineEmail}`;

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

  // Message lisible renvoyé par une fonction serveur (ou message de secours).
  const messageErreur = async (error) => {
    let message = error.message;
    try { message = (await error.context.json()).erreur || message; } catch (_) { /* réponse non JSON */ }
    return message;
  };

  // Dépose la pièce dans le dossier de la personne connectée : la base vérifie que le dossier porte son identifiant.
  const deposerPiece = async (piece) => {
    const m = await moi();
    const extension = piece.type === 'application/pdf' ? 'pdf' : 'jpg';
    const chemin = `${m.id}/${aleatoire(20).toLowerCase()}.${extension}`;
    const { error } = await sb.storage.from('pieces-jointes').upload(chemin, piece.fichier, { contentType: piece.type });
    if (error) throw new Error('La pièce jointe n’a pas pu être envoyée. Réessayez, avec une photo plus petite ou un PDF plus léger.');
    return chemin;
  };

  const fonction = async (action, corps = {}) => {
    const { data, error } = await sb.functions.invoke('admin-membres', { body: { action, ...corps } });
    if (error) throw new Error(await messageErreur(error));
    return data;
  };

  // Lien signé d'une photo ou d'une pièce, valable une heure. Le même fichier garde son lien pendant 50 minutes : quand la liste
  // se redessine, le navigateur reprend l'image déjà reçue au lieu de la télécharger à nouveau. Un échec passager de la signature
  // est réessayé une fois ; s'il dure, on garde le dernier lien connu. Sans lien connu, la fiche reste avec sa photo à demander
  // (reessayerPhotos la redemande à des délais croissants).
  const liensSignes = new Map();
  const signer = async (bucket, chemin) => {
    const { data, error } = await sb.storage.from(bucket).createSignedUrl(chemin, 3600);
    return error ? '' : data.signedUrl;
  };
  const lienSigne = async (bucket, chemin, frais = false) => {
    if (!chemin) return '';
    const cle = `${bucket}/${chemin}`;
    const connu = liensSignes.get(cle);
    if (!frais && connu && connu.jusqua > Date.now()) return connu.url;
    let url = await signer(bucket, chemin);
    if (!url) {
      await new Promise((attendre) => setTimeout(attendre, 1000));
      url = await signer(bucket, chemin);
    }
    if (url) {
      liensSignes.set(cle, { url, jusqua: Date.now() + 50 * 60 * 1000 });
      return url;
    }
    return connu?.url ?? '';
  };

  // Désignation : la base répond elle-même (fonction est_destinataire).
  const estDesigne = async () => {
    const { data, error } = await sb.rpc('est_destinataire');
    if (error) throw error;
    return data === true;
  };
  // Une question avec sa réponse embarquée ; la base ne renvoie la réponse qu'à son auteur et à la personne qui a répondu.
  // Une question n'a qu'une réponse, et la base peut la renvoyer en objet plutôt qu'en liste : on accepte les deux formes.
  const COLONNES_DEMANDE = '*, reponses_demandes(repondant, texte, cree_le)';
  const normaliser = ({ reponses_demandes: reponses, ...demande }) => ({
    ...demande,
    reponse: (Array.isArray(reponses) ? reponses[0] : reponses) ?? null,
  });

  return {
    mode: 'supabase',

    async session() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      try { return await moi(); } catch (_) { return null; }
    },
    async connexion(nom, prenom, code) {
      await sb.auth.signOut({ scope: 'local' }); // efface une session gardée avant : le choix de la case s'applique
      const { error } = await sb.auth.signInWithPassword({ email: courriel(nom, prenom), password: nettoyer(code) });
      if (error) throw new Error(ECHEC_CONNEXION);
      return moi();
    },
    async inscrire(nom, prenom, code, statut) {
      const { error } = await sb.functions.invoke('inscrire', { body: { nom, prenom, code, statut } });
      if (error) throw new Error(await messageErreur(error));
      // Le compte existe : on ouvre la session tout de suite, sur ce téléphone.
      const { error: erreurConnexion } = await sb.auth.signInWithPassword({ email: courriel(nom, prenom), password: code });
      if (erreurConnexion) throw new Error('Votre compte est créé. Connectez-vous avec votre nom, votre prénom et votre code personnel.');
      return moi();
    },
    async deconnexion() { await sb.auth.signOut(); },

    async lister(table) {
      const { data, error } = await sb.from(table).select('*').order('cree_le', { ascending: false });
      if (error) throw error;
      return data;
    },
    async enregistrer(table, objet) {
      const { id, ...champs } = objet;
      // Une nouvelle ligne reçoit son identifiant ici : l’appli peut ainsi la signaler ensuite (alerte sur le téléphone).
      const idLigne = id ?? crypto.randomUUID();
      const { error } = id
        ? await sb.from(table).update({ ...champs, modifie_le: new Date().toISOString() }).eq('id', id)
        : await sb.from(table).insert({ id: idLigne, ...champs });
      if (error) throw error;
      return idLigne;
    },
    async supprimer(table, id) {
      const { error } = await sb.from(table).delete().eq('id', id);
      if (error) throw error;
    },
    async media(fichier, dossier, photo = false) {
      // Une photo garde un nom aléatoire. Un autre fichier garde son nom (sans accent ni espace), dans son propre dossier.
      const annee = new Date().getFullYear();
      const jeton = aleatoire(20).toLowerCase();
      const chemin = photo ? `${dossier}/${annee}/${jeton}.jpg` : `${dossier}/${annee}/${jeton}/${nomSur(fichier.name)}`;
      // Hors photo et PDF, le type est générique : le navigateur télécharge le fichier au lieu de l'afficher dans la page.
      const pdf = fichier.type === 'application/pdf' || /\.pdf$/i.test(fichier.name);
      const type = photo ? 'image/jpeg' : pdf ? 'application/pdf' : 'application/octet-stream';
      const { error } = await sb.storage.from('medias').upload(chemin, fichier, { contentType: type });
      if (error) throw error;
      return chemin;
    },
    async urlMedia(chemin, frais = false) {
      return lienSigne('medias', chemin, frais);
    },
    async urlPiece(chemin, frais = false) {
      return lienSigne('pieces-jointes', chemin, frais);
    },

    async membres() {
      const [{ data, error }, { data: designes, error: erreurDesignes }] = await Promise.all([
        sb.from('membres').select('*').order('nom').order('prenom'),
        sb.from('destinataires_demandes').select('membre_id'),
      ]);
      if (error) throw error;
      if (erreurDesignes) throw erreurDesignes;
      const ids = new Set(designes.map((x) => x.membre_id));
      return data.map((m) => ({ ...m, inscrit: m.user_id !== null, destinataire: ids.has(m.id) }));
    },
    estDestinataire: () => estDesigne(),
    // Questions reçues : seulement pour une personne désignée, sans les siennes.
    async recues() {
      if (!(await estDesigne())) return [];
      const m = await moi();
      const { data, error } = await sb.from('demandes').select(COLONNES_DEMANDE)
        .neq('membre_id', m.id).order('cree_le', { ascending: false });
      if (error) throw error;
      return data.map(normaliser);
    },
    // Questions envoyées par la personne connectée, avec sa réponse quand elle existe.
    async mesDemandes() {
      const m = await moi();
      const { data, error } = await sb.from('demandes').select(COLONNES_DEMANDE)
        .eq('membre_id', m.id).order('cree_le', { ascending: false });
      if (error) throw error;
      return data.map(normaliser);
    },
    // La fonction de la base refuse seule ce qui n'est pas permis (personne non désignée, auto-réponse, deuxième réponse, texte vide ou trop long).
    async repondre(id, texte) {
      const { error } = await sb.rpc('repondre_demande', { p_demande: id, p_texte: texte });
      if (error) throw error;
    },
    // Avis : calculés par la base, qui ne renvoie que des nombres.
    async avis() {
      const { data, error } = await sb.rpc('avis_questions');
      if (error) throw error;
      const ligne = data?.[0] ?? {};
      // Sans la migration 0010, les congés ne comptent pas dans les avis : les autres avis restent affichés.
      const { data: donneesConges, error: erreurConges } = await sb.rpc('avis_conges');
      const congesLigne = erreurConges ? {} : (donneesConges?.[0] ?? {});
      // Sans la migration 0018, l'onglet Réunions reste caché : le reste de l'appli fonctionne.
      const { data: donneesReunions, error: erreurReunions } = await sb.rpc('avis_reunions');
      const reunionsLigne = erreurReunions ? {} : (donneesReunions?.[0] ?? {});
      return {
        designee: ligne.designee === true,
        reponsesNouvelles: ligne.reponses_nouvelles ?? 0,
        questionsNouvelles: ligne.questions_nouvelles ?? 0,
        questionsNonTraitees: ligne.questions_non_traitees ?? 0,
        responsableConges: congesLigne.responsable === true,
        congesAValider: congesLigne.a_valider ?? 0,
        congesReponses: congesLigne.reponses_nouvelles ?? 0,
        reunionsDirecteur: reunionsLigne.directeur === true,
        reunionsAVenir: reunionsLigne.a_venir ?? 0,
        reunionsNonLues: reunionsLigne.non_lues ?? 0,
        // Réponses reçues par l’organisateur depuis sa dernière ouverture de l’onglet (migration 0019).
        reunionsReponsesNouvelles: reunionsLigne.reponses_nouvelles ?? 0,
      };
    },
    // ---------- réunions : la base contrôle les droits et les règles (migration 0018) ----------
    async personnelPourReunion() {
      const { data, error } = await sb.rpc('personnel_pour_reunion');
      if (error) throw new Error(error.message); // message de la base, en français, sans code technique
      return data ?? [];
    },
    async creerReunion(r) {
      const { data, error } = await sb.rpc('creer_reunion', {
        p_titre: r.titre, p_debut: r.debut, p_fin: r.fin, p_lieu: r.lieu, p_ordre_du_jour: r.ordre_du_jour, p_participants: r.participants,
      });
      if (error) throw new Error(error.message);
      return data; // identifiant de la réunion, pour l’alerte
    },
    async mesReunions() {
      const { data, error } = await sb.rpc('mes_reunions');
      if (error) throw new Error(error.message);
      return data ?? [];
    },
    async supprimerReunion(id) {
      const { error } = await sb.rpc('supprimer_reunion', { p_reunion: id });
      if (error) throw new Error(error.message);
    },
    async marquerReunionsLues() {
      const { error } = await sb.rpc('marquer_reunions_lues');
      if (error) throw new Error(error.message);
    },
    async repondreReunion(id, presence, motif) {
      const { error } = await sb.rpc('repondre_reunion', { p_reunion: id, p_presence: presence, p_motif: motif });
      if (error) throw new Error(error.message);
    },
    // Marque l'écran comme vu maintenant ; renvoie la date de la visite précédente (null la première fois).
    async marquerVu(ecran) {
      const { data, error } = await sb.rpc('marquer_vu', { p_ecran: ecran });
      if (error) throw error;
      return data ?? null;
    },
    async envoyerDemande(demande, piece) {
      const chemin = piece ? await deposerPiece(piece) : null;
      // La base donne l’identifiant et le rend à l’envoi : l’appli s’en sert pour signaler la question (alerte sur le téléphone).
      const { data, error } = await sb.from('demandes')
        .insert({ ...demande, ...(chemin ? { piece_jointe: chemin, piece_type: piece.type } : {}) })
        .select('id')
        .single();
      if (error) {
        // La question n'est pas enregistrée : la pièce déposée est retirée.
        if (chemin) await sb.storage.from('pieces-jointes').remove([chemin]);
        console.error(error);
        throw new Error('Votre demande n’a pas pu être envoyée. Réessayez dans un instant.');
      }
      return data.id;
    },
    async changerTraitee(id, traitee) {
      const { error } = await sb.from('demandes').update({ traitee }).eq('id', id);
      if (error) throw error;
    },
    async supprimerDemande(id) {
      // La pièce part avant la question : la personne désignée peut encore la lire pour la retirer.
      const { data, error: erreurLecture } = await sb.from('demandes').select('piece_jointe').eq('id', id).maybeSingle();
      if (erreurLecture) throw erreurLecture;
      if (!data) return; // déjà supprimée
      if (data.piece_jointe) {
        const { error: erreurPiece } = await sb.storage.from('pieces-jointes').remove([data.piece_jointe]);
        if (erreurPiece) throw erreurPiece;
      }
      // Sans la règle de suppression de l’auteur (migration 0007), la base n’efface rien et ne le dit pas : on vérifie la ligne effacée.
      const { data: effacees, error } = await sb.from('demandes').delete().eq('id', id).select('id');
      if (error) throw error;
      if (!effacees?.length) throw new Error('La demande n’a pas pu être supprimée. Réessayez, ou prévenez un administrateur.');
    },
    async changerDestinataire(id, actif) {
      const { error } = actif
        ? await sb.from('destinataires_demandes').insert({ membre_id: id })
        : await sb.from('destinataires_demandes').delete().eq('membre_id', id);
      if (error) throw error;
    },
    // ---------- congés (migration 0010) ----------
    congesMes: async () => {
      const { data, error } = await sb.rpc('mes_conges');
      if (error) throw error;
      return data ?? [];
    },
    congesAValider: async () => {
      const { data, error } = await sb.rpc('conges_a_valider');
      if (error) throw error;
      return data ?? [];
    },
    congesDemander: async (demande) => {
      const { data, error } = await sb.rpc('demander_conge', {
        p_type: demande.type, p_debut: demande.debut, p_fin: demande.fin,
        p_heure_debut: demande.heure_debut || null, p_heure_fin: demande.heure_fin || null, p_motif: demande.motif ?? '',
      });
      if (error) throw error;
      return data;
    },
    congesRepondre: async (id, decision, reponse) => {
      const { error } = await sb.rpc('repondre_conge', { p_conge: id, p_decision: decision, p_reponse: reponse ?? '' });
      if (error) throw error;
    },
    congesAnnuler: async (id) => {
      const { error } = await sb.rpc('annuler_conge', { p_conge: id });
      if (error) throw error;
    },
    congesSupprimer: async (id) => {
      const { error } = await sb.rpc('supprimer_conge', { p_conge: id });
      if (error) throw error;
    },
    congesSupprimerAnnulations: async () => {
      const { error } = await sb.rpc('supprimer_annulations');
      if (error) throw error;
    },
    congesMarquerVus: async () => {
      const { data, error } = await sb.rpc('marquer_reponses_vues');
      if (error) throw error;
      return data ?? 0;
    },
    periodesFermees: async () => {
      const { data, error } = await sb.rpc('periodes_fermees_actives');
      if (error) throw error;
      return data ?? [];
    },
    fermerPeriode: async ({ debut, fin, motif, prevenir }) => {
      const { data, error } = await sb.rpc('fermer_periode', { p_debut: debut, p_fin: fin, p_motif: motif, p_prevenir: prevenir === true });
      if (error) throw error;
      return data;
    },
    rouvrirPeriode: async (id) => {
      const { error } = await sb.rpc('rouvrir_periode', { p_periode: id });
      if (error) throw error;
    },
    abonner: async ({ endpoint, cle_p256dh, secret_auth }) => {
      const { error } = await sb.rpc('enregistrer_abonnement', { p_endpoint: endpoint, p_cle_p256dh: cle_p256dh, p_secret_auth: secret_auth });
      if (error) throw error;
    },
    desabonner: async (endpoint) => {
      const { error } = await sb.rpc('supprimer_abonnement', { p_endpoint: endpoint });
      if (error) throw error;
    },
    // Alerte sur le téléphone, envoyée par la fonction « alertes » : elle vérifie qui demande et renvoie le nombre d’appareils prévenus.
    alerter: async (evenement, id) => {
      const { data, error } = await sb.functions.invoke('alertes', { body: { evenement, id } });
      if (error) throw new Error(await messageErreur(error));
      return data;
    },
    ajouter: (personnes, role) => fonction('ajouter', { personnes, role }),
    reinitialiser: (id) => fonction('reinitialiser', { membre_id: id }),
    changerRole: (id, role) => fonction('role', { membre_id: id, role }),
    changerStatut: (id, actif) => fonction('statut', { membre_id: id, actif }),
    changerStatutPersonnel: (id, statut) => fonction('statut_personnel', { membre_id: id, statut }),
    supprimerMembre: (id) => fonction('supprimer', { membre_id: id }),
  };
}

async function creerApi() {
  if (CONFIG.supabaseUrl && CONFIG.supabaseAnonKey) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    return apiSupabase(createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, { auth: { storage: stockageSession } }));
  }
  return apiDemo();
}

// ---------- écrans ----------
const VUES = {
  actus: () => vueActus(),
  info: () => vueInfo(),
  offres: () => vueOffres(),
  conges: () => vueConges(),
  reunions: () => vueReunions(),
  publier: () => vuePublier(),
  membres: () => vueMembres(),
  questions: () => vueQuestions(),
  reception: () => vueReception(),
  messages: () => vueMessages(),
};

async function rendre() {
  if (!etat.membre) {
    reinitialiserVolet();
    majFeuilleAvantage();
    app.innerHTML = etat.ecran === 'inscription' ? vueInscription() : vueConnexion();
    return;
  }
  if (etat.affiche && !estAdmin()) etat.affiche = false;
  if (etat.affiche) { fermerVolet(); majFeuilleAvantage(); app.innerHTML = vueAffiche(); return; }
  if ((etat.onglet === 'publier' && !estEditeur()) || (etat.onglet === 'membres' && !estAdmin())) {
    etat.onglet = 'actus';
  }
  const avis = await etat.api.avis().catch(() => null);
  dernierAvis = JSON.stringify(avis);
  avisCourant = avis;
  if (etat.onglet === 'reunions' && !peutVoirReunions(avis) && !(avis?.reunionsReponsesNouvelles ?? 0)) etat.onglet = 'actus'; // plus de réunion à venir pour cette personne
  app.innerHTML = `
    ${etat.api.mode === 'demo' ? '<div class="bandeau-demo no-print">Mode démonstration : données fictives</div>' : ''}
    <header class="entete no-print">
      <div class="entete-actions">
        <div class="entete-gauche"><div id="zone-enveloppes">${enveloppes(avis)}</div></div>
        <div class="entete-droite"><button class="btn petit secondaire" data-action="deconnexion">Quitter</button>${outilDroite()}</div>
      </div>
      <img class="entete-logo" src="${esc(CONFIG.logo)}" alt="Logo de l’entreprise" width="576" height="288">
      <h1 class="sr-only">${esc(CONFIG.nomAppli)}</h1>
      <small>${esc(etat.membre.prenom)} ${esc(etat.membre.nom)} · ${esc(ROLES[etat.membre.role] ?? '')}</small>
    </header>
    <main class="contenu" id="contenu"></main>
    <nav class="onglets no-print"><div id="zone-onglets">${navigation(avis)}</div></nav>`;
  majVolet(avis);
  majFeuilleAvantage();
  await afficherOnglet();
  rafraichirActus(); // la pastille d'Actualités, aussi quand l'écran montre un autre onglet
}

// ---------- avis dans l'application ----------
// Enveloppes du haut et volet : une réponse reçue (auteur), des questions nouvelles ou non traitées (personne désignée).
// Ils sont relevés toutes les 60 secondes et au retour sur l'application. Seule leur zone est redessinée, pour ne pas
// effacer une réponse en cours de rédaction.
// Une seule enveloppe, en haut à gauche, pour tous les messages. Elle ouvre la liste des messages (vueMessages) ; son chiffre compte
// ce qui est nouveau ou à traiter. Seule cette zone est redessinée.
function enveloppes(avis) {
  const boutons = [];
  if (avis) {
    const lignes = lignesMessages(avis);
    if (lignes.length) {
      const total = lignes.reduce((somme, ligne) => somme + ligne.nombre, 0);
      boutons.push(boutonEnveloppe('messages', `Messages : ${lignes.map((ligne) => ligne.libelle).join(', ')}`, total, etat.onglet === 'messages'));
    }
  }
  return boutons.join('');
}

// Les messages, une ligne par sorte. La boîte des demandes reçues reste là pour une personne désignée ; la ligne des réponses
// n’apparaît que si une réponse est arrivée ; la ligne des réunions tant qu’une réunion est à venir. Le chiffre compte le nouveau.
function lignesMessages(avis) {
  const lignes = [];
  if (avis.designee) {
    const n = avis.questionsNonTraitees ?? 0;
    lignes.push({
      onglet: 'reception',
      titre: 'Demandes reçues',
      nombre: n,
      libelle: n ? `Demandes reçues : ${n} non traitée${n > 1 ? 's' : ''}` : 'Demandes reçues',
      detail: n ? `${n} non traitée${n > 1 ? 's' : ''}` : 'aucune à traiter',
    });
  }
  if (avis.reponsesNouvelles) {
    const n = avis.reponsesNouvelles;
    lignes.push({
      onglet: 'questions',
      titre: 'Réponses à vos demandes',
      nombre: n,
      libelle: `Réponses à vos demandes : ${n} nouvelle${n > 1 ? 's' : ''}`,
      detail: `${n} nouvelle${n > 1 ? 's' : ''}`,
    });
  }
  const reunions = (avis.reunionsNonLues ?? 0) + (avis.reunionsReponsesNouvelles ?? 0);
  if (reunions || avis.reunionsAVenir) {
    const libelle = libelleEnveloppeReunions(avis);
    lignes.push({
      onglet: 'reunions',
      titre: 'Réunions',
      nombre: reunions,
      libelle,
      detail: reunions ? libelle.replace('Réunions : ', '') : 'à venir',
    });
  }
  return lignes;
}

// L’écran des messages, ouvert par l’enveloppe : une ligne par sorte de message, qui mène à l’écran concerné.
function vueMessages() {
  const lignes = avisCourant ? lignesMessages(avisCourant) : [];
  if (!lignes.length) return '<section class="bloc"><h2>Messages</h2><p class="muet">Aucun message pour le moment.</p></section>';
  return `
    <section class="bloc">
      <h2>Messages</h2>
      <ul class="liste-messages">
        ${lignes.map((l) => `
        <li>
          <button type="button" class="message-ligne" data-action="onglet" data-val="${l.onglet}">
            <span class="message-texte"><strong>${esc(l.titre)}</strong><small>${esc(l.detail)}</small></span>
            ${l.nombre ? `<span class="compteur-message" aria-hidden="true">${l.nombre}</span>` : ''}
          </button>
        </li>`).join('')}
      </ul>
    </section>`;
}

// Ce que dit l'enveloppe Réunions : ce qui est nouveau, ou seulement l'accès à la liste.
function libelleEnveloppeReunions(avis) {
  const convocations = avis.reunionsNonLues ?? 0;
  const reponses = avis.reunionsReponsesNouvelles ?? 0;
  const morceaux = [];
  if (convocations) morceaux.push(`${convocations} convocation${convocations > 1 ? 's' : ''} non lue${convocations > 1 ? 's' : ''}`);
  if (reponses) morceaux.push(`${reponses} réponse${reponses > 1 ? 's' : ''} reçue${reponses > 1 ? 's' : ''}`);
  return morceaux.length ? `Réunions : ${morceaux.join(', ')}` : 'Réunions à venir';
}

function boutonEnveloppe(onglet, libelle, nombre, active) {
  return `
    <button class="enveloppe" data-action="onglet" data-val="${onglet}" aria-label="${esc(libelle)}" title="${esc(libelle)}"${active === undefined ? '' : ` aria-pressed="${active}"`}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
        <rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>
        <path d="M3.5 6.5 12 13l8.5-6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
      </svg>
      ${nombre ? `<span class="compteur">${nombre}</span>` : ''}
    </button>`;
}

// Ce qui attend d'être lu : une réponse reçue (auteur), des questions nouvelles (personne désignée).
function infosNonLues(avis) {
  const infos = [];
  if (avis.reponsesNouvelles) {
    const n = avis.reponsesNouvelles;
    infos.push({
      cle: 'reponses',
      nombre: n,
      onglet: 'questions',
      message: n > 1 ? `${n} réponses sont arrivées à vos demandes.` : 'Une réponse est arrivée à votre demande.',
      action: 'Lire la réponse',
    });
  }
  if (avis.designee && avis.questionsNouvelles) {
    const n = avis.questionsNouvelles;
    infos.push({
      cle: 'questions',
      nombre: n,
      onglet: 'reception',
      message: n > 1 ? `${n} nouvelles demandes sont arrivées.` : 'Une nouvelle demande est arrivée.',
      action: 'Voir les demandes',
    });
  }
  if (avis.congesReponses && !estResponsable()) {
    const n = avis.congesReponses;
    infos.push({
      cle: 'conges-reponses',
      nombre: n,
      onglet: 'conges',
      message: n > 1 ? `${n} réponses sont arrivées à vos demandes de congé.` : 'Une réponse est arrivée à votre demande de congé.',
      action: 'Voir mes congés',
    });
  }
  if (avis.congesAValider) {
    const n = avis.congesAValider;
    infos.push({
      cle: 'conges-valider',
      nombre: n,
      onglet: 'conges',
      message: n > 1 ? `${n} demandes de congé sont à valider.` : 'Une demande de congé est à valider.',
      action: 'Voir les demandes',
    });
  }
  return infos;
}

// Volet d'information : il apparaît quand une information arrive (ou à l'ouverture de l'application, si elle n'a pas
// été lue), puis se referme seul au bout de quelques secondes, ou à la demande. Il ne bloque pas l'écran. Il ne revient
// pas sans une nouvelle arrivée ; l'enveloppe et la pastille, elles, restent jusqu'à la lecture.
const DUREE_VOLET = 12000;
const volet = { ouvert: false, infos: [], vus: {}, dessin: '', minuterie: null };

function majVolet(avis) {
  if (!etat.membre || etat.affiche) { fermerVolet(); return; }
  if (!avis) return; // hors connexion : on ne change rien
  const infos = infosNonLues(avis);
  // Une information est nouvelle quand son nombre a augmenté depuis le relevé précédent.
  const nouvelles = infos.filter((info) => info.nombre > (volet.vus[info.cle] ?? 0));
  volet.vus = Object.fromEntries(infos.map((info) => [info.cle, info.nombre]));
  // Sur l'écran « Demandes reçues », la liste se met à jour toute seule : le volet n'y annonce rien, et il ne doit pas
  // recouvrir le haut de la liste, où se trouve le nom du demandeur.
  const montrees = infos.filter((info) => !(info.onglet === 'reception' && etat.onglet === 'reception'));
  if (!montrees.length) { fermerVolet(); return; }
  volet.infos = montrees;
  if (nouvelles.some((info) => montrees.includes(info))) {
    volet.ouvert = true;
    clearTimeout(volet.minuterie);
    volet.minuterie = setTimeout(fermerVolet, DUREE_VOLET);
  }
  dessinerVolet();
}

function dessinerVolet() {
  const zone = document.getElementById('zone-volet');
  if (!zone) return;
  const html = volet.ouvert ? leVolet(volet.infos) : '';
  if (html === volet.dessin) return; // déjà affiché tel quel : pas de nouvelle animation
  volet.dessin = html;
  const ancien = zone.querySelector('.volet');
  if (ancien && !html) { retirerFeuille(ancien); return; } // il remonte, comme une page
  if (ancien) ancien.remove();
  if (html) zone.insertAdjacentHTML('afterbegin', html); // les nouveautés restent au-dessus des messages
}

function fermerVolet() {
  clearTimeout(volet.minuterie);
  volet.ouvert = false;
  dessinerVolet();
}

// Déconnexion : le volet oublie ce qui a déjà été signalé.
function reinitialiserVolet() {
  fermerVolet();
  volet.vus = {};
  volet.infos = [];
}

const leVolet = (infos) => `
  <section class="feuille volet no-print" role="status">
    <div class="volet-lignes">
      ${infos.map((info) => `
      <div class="volet-ligne">
        <p>${esc(info.message)}</p>
        <button class="btn petit secondaire" data-action="onglet" data-val="${info.onglet}">${esc(info.action)}</button>
      </div>`).join('')}
    </div>
    <button class="volet-fermer" type="button" data-action="fermer-volet" aria-label="Fermer l’information">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
    </button>
  </section>`;

// Relève les avis, et ne redessine les enveloppes et la pastille que si quelque chose a changé. Le volet ne s'ouvre
// que lorsqu'une information arrive.
async function rafraichirAvis() {
  if (!etat.membre || !etat.api || etat.affiche) return;
  let avis;
  try {
    avis = await etat.api.avis();
  } catch (_) {
    return; // hors connexion : on réessaie au prochain relevé
  }
  const signature = JSON.stringify(avis);
  if (signature === dernierAvis) return;
  dernierAvis = signature;
  const zoneEnveloppes = document.getElementById('zone-enveloppes');
  if (zoneEnveloppes) zoneEnveloppes.innerHTML = enveloppes(avis);
  majVolet(avis);
  avisCourant = avis;
  majBarre();
  return true; // quelque chose a changé
}

// Redessine la liste ouverte (demandes reçues, mes demandes) quand un avis change, sans effacer une saisie en cours.
async function redessinerOuvert() {
  const zone = document.getElementById('contenu');
  if (!zone || formulaireEnCours()) return;
  try {
    const html = await VUES[etat.onglet]();
    if (formulaireEnCours()) return; // la personne a commencé à écrire pendant le relevé
    zone.innerHTML = html;
    reessayerPhotos(zone);
  } catch (_) {
    // hors connexion ou erreur passagère : le prochain relevé réessaiera
  }
}

// Vrai si une zone de saisie du contenu contient du texte ou a le focus : la liste ne se redessine pas à ce moment-là.
function formulaireEnCours() {
  const zone = document.getElementById('contenu');
  if (!zone) return false;
  const champs = zone.querySelectorAll('textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])');
  return [...champs].some((c) => c === document.activeElement || c.value.trim() !== '');
}

// Relevé toutes les 60 secondes, et à chaque retour sur l'application (écran rallumé, onglet réaffiché).
// Si un avis a changé pendant que la boîte ou « Mes demandes » est ouverte, la liste se met à jour aussi.
function demarrerAvis() {
  // Si une saisie est en cours au moment du changement, la liste attend qu'elle soit terminée pour se mettre à jour.
  let listeEnAttente = false;
  const relever = async () => {
    if (await rafraichirAvis()) listeEnAttente = true;
    if (listeEnAttente && ['reception', 'questions'].includes(etat.onglet) && !formulaireEnCours()) {
      listeEnAttente = false;
      void redessinerOuvert();
    }
    rafraichirActus();
  };
  setInterval(relever, 60000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) relever();
  });
}

// ---------- actualités nouvelles : pastille de l'onglet Actualités ----------
// Le repère est l'horodatage de la plus récente actualité publiée, au moment où l'onglet a été montré. Il reste sur
// cet appareil, pour chaque personne : rien n'est envoyé au serveur. Une actualité modifiée après le repère, une
// correction par exemple, compte aussi comme nouvelle. Les brouillons ne comptent pas.
const cleVuActus = () => `espace-cse-vu-actus-${etat.membre?.identifiant ?? etat.membre?.id ?? ''}`;
const horodatageActu = (a) => Date.parse(String(a.modifie_le ?? a.cree_le ?? '').replace(/(\.\d{3})\d+/, '$1')) || 0;
const plusRecenteActu = (items) => Math.max(0, ...items.filter((a) => a.publie).map(horodatageActu));

function lireVuActus() {
  try {
    const valeur = localStorage.getItem(cleVuActus());
    return valeur === null ? null : Number(valeur);
  } catch (_) {
    return null; // stockage indisponible : pas de pastille
  }
}

function ecrireVuActus(repere) {
  try {
    localStorage.setItem(cleVuActus(), String(repere));
  } catch (_) {
    // stockage indisponible : la pastille ne s'affichera pas
  }
}

// Nombre d'actualités publiées depuis le repère. La première fois sur cet appareil, le repère est posé sur ce qui
// existe déjà : rien n'est nouveau.
function nouvellesActus(items) {
  const vu = lireVuActus();
  if (vu === null) {
    ecrireVuActus(plusRecenteActu(items));
    return 0;
  }
  return items.filter((a) => a.publie && horodatageActu(a) > vu).length;
}

// Relève les actualités avec les avis. Si l'onglet Actualités est ouvert, sa liste se redessine pour montrer les
// nouvelles, qui sont alors vues ; sinon la pastille de l'onglet suit le nombre.
async function rafraichirActus() {
  if (!etat.membre || !etat.api || etat.affiche) return;
  let items;
  try {
    items = await etat.api.lister('actualites');
  } catch (_) {
    return; // hors connexion : on réessaie au prochain relevé
  }
  const nombre = nouvellesActus(items);
  if (etat.onglet === 'actus') {
    if (nombre > 0) await afficherOnglet();
    return;
  }
  if (nombre !== (etat.actusNouvelles ?? 0)) {
    etat.actusNouvelles = nombre;
    majBarre();
  }
}

// Ouvrir « Mes demandes » ou la boîte marque ce qui s'y trouve comme vu. La visite précédente reste le repère
// des mentions « Nouvelle » pendant cette visite. Si la mise à jour échoue, le repère précédent est gardé.
async function ouvrirOnglet(onglet) {
  etat.onglet = onglet;
  if (onglet === 'conges') etat.congesOnglet = null; // la rubrique se choisit à l’ouverture (voir vueConges)
  if (onglet === 'reunions') etat.reunion = null; // l’écran s’ouvre sur le mois en cours, formulaire fermé
  if (onglet === 'actus') etat.actusNouvelles = 0; // l'écran des actualités montre ce qui est nouveau
  // Ouvrir l'écran d'une information, c'est la lire : le volet qui la signalait se referme.
  if (volet.infos.some((info) => info.onglet === onglet)) fermerVolet();
  try {
    if (onglet === 'questions') etat.vuAvant.reponses = await etat.api.marquerVu('reponses');
    // Ouvrir la liste des réunions, c’est lire les convocations et voir les réponses : l’enveloppe disparaît dès l’affichage.
    if (onglet === 'reunions') await etat.api.marquerReunionsLues();
    if (onglet === 'reception' && (await etat.api.estDestinataire())) {
      etat.vuAvant.questions = await etat.api.marquerVu('questions');
    }
  } catch (_) {
    // Hors connexion : on garde le repère précédent.
  }
  await rendre();
}

// Barre du bas, pour tout le monde : Actualité, Info CSE, Avantage CSE, Congés, puis Conseil CSE.
// Les pastilles rouges comptent ce qui est nouveau : Congés à traiter, Info CSE les nouvelles, Conseil CSE les réponses.
// Les messages, réunions comprises, sont dans l’enveloppe du haut, à gauche (enveloppes). Les outils sont sous « Quitter », à droite (outilDroite).
function navigation(avis) {
  const liste = [['info', 'Actualité'], ['actus', 'Info CSE'], ['offres', 'Avantage CSE'], ['conges', 'Congés'], ['questions', 'Conseil CSE']];
  const reponses = avis?.reponsesNouvelles ?? 0;
  const aTraiterConges = (avis?.congesAValider ?? 0) + (estResponsable() ? 0 : (avis?.congesReponses ?? 0));
  const nouvelles = etat.actusNouvelles ?? 0;
  return liste
    .map(([id, libelle]) => {
      if (id === 'conges' && aTraiterConges) {
        return boutonOnglet(id, libelle, aTraiterConges, `${libelle}, ${aTraiterConges} à traiter`);
      }
      if (id === 'questions' && reponses) {
        const pluriel = reponses > 1 ? 's' : '';
        return boutonOnglet(id, libelle, reponses, `${libelle}, ${reponses} nouvelle${pluriel} réponse${pluriel}`);
      }
      if (id === 'actus' && nouvelles) {
        const pluriel = nouvelles > 1 ? 's' : '';
        return boutonOnglet(id, libelle, nouvelles, `${libelle}, ${nouvelles} nouvelle${pluriel}`);
      }
      return boutonOnglet(id, libelle, 0, libelle);
    })
    .join('');
}

// Un bouton de la barre. Avec un nombre, il porte la pastille rouge et un libellé qui le dit.
function boutonOnglet(id, libelle, nombre, accessible) {
  const courant = etat.onglet === id ? 'aria-current="page"' : '';
  if (!nombre) return `<button data-action="onglet" data-val="${id}" ${courant}>${libelle}</button>`;
  return `<button data-action="onglet" data-val="${id}" ${courant} aria-label="${esc(accessible)}"><span class="avec-pastille">${libelle}<span class="pastille-rouge" aria-hidden="true">${nombre}</span></span></button>`;
}

// Chaque rôle a son outil : « Publier » pour un élu éditeur, « Réunion » pour un directeur (un élu éditeur directeur les a l’un sous l’autre).
// L’administrateur n’a qu’un « + », qui ouvre une fenêtre avec tous ses outils (ouvrirOutilsPlus).
function outilDroite() {
  if (estAdmin()) return boutonPlus();
  const outils = [];
  if (estEditeur()) outils.push(boutonOutil('publier', 'Publier'));
  if (estDirecteur()) outils.push(boutonReunion());
  return outils.join('');
}
function boutonPlus() {
  const courant = ['publier', 'reunions', 'membres'].includes(etat.onglet) ? ' aria-current="page"' : '';
  return `<button class="btn petit secondaire outil-entete plus-entete" data-action="outils-plus" aria-haspopup="dialog" aria-label="Autres outils" title="Autres outils"${courant}><span aria-hidden="true">+</span></button>`;
}
function boutonReunion() {
  const courant = etat.onglet === 'reunions' ? ' aria-current="page"' : '';
  return `<button class="btn petit secondaire outil-entete" data-action="reunion-nouvelle"${courant}>Réunion</button>`;
}
// Depuis n’importe quel écran : on ouvre l’onglet Réunions, puis le formulaire (s’il n’est pas déjà ouvert).
async function ouvrirNouvelleReunion() {
  if (etat.onglet !== 'reunions') await ouvrirOnglet('reunions');
  if (!reunionEtat().formulaire) await ouvrirFormulaireReunion(reunionEtat().jour || aujourdhuiIso());
  document.getElementById('reunions-formulaire')?.scrollIntoView({ block: 'start' });
}
// La fenêtre du « + » de l’administrateur : « Que voulez-vous faire ? », une ligne par outil du compte. Elle se ferme par un choix,
// par « Annuler », par Échap ou par un clic à côté.
function ouvrirOutilsPlus() {
  document.querySelector('dialog.fenetre-outils')?.remove();
  const outils = [];
  if (estEditeur()) outils.push(['publier', 'Publier']);
  if (estDirecteur()) outils.push(['reunion', 'Réunion']);
  if (estAdmin()) outils.push(['membres', 'Salariés']);
  const fenetre = document.createElement('dialog');
  fenetre.className = 'fenetre-outils';
  fenetre.setAttribute('aria-labelledby', 'fenetre-outils-titre');
  fenetre.innerHTML = `<div class="fenetre-contenu">
      <h2 id="fenetre-outils-titre">Que voulez-vous faire ?</h2>
      ${outils.map(([val, libelle]) => `<button type="button" class="fenetre-bouton" data-action="choix-outil" data-val="${val}">${libelle}</button>`).join('')}
      <button type="button" class="fenetre-bouton secondaire" data-action="choix-outil" data-val="annuler">Annuler</button>
    </div>`;
  fenetre.addEventListener('close', () => fenetre.remove());
  fenetre.addEventListener('click', (ev) => { if (ev.target === fenetre) fenetre.close(); });
  document.body.append(fenetre);
  fenetre.showModal();
}
function fermerOutilsPlus() {
  document.querySelector('dialog.fenetre-outils')?.close();
}
function boutonOutil(id, libelle) {
  const courant = etat.onglet === id ? ' aria-current="page"' : '';
  return `<button class="btn petit secondaire outil-entete" data-action="onglet" data-val="${id}"${courant}>${libelle}</button>`;
}

// Redessine la barre du bas seule, avec ses pastilles à jour.
function majBarre() {
  const zone = document.getElementById('zone-onglets');
  if (zone) zone.innerHTML = navigation(avisCourant);
}

// Une photo qui ne s'affiche pas (réseau coupé un instant), ou dont le lien n'a pas pu être obtenu à l'affichage, est demandée
// à nouveau avec un lien neuf, à des délais qui s'allongent. Les essais s'arrêtent quand la fiche n'est plus à l'écran.
// Un élément porte le chemin du fichier (data-chemin) : une image reçoit une adresse dans src, un lien dans href.
// Une pièce jointe (data-piece) est dans le bucket « pieces-jointes », les autres photos dans « medias ».
const DELAIS_PHOTO = [2000, 5000, 10000, 20000, 40000];
function reessayerPhotos(zone) {
  zone.querySelectorAll('[data-chemin]').forEach((el) => {
    const attribut = el.tagName === 'IMG' ? 'src' : 'href';
    let essais = 0;
    // frais : une adresse neuve est demandée (après une erreur) ; sinon l'adresse déjà obtenue est reprise.
    const demander = async (frais) => {
      if (!el.isConnected) return;
      let lien = '';
      try {
        lien = el.hasAttribute('data-piece')
          ? await etat.api.urlPiece(el.dataset.chemin, frais)
          : await etat.api.urlMedia(el.dataset.chemin, frais);
      } catch (_) { /* pas d'adresse : on réessaie plus bas */ }
      if (lien) el.setAttribute(attribut, lien);
      else relancer();
    };
    const relancer = () => {
      if (essais >= DELAIS_PHOTO.length) return;
      setTimeout(() => demander(true), DELAIS_PHOTO[essais++]);
    };
    // Sans adresse à l'affichage, la première demande part tout de suite : le texte de la fiche est déjà là.
    if (!el.getAttribute(attribut)) demander(false);
    if (el.tagName === 'IMG') {
      el.addEventListener('error', relancer);
      el.addEventListener('load', () => el.classList.add('prete'), { once: true }); // la place grise disparaît (styles.css)
    }
  });
}

// Les photos gardées sur l’appareil par le service worker (cache « espace-cse-photos », voir sw.js) sont effacées à la déconnexion.
async function effacerPhotos() {
  try { await caches.delete('espace-cse-photos'); } catch (_) { /* pas de cache disponible : rien à effacer */ }
}

async function afficherOnglet() {
  const zone = document.getElementById('contenu');
  if (!zone) return;
  zone.dataset.onglet = etat.onglet; // l’en-tête se réduit dans l’onglet Avantage CSE (styles.css)
  zone.innerHTML = '<p class="muet">Chargement…</p>';
  try {
    zone.innerHTML = await VUES[etat.onglet]();
    reessayerPhotos(zone);
    if (etat.onglet === 'info') actualiserInfos();
    if (etat.onglet === 'actus') majBarre(); // la liste montrée est vue : la pastille s'éteint
  } catch (e) {
    zone.innerHTML = `<p class="erreur">${esc(messageUtilisateur(e))}</p>`;
  }
}

// En-tête des écrans sans navigation (connexion, inscription, affiche) : même bandeau que dans l’appli, sans rester collé en haut
function enteteEcran(sousTitre = '') {
  return `
  <header class="entete entete-ecran">
    <img class="entete-logo" src="${esc(CONFIG.logo)}" alt="Logo de l’entreprise" width="576" height="288">
    <h1 class="sr-only">${esc(CONFIG.nomAppli)}</h1>
    ${sousTitre ? `<small>${esc(sousTitre)}</small>` : ''}
  </header>`;
}

function vueConnexion() {
  const aide = etat.api?.mode === 'demo'
    ? '<p class="meta">Démonstration : Démo Administrateur, Démo Élu éditeur ou Démo Salarié, code 123456. Léa Dupont figure sur la liste sans compte : elle peut le créer.</p>'
    : '';
  return `
  ${enteteEcran('Connectez-vous avec votre nom, votre prénom et votre code personnel.')}
  <section class="connexion sous-entete">
    <form class="formulaire" data-form="connexion">
      <label>Nom <input name="nom" autocomplete="family-name" autocapitalize="words" required></label>
      <label>Prénom <input name="prenom" autocomplete="given-name" autocapitalize="words" required></label>
      <label>Code personnel
        <input name="code" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="current-password" required>
      </label>
      <label class="case case-rester">
        <input type="checkbox" name="rester" checked>
        <span>Rester connecté sur cet appareil : je n’aurai plus à taper mon nom et mon prénom.</span>
      </label>
      <button class="btn" type="submit">Se connecter</button>
      <p class="message" role="alert"></p>
    </form>
    <button class="btn secondaire" data-action="voir-inscription">Créer mon compte</button>
    ${aide}
  </section>`;
}

function vueInscription() {
  return `
  ${enteteEcran()}
  <section class="connexion sous-entete">
    <h2>Créer mon compte</h2>
    <p class="muet">Indiquez votre nom et votre prénom, tels qu’ils figurent sur la liste du personnel. Choisissez ensuite votre statut, c’est-à-dire votre fonction dans l’entreprise, puis votre code personnel à 6 chiffres : il vous servira à vous reconnecter. Ne le communiquez à personne.</p>
    <form class="formulaire" data-form="inscription">
      <label>Nom <input name="nom" autocomplete="family-name" autocapitalize="words" required></label>
      <label>Prénom <input name="prenom" autocomplete="given-name" autocapitalize="words" required></label>
      <label>Votre statut
        <select name="statut" required>
          <option value="" disabled selected>Choisissez dans la liste</option>
          ${optionsStatuts('', null, STATUTS_ATTRIBUES_PAR_ADMIN)}
        </select>
      </label>
      <label>Code personnel (6 chiffres)
        <input name="code" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="new-password" required>
      </label>
      <label>Confirmez le code
        <input name="confirmation" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="new-password" required>
      </label>
      <button class="btn" type="submit">Créer mon compte</button>
      <p class="message" role="alert"></p>
    </form>
    <button class="btn secondaire" data-action="voir-connexion">J’ai déjà un compte</button>
  </section>`;
}

// ---------- infos du jour : à la une, météo de la région, horoscope (onglet Info / météo) ----------
// Une seule demande pour toutes les villes, au plus une fois par heure. Le dernier résultat reste sur l'appareil, pour
// rester lisible hors connexion. Après un échec, on ne réessaie pas avant 30 minutes.
const METEO_DELAI = 60 * 60 * 1000;
const METEO_ATTENTE_APRES_ECHEC = 30 * 60 * 1000;
const CLE_METEO = 'espace-cse-meteo';
// Codes météo (WMO), tels que les renvoie Open-Meteo.
const CIEL = {
  0: 'ciel dégagé', 1: 'ciel peu nuageux', 2: 'éclaircies', 3: 'couvert', 45: 'brouillard', 48: 'brouillard givrant',
  51: 'bruine faible', 53: 'bruine', 55: 'bruine forte', 56: 'bruine verglaçante', 57: 'bruine verglaçante forte',
  61: 'pluie faible', 63: 'pluie', 65: 'pluie forte', 66: 'pluie verglaçante', 67: 'pluie verglaçante forte',
  71: 'neige faible', 73: 'neige', 75: 'neige forte', 77: 'grains de neige',
  80: 'averses faibles', 81: 'averses', 82: 'averses violentes', 85: 'averses de neige faibles', 86: 'averses de neige fortes',
  95: 'orage', 96: 'orage avec grêle', 99: 'orage violent avec grêle',
};
const capitaliser = (texte) => (texte ? texte.charAt(0).toUpperCase() + texte.slice(1) : '');
let meteo = null; // { quand, villes: [{ nom, lien, temperature, ciel, min, max }] }
let meteoEchecLe = 0;
let meteoEnCours = null; // la demande en cours : deux passages rapprochés sur l'onglet n'en lancent pas deux

function lireMeteo() {
  if (meteo) return meteo;
  try { meteo = JSON.parse(localStorage.getItem(CLE_METEO) ?? 'null'); } catch (_) { meteo = null; }
  return meteo;
}

async function chargerMeteo() {
  const villes = CONFIG.meteo.villes;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${villes.map((v) => v.latitude).join(',')}`
    + `&longitude=${villes.map((v) => v.longitude).join(',')}`
    + '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=Europe%2FParis';
  const rep = await fetch(url);
  if (!rep.ok) throw new Error(`météo : réponse ${rep.status}`);
  const json = await rep.json();
  const reponses = Array.isArray(json) ? json : [json];
  if (reponses.length !== villes.length) throw new Error('météo : réponse incomplète');
  return villes.map((v, i) => ({
    nom: v.nom,
    lien: v.lien,
    temperature: reponses[i].current?.temperature_2m ?? null,
    code: reponses[i].current?.weather_code ?? null,
    ciel: CIEL[reponses[i].current?.weather_code] ?? '',
    min: reponses[i].daily?.temperature_2m_min?.[0] ?? null,
    max: reponses[i].daily?.temperature_2m_max?.[0] ?? null,
  }));
}

// Met les données à jour si elles datent d'une heure ou plus, puis les affiche. En cas d'échec, les dernières restent.
async function actualiserMeteo() {
  if (infosDExemple()) {
    meteo = { quand: Date.now(), villes: exempleMeteo(), exemple: true };
    dessinerMeteo();
    return;
  }
  if (!meteoEnCours) meteoEnCours = mettreAJourMeteo().finally(() => { meteoEnCours = null; });
  await meteoEnCours;
  dessinerMeteo();
}

async function mettreAJourMeteo() {
  const actuelle = lireMeteo();
  const age = actuelle ? Date.now() - actuelle.quand : Infinity;
  // Les données gardées ne correspondent plus à la liste des villes de config.js : on les remplace.
  const villesChangees = !actuelle?.villes || actuelle.villes.length !== CONFIG.meteo.villes.length
    || actuelle.villes.some((v, i) => v.nom !== CONFIG.meteo.villes[i].nom);
  if ((age > METEO_DELAI || villesChangees) && Date.now() - meteoEchecLe > METEO_ATTENTE_APRES_ECHEC) {
    try {
      meteo = { quand: Date.now(), villes: await chargerMeteo() };
      meteoEchecLe = 0;
      try { localStorage.setItem(CLE_METEO, JSON.stringify(meteo)); } catch (_) { /* stockage indisponible : gardé en mémoire */ }
    } catch (_) {
      meteoEchecLe = Date.now(); // hors connexion, ou service indisponible
    }
  }
}

// Icônes de la météo, dessinées en SVG (pas d'image à charger). Elles sont rappelées par leur identifiant.
const SPRITE_METEO = `
<svg id="icones-meteo" width="0" height="0" style="position:absolute" aria-hidden="true">
  <defs>
    <g id="nuage-forme">
      <circle cx="11" cy="18" r="5.5"/><circle cx="18" cy="14.5" r="7"/><circle cx="24.5" cy="19" r="5"/>
      <rect x="6" y="18" width="23.5" height="7" rx="3.5"/>
    </g>
  </defs>
  <symbol id="ico-soleil" viewBox="0 0 32 32">
    <g stroke="#f2a100" stroke-width="2.2" stroke-linecap="round">
      <line x1="16" y1="2.5" x2="16" y2="5.5"/><line x1="16" y1="26.5" x2="16" y2="29.5"/>
      <line x1="2.5" y1="16" x2="5.5" y2="16"/><line x1="26.5" y1="16" x2="29.5" y2="16"/>
      <line x1="6" y1="6" x2="8.1" y2="8.1"/><line x1="23.9" y1="23.9" x2="26" y2="26"/>
      <line x1="6" y1="26" x2="8.1" y2="23.9"/><line x1="23.9" y1="8.1" x2="26" y2="6"/>
    </g>
    <circle cx="16" cy="16" r="6.5" fill="#f2a100"/>
  </symbol>
  <symbol id="ico-eclaircies" viewBox="0 0 32 32">
    <g stroke="#f2a100" stroke-width="2" stroke-linecap="round">
      <line x1="9" y1="1.5" x2="9" y2="3.5"/><line x1="1.5" y1="9" x2="3.5" y2="9"/>
      <line x1="3.6" y1="3.6" x2="5" y2="5"/><line x1="14.4" y1="3.6" x2="13" y2="5"/>
    </g>
    <circle cx="9" cy="9" r="4.2" fill="#f2a100"/>
    <use href="#nuage-forme" fill="#b7c3d3" transform="translate(2 4) scale(.9)"/>
  </symbol>
  <symbol id="ico-couvert" viewBox="0 0 32 32">
    <use href="#nuage-forme" fill="#8f9db1" transform="translate(0 2)"/>
  </symbol>
  <symbol id="ico-pluie" viewBox="0 0 32 32">
    <use href="#nuage-forme" fill="#8f9db1" transform="translate(0 -2)"/>
    <g stroke="#2f6fd0" stroke-width="2" stroke-linecap="round">
      <line x1="10" y1="24" x2="8.5" y2="28.5"/><line x1="16" y1="24" x2="14.5" y2="28.5"/><line x1="22" y1="24" x2="20.5" y2="28.5"/>
    </g>
  </symbol>
  <symbol id="ico-neige" viewBox="0 0 32 32">
    <use href="#nuage-forme" fill="#8f9db1" transform="translate(0 -2)"/>
    <g fill="#5d9be0"><circle cx="10" cy="27" r="1.7"/><circle cx="16" cy="27.5" r="1.7"/><circle cx="22" cy="27" r="1.7"/></g>
  </symbol>
  <symbol id="ico-brouillard" viewBox="0 0 32 32">
    <g stroke="#8f9db1" stroke-width="2.4" stroke-linecap="round">
      <line x1="5" y1="11" x2="27" y2="11"/><line x1="3" y1="16" x2="25" y2="16"/>
      <line x1="7" y1="21" x2="29" y2="21"/><line x1="4" y1="26" x2="23" y2="26"/>
    </g>
  </symbol>
  <symbol id="ico-orage" viewBox="0 0 32 32">
    <use href="#nuage-forme" fill="#6f7d92" transform="translate(0 -2)"/>
    <path d="M17 20 L13 26 H17 L15 31 L21 23 H17 Z" fill="#f2a100"/>
  </symbol>
</svg>`;

// Icône selon le code météo (WMO) : elle suit le libellé du ciel.
function iconeCiel(code) {
  if (code === 0) return 'soleil';
  if (code === 1 || code === 2) return 'eclaircies';
  if (code === 3) return 'couvert';
  if (code === 45 || code === 48) return 'brouillard';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'pluie';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'neige';
  if (code >= 95) return 'orage';
  return 'couvert';
}

function dessinerMeteo() {
  const zone = document.getElementById('meteo-villes');
  if (!zone) return;
  const maj = document.getElementById('meteo-maj');
  const donnees = lireMeteo();
  if (!donnees) {
    if (maj) maj.textContent = '';
    const liens = CONFIG.meteo.villes
      .map((v) => `<a href="${esc(v.lien)}" target="_blank" rel="noopener noreferrer">${esc(v.nom)}</a>`)
      .join(' · ');
    zone.innerHTML = `<p class="meta">Météo indisponible pour le moment. Les prévisions restent consultables sur Météo-France : ${liens}.</p>`;
    return;
  }
  const heure = new Date(donnees.quand).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const perimee = Date.now() - donnees.quand > METEO_DELAI;
  if (maj) maj.textContent = donnees.exemple ? 'Données d’exemple, pour la démonstration' : perimee ? `Mise à jour impossible : dernières données à ${heure}` : `Mise à jour à ${heure}`;
  // Une seule échelle pour toutes les villes : les barres se comparent d'une ligne à l'autre.
  const valeurs = donnees.villes.flatMap((v) => [v.min, v.max, v.temperature]).filter((x) => x != null);
  const bas = valeurs.length ? Math.min(...valeurs) : 0;
  const echelle = Math.max((valeurs.length ? Math.max(...valeurs) : 1) - bas, 1);
  const pos = (x) => Math.min(100, Math.max(0, ((x - bas) / echelle) * 100));
  const ligne = (v) => {
    const avecPlage = v.temperature != null && v.min != null && v.max != null;
    const gauche = avecPlage ? pos(v.min) : 0;
    const largeur = avecPlage ? pos(v.max) - gauche : 0;
    const plage = avecPlage
      ? `<span class="plage">
            <span class="piste"><span class="barre" style="left:${gauche.toFixed(1)}%;width:${largeur.toFixed(1)}%"></span><span class="repere" style="left:${pos(v.temperature).toFixed(1)}%"></span></span>
            <span class="bornes"><span>${Math.round(v.min)} °</span><span>${Math.round(v.max)} °</span></span>
          </span>`
      : '';
    return `
      <li>
        <a class="meteo-ligne" href="${esc(v.lien)}" target="_blank" rel="noopener noreferrer">
          <svg class="ico" aria-hidden="true"><use href="#ico-${iconeCiel(v.code)}"/></svg>
          <span class="ville"><strong>${esc(v.nom)}</strong><span>${esc(capitaliser(v.ciel))}</span></span>
          <span class="temp">${v.temperature == null ? '–' : `${Math.round(v.temperature)} °C`}</span>
          ${plage}
        </a>
      </li>`;
  };
  zone.innerHTML = `${SPRITE_METEO}<ul class="meteo-liste">${donnees.villes.map(ligne).join('')}</ul>`;
}

// Le ciel du zodiaque, pour la carte de l'horoscope : les douze signes sur un cercle, dessinés en SVG (sans photo).
// Chaque signe ouvre sa page du jour sur horoscope.fr. Noms, symboles, dates et liens viennent de la liste des signes dans config.js.
function cielDuZodiaque(signes) {
  const CX = 165, CY = 100, R = 60, RN = 86; // centre du cercle, rayon des médaillons, rayon des noms
  const ETOILES = [[22, 30], [48, 52], [30, 92], [20, 128], [40, 160], [62, 184], [286, 24], [314, 46], [300, 78], [318, 124], [304, 156], [282, 184], [262, 196], [100, 10], [220, 190]];
  const etoiles = ETOILES.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 === 0 ? 1.5 : 1}" fill="#fff" fill-opacity="${i % 2 ? 0.6 : 0.9}"/>`).join('');
  const medaillons = signes.map((s, k) => {
    const angle = (-90 + 30 * k) * Math.PI / 180; // le premier signe en haut, puis dans le sens des aiguilles
    const c = Math.cos(angle), sinus = Math.sin(angle);
    const mx = (CX + R * c).toFixed(1), my = (CY + R * sinus).toFixed(1);
    const lx = (CX + RN * c).toFixed(1), ly = (CY + RN * sinus + 4).toFixed(1);
    const ancrage = Math.abs(c) < 0.2 ? 'middle' : (c > 0 ? 'start' : 'end');
    return `<a class="ciel-lien" href="${esc(s.lien)}" target="_blank" rel="noopener noreferrer">
        <title>${esc(s.nom)} : du ${esc(s.debut)} au ${esc(s.fin)}</title>
        <circle cx="${mx}" cy="${my}" r="11" fill="rgba(255,255,255,.14)" stroke="#fff" stroke-opacity=".55"/>
        <text class="ciel-signe" x="${mx}" y="${(CY + R * sinus + 4.6).toFixed(1)}" text-anchor="middle" font-size="13" fill="#fff">${s.symbole}</text>
        <text class="ciel-nom" x="${lx}" y="${ly}" text-anchor="${ancrage}" font-size="11" fill="#fff">${esc(s.nom)}</text>
      </a>`;
  }).join('');
  return `
  <svg class="illustration" viewBox="0 0 330 200" role="group" aria-label="Ciel du zodiaque : les douze signes">
    <defs>
      <linearGradient id="ciel-degrade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f3a5f"/><stop offset="1" stop-color="#4a3f8c"/></linearGradient>
      <mask id="ciel-lune"><rect width="330" height="200" fill="#fff"/><circle cx="173" cy="93" r="15" fill="#000"/></mask>
    </defs>
    <rect width="330" height="200" rx="10" fill="url(#ciel-degrade)"/>
    ${etoiles}
    <circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="#fff" stroke-opacity=".25" stroke-dasharray="2 4"/>
    <circle cx="${CX}" cy="${CY}" r="17" fill="#f7eccf" mask="url(#ciel-lune)"/>
    ${medaillons}
  </svg>`;
}

// Onglet « Info / météo » : météo de la région, agenda et sport régional (deux liens vers des sites extérieurs), à la une (titres d'un flux d'information), horoscope (liens vers le site).
function blocInfosDuJour() {
  const { horoscope, actualites, regional } = CONFIG;
  return `
  <section class="carte meteo" aria-labelledby="titre-meteo">
    <div class="meteo-entete"><h2 id="titre-meteo">Météo de la région</h2><span class="meta" id="meteo-maj"></span></div>
    <p class="meta legende">Barre : températures mini et maxi du jour. Point : température actuelle.</p>
    <div id="meteo-villes"><p class="muet">Chargement de la météo…</p></div>
    <p class="meta">Données : <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>. Un clic sur une ville ouvre sa page Météo-France.</p>
  </section>
  <section class="carte regional" aria-labelledby="titre-regional">
    <h2 id="titre-regional">Agenda et sport de la région</h2>
    <p class="meta">Deux sites extérieurs, qui s’ouvrent dans un nouvel onglet. Rien n’est copié dans l’appli.</p>
    <div class="liens-regionaux">
      <a class="btn" href="${esc(regional.agenda.lien)}" target="_blank" rel="noopener noreferrer">Agenda des événements sur ${esc(regional.agenda.libelle)}</a>
      <a class="btn" href="${esc(regional.sport.lien)}" target="_blank" rel="noopener noreferrer">Sport sur ${esc(regional.sport.libelle)}</a>
    </div>
  </section>
  <section class="carte actus-du-jour" aria-labelledby="titre-actus-du-jour">
    <h2 id="titre-actus-du-jour">À la une</h2>
    <div id="actus-du-jour"><p class="muet">Chargement des titres…</p></div>
    <p class="meta">Titres : <a href="${esc(actualites.lien)}" target="_blank" rel="noopener noreferrer">${esc(actualites.libelle)}</a>, un site extérieur. Un clic ouvre l’article sur son site.</p>
  </section>
  <section class="carte horoscope" aria-labelledby="titre-horoscope">
    ${cielDuZodiaque(horoscope.signes)}
    <h2 id="titre-horoscope">Horoscope du jour</h2>
    <p class="meta">Chaque signe est publié par ${esc(horoscope.libelle)}, un site extérieur qui s’ouvre dans un nouvel onglet.</p>
    <div class="grille-signes">${horoscope.signes.map((s) => `
      <a class="signe" href="${esc(s.lien)}" target="_blank" rel="noopener noreferrer">
        <span class="medaillon" aria-hidden="true">${s.symbole}</span>
        <span class="nom">${esc(s.nom)}</span>
        <span class="dates">du ${esc(s.debut)}<br>au ${esc(s.fin)}</span>
      </a>`).join('')}</div>
    <a class="btn" href="${esc(horoscope.lien)}" target="_blank" rel="noopener noreferrer">Tous les horoscopes du jour</a>
  </section>`;
}

// À la une : quelques titres d'un flux d'information public, chacun relié à son article. Une demande par heure au plus ;
// les derniers titres restent sur l'appareil, et en cas d'échec on ne réessaie pas avant 30 minutes.
const ACTUS_DELAI = 60 * 60 * 1000;
const CLE_ACTUS = 'espace-cse-actus-du-jour';
// Démonstration : l'onglet Info / météo n'appelle aucun site, pour qu'un aperçu qui ne peut pas les joindre affiche
// tout de même ses données. Dans l'adresse, `?infos=reelles` rétablit les appels réels.
const INFOS_REELLES = new URLSearchParams(location.search).get('infos') === 'reelles';
const infosDExemple = () => etat.api?.mode === 'demo' && !INFOS_REELLES;
// Données de démonstration : météo fictive pour les villes de config.js ; titres du jour copiés à la main, sans photo.
const MESURES_EXEMPLE = [
  { t: 3.4, code: 3, min: 1.1, max: 6.2 }, { t: 4.1, code: 2, min: 1.0, max: 7.0 }, { t: 1.2, code: 61, min: -1.0, max: 4.0 },
  { t: -1.0, code: 71, min: -3.0, max: 1.0 }, { t: 0.2, code: 45, min: -2.0, max: 3.0 }, { t: 5.1, code: 0, min: 2.0, max: 8.0 },
  { t: -2.0, code: 0, min: -4.0, max: 2.0 },
];
const exempleMeteo = () => CONFIG.meteo.villes.map((v, i) => {
  const m = MESURES_EXEMPLE[i % MESURES_EXEMPLE.length];
  return { nom: v.nom, lien: v.lien, temperature: m.t, code: m.code, ciel: CIEL[m.code] ?? '', min: m.min, max: m.max };
});
// Les trois premiers titres de franceinfo, copiés à la main le 6 décembre 2026 pour la démonstration : ni appel aux sites,
// ni photo copiée (leur réutilisation reste à confirmer) : chaque titre affiche « Photo non copiée », sauf si un champ `image` est renseigné.
const TITRES_COPIES = [
  { titre: 'Présidentielle 2027 : "Il nous faut une gauche qui sache rassembler" plaide le communiste Fabien Roussel pour son premier grand meeting de campagne', lien: 'https://www.franceinfo.fr/elections/presidentielle-2027-suivez-la-journee-du-dimanche-6-decembre-marquee-par-les-meetings-de-raphael-glucksmann-a-paris-et-de-fabien-roussel-a-avion_8316843.html' },
  { titre: 'Faut-il s’inquiéter des trois cas de diphtérie détectés dans le Nord ?', lien: 'https://www.franceinfo.fr/sante/faut-il-s-inquieter-des-trois-cas-de-diphterie-detectes-dans-le-nord_8317101.html' },
  { titre: 'Portés par Léon Marchand et Maxime Grousset, les nageurs français décrochent le bronze sur 4x100 mètres 4 nages lors des Mondiaux de natation', lien: 'https://www.franceinfo.fr/sports/natation/championnats-du-monde/emmenes-par-leon-marchand-les-nageurs-francais-decrochent-le-bronze-sur-4x100-metres-4-nages-lors-des-mondiaux-de-natation_8316996.html' },
];
const exempleActus = () => TITRES_COPIES.map(({ titre, lien, image }, i) => ({
  titre,
  resume: '',
  lien,
  image: image ?? visuel('Photo non copiée', 'À la une', ['#1f6fb2', '#7a3e9d', '#2e7d4f'][i]),
}));
let actus = null; // { quand, items: [{ titre, resume, lien, image }] }
let actusEchecLe = 0;
let actusEnCours = null; // la demande en cours : deux passages rapprochés sur l'onglet n'en lancent pas deux

function lireActus() {
  if (actus) return actus;
  try { actus = JSON.parse(localStorage.getItem(CLE_ACTUS) ?? 'null'); } catch (_) { actus = null; }
  return actus;
}

// Texte d'une balise du flux, sans le balisage HTML qui pourrait s'y trouver.
const texteFlux = (el, balise) => (el.getElementsByTagName(balise)[0]?.textContent ?? '').replace(/<[^>]*>/g, '').trim();

// Lit un flux RSS public : titres, liens et images (quand le flux en donne une), au plus `nombre` articles.
async function chargerFlux(flux, nombre) {
  const rep = await fetch(flux, { referrerPolicy: 'no-referrer' });
  if (!rep.ok) throw new Error(`flux : réponse ${rep.status}`);
  const xml = new DOMParser().parseFromString(await rep.text(), 'application/xml');
  if (xml.getElementsByTagName('parsererror').length) throw new Error('flux : illisible');
  const items = [...xml.getElementsByTagName('item')].slice(0, nombre).map((it) => {
    const enclosure = it.getElementsByTagName('enclosure')[0];
    const image = enclosure && (enclosure.getAttribute('type') || '').startsWith('image/') ? enclosure.getAttribute('url') : '';
    return {
      titre: texteFlux(it, 'title'),
      resume: texteFlux(it, 'description'),
      lien: texteFlux(it, 'link'),
      image: /^https:\/\//.test(image || '') ? image : '',
    };
  }).filter((a) => a.titre && /^https:\/\//.test(a.lien));
  if (!items.length) throw new Error('flux : aucun titre');
  return items;
}

// À la une : les titres du flux de franceinfo.
async function chargerActus() {
  const { flux, nombre } = CONFIG.actualites;
  return chargerFlux(flux, nombre);
}

async function mettreAJourActus() {
  const actuelle = lireActus();
  const age = actuelle ? Date.now() - actuelle.quand : Infinity;
  if (age > ACTUS_DELAI && Date.now() - actusEchecLe > METEO_ATTENTE_APRES_ECHEC) {
    try {
      actus = { quand: Date.now(), items: await chargerActus() };
      actusEchecLe = 0;
      try { localStorage.setItem(CLE_ACTUS, JSON.stringify(actus)); } catch (_) { /* stockage indisponible : gardé en mémoire */ }
    } catch (_) {
      actusEchecLe = Date.now(); // hors connexion, ou flux indisponible
    }
  }
}

async function actualiserActus() {
  if (infosDExemple()) {
    actus = { quand: Date.now(), items: exempleActus(), exemple: true };
    dessinerActus();
    return;
  }
  if (!actusEnCours) actusEnCours = mettreAJourActus().finally(() => { actusEnCours = null; });
  await actusEnCours;
  dessinerActus();
}

function dessinerActus() {
  const zone = document.getElementById('actus-du-jour');
  if (!zone) return;
  const { libelle, lien } = CONFIG.actualites;
  const donnees = lireActus();
  if (!donnees?.items?.length) {
    zone.innerHTML = `<p class="meta">Titres indisponibles pour le moment. Les dernières nouvelles sont sur <a href="${esc(lien)}" target="_blank" rel="noopener noreferrer">${esc(libelle)}</a>.</p>`;
    return;
  }
  const perimee = Date.now() - donnees.quand > ACTUS_DELAI;
  const heure = new Date(donnees.quand).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  zone.innerHTML = `
    <ul class="actus-liste">
      ${donnees.items.map((a) => `
      <li>
        <a class="actus-ligne" href="${esc(a.lien)}" target="_blank" rel="noopener noreferrer">
          ${a.image ? `<img class="actus-image" src="${esc(a.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
          <strong class="actus-titre">${esc(a.titre)}</strong>
          ${a.resume ? `<span class="actus-resume">${esc(a.resume)}</span>` : ''}
          <span class="actus-lien">Lire l’article sur ${esc(libelle)}</span>
        </a>
      </li>`).join('')}
    </ul>
    <p class="meta">${donnees.exemple ? 'Titres copiés le 6 décembre 2026 pour la démonstration : ils ne sont pas mis à jour.' : perimee ? `Mise à jour impossible : derniers titres reçus à ${heure}.` : `Titres mis à jour à ${heure}.`}</p>`;
  // Une photo qui ne charge pas disparaît ; le titre et le lien restent.
  zone.querySelectorAll('img.actus-image').forEach((img) => img.addEventListener('error', () => img.remove(), { once: true }));
}

// Toute la partie « infos du jour » se met à jour ensemble : à l'ouverture de l'onglet, puis toutes les 10 minutes.
function actualiserInfos() {
  actualiserActus();
  actualiserMeteo();
}

async function vueActus() {
  const [items, bloc, bandeau] = await Promise.all([etat.api.lister('actualites'), blocForceOuvriere(), bandeauAlertes()]);
  // La liste montrée est vue sur cet appareil : le repère avance, et la pastille s'éteint.
  ecrireVuActus(plusRecenteActu(items));
  etat.actusNouvelles = 0;
  const liste = items.length ? listeActus(items) : '<p class="muet">Aucune actualité pour le moment.</p>';
  // Le bandeau des alertes vient en tête : c'est le premier écran que chacun voit en ouvrant l'appli.
  return bandeau + liste + bloc;
}

// Date au format AAAA-MM-JJ, en français ; vide si la date manque ou est mal écrite.
const dateAffichee = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d ?? '') ? dateLongue(`${d}T12:00:00`) : '');

// Force Ouvrière, en bas de l'onglet Actualités, après les actualités du CSE : trois articles, le plus récent en tête et deux autres en rotation, avec leur photo, relevés dans
// web/force-ouvriere.json par scripts/actualiser-force-ouvriere.py. Si le fichier ne se lit pas, le lien vers le site reste.
async function blocForceOuvriere() {
  const { libelle, lien, donnees } = CONFIG.forceOuvriere;
  let fichier = null;
  try {
    const rep = await fetch(donnees);
    if (rep.ok) fichier = await rep.json();
  } catch (_) { /* hors connexion, ou fichier absent : le lien reste */ }
  const articles = (Array.isArray(fichier?.articles) ? fichier.articles : [])
    .filter((a) => a?.titre && /^https:\/\//.test(a.lien ?? ''));
  const releve = dateAffichee(fichier?.releve);
  return `
  <section class="carte force-ouvriere" aria-labelledby="titre-force-ouvriere">
    <h2 id="titre-force-ouvriere">${esc(libelle)}</h2>
    ${articles.length ? `
    <ul class="actus-liste">
      ${articles.map((a) => `
      <li>
        <a class="actus-ligne" href="${esc(a.lien)}" target="_blank" rel="noopener noreferrer">
          ${a.image ? `<img class="actus-image" src="${esc(a.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
          <strong class="actus-titre">${esc(a.titre)}</strong>
          ${dateAffichee(a.date) ? `<span class="actus-resume">${esc(dateAffichee(a.date))}</span>` : ''}
          <span class="actus-lien">Lire l’article sur ${esc(libelle)}</span>
        </a>
      </li>`).join('')}
    </ul>` : ''}
    <p class="meta">${releve ? `Articles relevés le ${esc(releve)}. ` : ''}Un site extérieur : un clic ouvre l’article sur son site, dans un nouvel onglet.</p>
    <a class="btn" href="${esc(lien)}" target="_blank" rel="noopener noreferrer">Lire les articles sur ${esc(libelle)}</a>
  </section>`;
}

// L'onglet « Info / météo » : météo de la région, à la une, horoscope.
function vueInfo() {
  return blocInfosDuJour();
}

// Photo d'un article : un JPEG réduit (nom aléatoire en .jpg), ou une photo de la démonstration. Tout autre fichier est un lien.
const estPhoto = (chemin) => /\/\d{4}\/[a-z0-9]{20}\.jpg$/.test(chemin) || /^data:image\/(jpeg|svg\+xml)/.test(chemin);

// Photo d'un article : elle s'affiche en haut de la carte. Sans adresse encore obtenue, l'image garde sa place :
// reessayerPhotos la demande juste après l’affichage, pour que le texte n’attende pas la photo.
const imageActu = (a) => `<img class="carte-photo" data-chemin="${esc(a.media_path)}" alt="">`;

// Autre fichier d'un article : un bouton en bas de la carte. Il ouvre un PDF dans un nouvel onglet, ou télécharge les autres formats.
const lienFichierActu = (a) => {
  const nom = a.media_path.startsWith('data:') ? '' : a.media_path.split('/').pop();
  const pdf = /\.pdf$/i.test(nom) || a.media_path.startsWith('data:application/pdf');
  const libelle = `${pdf ? 'Ouvrir le PDF' : 'Télécharger le fichier'}${nom ? ` : ${esc(nom)}` : ' joint'}`;
  return `<p><a class="btn petit secondaire" data-chemin="${esc(a.media_path)}" target="_blank" rel="noopener noreferrer">${libelle}</a></p>`;
};

// Les cartes s’affichent tout de suite ; les photos et les liens de fichiers arrivent ensuite (reessayerPhotos, après l’affichage).
function listeActus(items) {
  return items.map((a) => `
    <article class="carte">
      ${a.media_path && estPhoto(a.media_path) ? imageActu(a) : ''}
      <div class="meta">${a.date_evenement ? `Le ${esc(dateHeure(a.date_evenement))}` : ''}${a.lieu ? ` · ${esc(a.lieu)}` : ''}${a.publie ? '' : ' <span class="badge">Brouillon</span>'}</div>
      <h2>${esc(a.titre)}</h2>
      ${a.texte ? `<p>${paragraphe(a.texte)}</p>` : ''}
      ${a.media_path && !estPhoto(a.media_path) ? lienFichierActu(a) : ''}
    </article>`).join('');
}

// La boutique du partenaire, dans l’onglet Avantage CSE, pour la parcourir sans quitter l’appli. Sans offre publiée dans l’onglet
// (pleinePage), elle prend toute la hauteur entre l’en-tête et la barre du bas : seule la boutique défile. Avec des offres, elle garde
// une hauteur fixe et les offres s’affichent en dessous. Le bouton l’ouvre dans un nouvel onglet, pour acheter ou si une page ne
// s’affiche pas bien. Sans adresse dans la configuration, rien n’apparaît.
const blocSiteOffres = (pleinePage) => {
  const { libelle, lien } = CONFIG.siteOffres ?? {};
  if (!/^https?:\/\//i.test(lien ?? '')) return '';
  const nom = esc(libelle ?? '');
  return `
  <section class="site-partenaire${pleinePage ? ' pleine-page' : ''}" aria-label="Boutique ${nom}">
    <div class="barre-site">
      <strong>${nom}</strong>
      <a class="btn petit" href="${esc(lien)}" target="_blank" rel="noopener noreferrer">Ouvrir dans un nouvel onglet</a>
    </div>
    <iframe class="cadre-partenaire" src="${esc(lien)}" title="Boutique ${nom}" loading="lazy" referrerpolicy="no-referrer"
      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"></iframe>
  </section>`;
};

// Bandeau « prix affiché » de l’onglet Avantage CSE : il descend en haut de l’écran, comme le volet des nouveautés, sans bloquer le
// reste de l’écran. Il revient à chaque ouverture de l’onglet, jusqu’à « J’ai compris » (retenu sur cet appareil, pour cette version
// du texte). La croix ne le referme que pour la visite en cours. Appelé par rendre() : il suit tous les changements d’écran.
let voletAvantageFerme = false;
const CLE_AVANTAGE_PRIX = 'espace-cse-avantage-prix-lu';
function majFeuilleAvantage() {
  const zone = document.getElementById('zone-volet');
  if (!zone) return;
  if (etat.onglet !== 'offres') voletAvantageFerme = false;
  const info = CONFIG.siteOffres?.information;
  let lu = null;
  try { lu = localStorage.getItem(CLE_AVANTAGE_PRIX); } catch (_) { lu = null; }
  const doit = Boolean(info) && etat.onglet === 'offres' && !voletAvantageFerme && Boolean(etat.membre) && !etat.affiche && lu !== String(info?.version);
  const affiche = zone.querySelector('.feuille-avantage:not(.sort)'); // un bandeau qui remonte déjà n’est plus compté
  if (doit && affiche) return; // déjà à l’écran : pas de nouvelle animation
  if (!doit) { if (affiche) retirerFeuille(affiche); return; } // il remonte, comme les autres volets
  zone.insertAdjacentHTML('afterbegin', `
  <section class="feuille feuille-avantage" role="region" aria-labelledby="titre-avantage-prix">
    <div class="avantage-texte">
      <h2 id="titre-avantage-prix">${esc(info.titre)}</h2>
      ${info.texte.map((paragraphe) => `<p>${esc(paragraphe)}</p>`).join('')}
      <div class="avantage-actions"><button class="btn" type="button" data-action="avantage-compris">J’ai compris</button></div>
    </div>
    <button class="volet-fermer" type="button" data-action="avantage-fermer" aria-label="Fermer l’information">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
    </button>
  </section>`);
}

async function vueOffres() {
  const items = await etat.api.lister('offres');
  const site = blocSiteOffres(!items.length);
  if (!items.length) return site || '<p class="muet">Aucune offre pour le moment.</p>';
  const images = await Promise.all(items.map((o) => etat.api.urlMedia(o.media_path)));
  return site + items.map((o, i) => {
    const lien = /^https?:\/\//i.test(o.url || '') ? o.url : '';
    return `
    <article class="carte">
      ${o.media_path ? `<img class="carte-photo" data-chemin="${esc(o.media_path)}"${images[i] ? ` src="${esc(images[i])}"` : ''} alt="">` : ''}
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
    <label>Photo ou fichier (facultatif, 50 Mo au maximum) <input name="image" type="file"></label>
    ${a.media_path ? '<p class="meta">Un fichier est déjà joint. En choisir un autre le remplacera.</p>' : ''}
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
    <label>Image (facultatif) <input name="image" type="file"></label>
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
// Tout membre pose une question et retrouve ses réponses dans « Mes demandes ».
async function vueQuestions() {
  const mes = await etat.api.mesDemandes();
  const liens = await Promise.all(mes.map(urlPieceDe));
  return `
    <section class="bloc">
      <h2>Demander un conseil</h2>
      <p class="meta">Votre demande est lue seulement par les personnes désignées pour la recevoir. La réponse vous est envoyée à vous seul, et apparaît dans « Mes demandes ».</p>
      ${formQuestion()}
    </section>
    <section class="bloc">
      <h2>Mes demandes</h2>
      <div id="zone-mes-questions">${listeMesQuestions(mes, liens)}</div>
    </section>`;
}

// La liste de « Mes demandes » : une carte par question, ou une phrase s’il n’y en a pas.
const listeMesQuestions = (mes, liens) => mes.map((q, i) => carteMaQuestion(q, liens[i])).join('')
  || '<p class="muet">Vous n’avez pas encore fait de demande.</p>';

// Après la suppression d’une question, seule la liste est redessinée : ce qui est tapé dans le formulaire reste en place.
async function rafraichirMesQuestions(message) {
  const zone = document.getElementById('zone-mes-questions');
  if (!zone) return;
  const mes = await etat.api.mesDemandes();
  const liens = await Promise.all(mes.map(urlPieceDe));
  zone.innerHTML = (message ? `<p class="succes">${esc(message)}</p>` : '') + listeMesQuestions(mes, liens);
  reessayerPhotos(zone); // la liste redessinée garde la même reprise des photos que l'affichage de l'onglet
  await rafraichirAvis();
}

// Adresse temporaire d'une pièce jointe, pour l'afficher ou l'ouvrir. Vide si elle n'est pas disponible.
const urlPieceDe = (q) => (q.piece_jointe ? etat.api.urlPiece(q.piece_jointe).catch(() => '') : '');

// Pièce jointe d'une question : une photo s'affiche, un PDF s'ouvre dans un nouvel onglet. Sans adresse encore obtenue, la pièce
// garde sa place : reessayerPhotos demande l'adresse à nouveau, comme pour les publications.
function blocPiece(q, url) {
  if (!q.piece_jointe) return '';
  const repere = `data-chemin="${esc(q.piece_jointe)}" data-piece`;
  const lien = url ? ` href="${esc(url)}"` : '';
  if (q.piece_type === 'application/pdf') {
    return `<p><a class="btn petit secondaire" ${repere}${lien} target="_blank" rel="noopener noreferrer">Ouvrir le PDF joint</a></p>`;
  }
  return `
    <div class="piece-jointe">
      <a class="piece" ${repere}${lien} target="_blank" rel="noopener noreferrer"><img ${repere}${url ? ` src="${esc(url)}"` : ''} alt="Photo jointe à la demande"></a>
      <a ${repere}${lien} target="_blank" rel="noopener noreferrer">Ouvrir la photo en grand</a>
    </div>`;
}

// Mes questions : chaque question forme un bloc. Son état est en tête de carte, en couleur forte : en attente, répondue,
// ou traitée sans réponse écrite. La réponse apparaît dans un bloc bleu, distinct de la question.
const ICONE_EN_ATTENTE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const ICONE_REPONDUE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8 12.5l2.7 2.7L16 9.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function carteMaQuestion(q, url) {
  let statut;
  if (q.reponse) statut = `<p class="question-statut repondue">${ICONE_REPONDUE}Répondue</p>`;
  else if (q.traitee) statut = '<p class="question-statut traitee">Traitée par la personne désignée, sans réponse écrite</p>';
  else statut = `<p class="question-statut attente">${ICONE_EN_ATTENTE}En attente de réponse</p>`;
  const suite = q.reponse ? blocReponseAuteur(q.reponse, estNouvelle(q.reponse.cree_le, etat.vuAvant.reponses)) : '';
  return `
    <article class="carte question-carte">
      ${statut}
      <div class="question">
        <p class="sujet-question">${esc(SUJETS[q.sujet] ?? q.sujet)} · ${esc(dateHeure(q.cree_le))}</p>
        <p class="texte">${paragraphe(q.question)}</p>
        ${blocPiece(q, url)}
      </div>
      ${suite}
      <div class="actions question-actions">
        ${q.reponse ? '<p class="meta">La réponse reçue part avec la demande.</p>' : ''}
        <button class="btn bouton-supprimer" data-action="supprimer-ma-question" data-id="${esc(q.id)}">Supprimer la demande</button>
      </div>
    </article>`;
}

// La réponse, dans « Mes demandes » : un bloc bleu avec le nom de la personne qui a répondu, puis la date.
// « Nouvelle » signale une réponse arrivée depuis la dernière visite.
const blocReponseAuteur = (r, nouvelle = false) => `
  <div class="reponse reponse-auteur">
    <p class="titre-reponse">Réponse de ${esc(r.repondant)}${nouvelle ? '<span class="nouveau">Nouvelle</span>' : ''}</p>
    <p class="date-reponse">${esc(dateHeure(r.cree_le))}</p>
    <p class="texte">${paragraphe(r.texte)}</p>
  </div>`;

// Une réponse affichée : seulement à son auteur et à la personne qui a répondu. Elle se distingue de la question
// par sa couleur, son filet bleu et son titre ; « Nouvelle » signale une réponse arrivée depuis la dernière visite.
const blocReponse = (r, titre, nouvelle = false) => `
  <div class="reponse">
    <p class="etiquette">${esc(titre)} · ${esc(dateHeure(r.cree_le))}${nouvelle ? '<span class="nouveau">Nouvelle</span>' : ''}</p>
    <p class="texte">${paragraphe(r.texte)}</p>
  </div>`;

// Boîte de réception (ouverte par l'enveloppe) : les questions reçues, avec la réponse à écrire.
async function vueReception() {
  if (!(await etat.api.estDestinataire())) {
    return '<p class="muet">Cette boîte est réservée aux personnes désignées pour recevoir les demandes.</p>';
  }
  const recues = await etat.api.recues();
  const liens = await Promise.all(recues.map(urlPieceDe));
  return `
    <section class="bloc">
      <h2>Demandes reçues</h2>
      <p class="meta">Votre réponse est envoyée seulement à la personne qui a posé la demande. Une demande ne reçoit qu’une seule réponse ; les autres personnes désignées voient seulement qu’elle a été répondue.</p>
      ${recues.map((q, i) => carteRecue(q, liens[i])).join('') || '<p class="muet">Aucune demande reçue pour le moment.</p>'}
    </section>`;
}

// Boîte de réception : la question d'un bloc, puis sa réponse (écrite ou déjà envoyée) dans un bloc séparé.
function carteRecue(q, url) {
  const nouvelle = !q.traitee && estNouvelle(q.cree_le, etat.vuAvant.questions);
  const ouverte = !q.reponse && !q.repondue;
  let suite;
  if (q.reponse) suite = blocReponse(q.reponse, 'Votre réponse');
  else if (q.repondue) suite = '<p class="reponse-prise">Répondue par une autre personne désignée.</p>';
  else suite = formReponse(q);
  return `
    <article class="carte question-carte">
      <div class="question">
        <p class="etiquette"><strong>De : ${esc(q.auteur)}</strong> · ${esc(SUJETS[q.sujet] ?? q.sujet)} · ${esc(dateHeure(q.cree_le))}
          ${q.traitee ? '<span class="pastille-ok">Traitée</span>' : '<span class="badge">Non traitée</span>'}${nouvelle ? ' <span class="nouveau">Nouvelle</span>' : ''}</p>
        <p class="texte">${paragraphe(q.question)}</p>
        ${blocPiece(q, url)}
        ${blocDisponibilites(q, ouverte)}
      </div>
      ${suite}
      <div class="actions question-actions">
        <button class="btn petit secondaire" data-action="basculer-demande" data-id="${esc(q.id)}" data-val="${q.traitee ? '0' : '1'}">${q.traitee ? 'Rouvrir' : 'Marquer comme traitée'}</button>
        <button class="btn petit danger" data-action="supprimer-demande" data-id="${esc(q.id)}">Supprimer</button>
      </div>
    </article>`;
}

// Le jour, puis l’heure « à 9 h 00 » : l’heure ne se coupe jamais en deux lignes.
const libelleCreneau = (ligne) => {
  const m = /^(.*) (à \d{1,2} h \d{2})$/.exec(ligne);
  return m ? `${esc(m[1])} <span class="heure">${esc(m[2])}</span>` : esc(ligne);
};
// Icônes des champs Jour et Heure : un calendrier, une horloge (traits, couleur donnée par le CSS).
const ICONE_CALENDRIER = '<svg class="icone" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
const ICONE_HORLOGE = '<svg class="icone" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
const ICONE_LOUPE = '<svg class="icone" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 20 20"/></svg>';

// Réponse écrite. Quand la personne a proposé des rendez-vous, le choix (confirmer l’un d’eux, ou en proposer un autre)
// part dans le même envoi que le texte, le rendez-vous en premier.
function formReponse(q) {
  const { creneaux } = creneauxDe(q);
  const rendezVous = creneaux.length ? `
    <fieldset class="rendez-vous">
      <legend>Rendez-vous proposés</legend>
      ${creneaux.map((c) => `
      <label class="choix-rdv">
        <input type="radio" name="creneau" value="${esc(c)}">
        <span>${libelleCreneau(c)}</span>
      </label>`).join('')}
      <details class="modifier-rdv">
        <summary>Aucun ne vous convient ? Proposez une autre date et heure</summary>
        <div class="champs-rdv">
          <label class="champ">
            <span class="champ-nom">Jour</span>
            <span class="saisie">${ICONE_CALENDRIER}<input type="date" name="jour" min="${aujourdhuiIso()}"></span>
          </label>
          <label class="champ">
            <span class="champ-nom">Heure</span>
            <span class="saisie">${ICONE_HORLOGE}<input type="time" name="heure"></span>
          </label>
        </div>
      </details>
    </fieldset>` : '';
  return `
  <form class="formulaire reponse-formulaire" data-form="repondre" data-id="${esc(q.id)}">
    ${rendezVous}
    <label>${creneaux.length ? `Votre réponse à ${esc(q.auteur)} (facultative si vous choisissez un rendez-vous)` : `Votre réponse à ${esc(q.auteur)}`}
      <textarea name="texte" maxlength="2000"></textarea>
    </label>
    <p class="meta">Elle est envoyée seulement à ${esc(q.auteur)}. ${creneaux.length ? 'Le rendez-vous et votre réponse partent ensemble, le rendez-vous en premier. ' : ''}Une fois envoyée, elle ne peut plus être modifiée.</p>
    <button class="btn" type="submit">Envoyer la réponse</button>
    <p class="message" role="alert"></p>
  </form>`;
}

// Une ligne « lundi 21 décembre 2026 à 9 h 00 » du texte de disponibilités est un rendez-vous proposé.
const CRENEAU_PROPOSE = /\d{4} à \d{1,2} h \d{2}$/;

// Sépare le texte de disponibilités : les rendez-vous proposés, et les autres lignes (préférences, précisions).
function creneauxDe(q) {
  const lignes = String(q.disponibilites ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  return {
    creneaux: lignes.filter((l) => CRENEAU_PROPOSE.test(l)),
    autres: lignes.filter((l) => !CRENEAU_PROPOSE.test(l)),
  };
}

// Disponibilités indiquées, en texte simple. Demande ouverte : les rendez-vous se choisissent dans le formulaire, donc ils ne sont pas répétés ici.
function blocDisponibilites(q, ouverte) {
  const { creneaux, autres } = creneauxDe(q);
  const lignes = ouverte ? autres : [...creneaux, ...autres];
  if (!lignes.length) return '';
  return `
    <div class="disponibilites">
      <p class="disponibilites-titre">${creneaux.length && !ouverte ? 'Rendez-vous proposés' : 'Disponibilités indiquées'}</p>
      ${lignes.map((l) => `<p class="disponibilites-ligne">${esc(l)}</p>`).join('')}
    </div>`;
}

// Date et heure d’une ligne « jeudi 10 décembre 2026 à 9 h 00 », pour refuser un rendez-vous déjà passé.
function quandDuCreneau(ligne) {
  const m = /(\d{1,2}) (\S+) (\d{4}) à (\d{1,2}) h (\d{2})$/.exec(ligne);
  const mois = m ? MOIS_ANNEE.indexOf(m[2]) : -1;
  return mois < 0 ? null : new Date(Number(m[3]), mois, Number(m[1]), Number(m[4]), Number(m[5]));
}

// Un seul envoi : le rendez-vous (confirmé ou modifié) en premier, puis le texte de la réponse.
function composerReponse(fd, avecRendezVous) {
  const choisi = String(fd.get('creneau') ?? '');
  const jour = String(fd.get('jour') ?? '');
  const heure = String(fd.get('heure') ?? '');
  const reponse = texte(fd.get('texte'));
  const modifie = jour !== '' || heure !== '';
  if (choisi && modifie) throw new Error('Choisissez soit un rendez-vous proposé, soit une autre date et heure, pas les deux.');
  let rendezVous = '';
  if (choisi) {
    const quand = quandDuCreneau(choisi);
    if (quand && quand < new Date()) throw new Error('Ce rendez-vous est déjà passé : proposez une autre date et heure.');
    rendezVous = `Rendez-vous confirmé : ${choisi}.`;
  } else if (modifie) {
    if (!jour || !heure) throw new Error('Indiquez le jour et l’heure du rendez-vous modifié.');
    const quand = new Date(`${jour}T${heure}`);
    if (Number.isNaN(quand.getTime())) throw new Error('Le jour ou l’heure n’est pas valable.');
    if (quand < new Date()) throw new Error('Le rendez-vous modifié doit être à venir.');
    rendezVous = `Rendez-vous modifié : ${libelleJour(jour)} à ${libelleHeure(heure)}.`;
  }
  if (!rendezVous && !reponse) {
    throw new Error(avecRendezVous ? 'Choisissez un rendez-vous ou écrivez votre réponse.' : 'Écrivez votre réponse.');
  }
  const message = [rendezVous, reponse].filter(Boolean).join('\n\n');
  if ([...message].length > 2000) throw new Error('Votre réponse dépasse 2000 caractères.');
  return message;
}

function formQuestion() {
  const sujets = Object.entries(SUJETS).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  return `
  <form class="formulaire" data-form="question">
    <label>Sujet <select name="sujet">${sujets}</select></label>
    <label>Votre demande
      <textarea name="question" maxlength="2000" required></textarea>
    </label>
    <fieldset class="dispo">
      <legend>Vos disponibilités pour un échange (facultatif)</legend>
      <div id="zone-dispo" class="dispo-zone">${dispoHtml()}</div>
    </fieldset>
    <label>Photo ou PDF (facultatif, 50 Mo au maximum)
      <input name="piece" type="file" accept="image/*,application/pdf">
    </label>
    <p class="meta">Par exemple une fiche de paie. Le fichier est visible seulement de vous et des personnes désignées pour recevoir les demandes.</p>
    <button class="btn" type="submit">Envoyer</button>
    <p class="message" role="alert"></p>
  </form>`;
}

// ---------- disponibilités : un petit calendrier, une heure par jour ----------
// Le texte envoyé tient dans les 300 caractères de la base (0002) : huit jours au plus, une ligne par jour.
const DISPO_MAX = 8;
const DISPO_HEURE_DEFAUT = '09:00';
const JOURS_SEMAINE = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS_ANNEE = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
// Heures proposées : de 8 h 00 à 18 h 30, toutes les demi-heures.
const HEURES_DISPO = Array.from({ length: 22 }, (_, i) => {
  const minutes = 8 * 60 + i * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${minutes % 60 ? '30' : '00'}`;
});
const libelleHeure = (hhmm) => {
  const [heure, minute] = hhmm.split(':');
  return `${Number(heure)} h ${minute}`;
};
// Dates au format « AAAA-MM-JJ », calculées en heure locale : pas de décalage d’un jour selon le fuseau. Mois de 1 à 12.
const dateIso = (annee, mois, jour) => `${annee}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
const aujourdhuiIso = () => {
  const d = new Date();
  return dateIso(d.getFullYear(), d.getMonth() + 1, d.getDate());
};
const libelleJour = (iso) => {
  const [annee, mois, jour] = iso.split('-').map(Number);
  return `${JOURS_SEMAINE[new Date(annee, mois - 1, jour).getDay()]} ${jour} ${MOIS_ANNEE[mois - 1]} ${annee}`;
};
const capitale = (mot) => mot.charAt(0).toUpperCase() + mot.slice(1);
// Le choix en cours, gardé jusqu’à l’envoi de la question : les jours touchés et l’heure proposée pour les prochains.
function dispoEtat() {
  if (!etat.dispo) etat.dispo = { mois: aujourdhuiIso().slice(0, 7), heure: DISPO_HEURE_DEFAUT, creneaux: [] };
  return etat.dispo;
}
const creneauxTries = () => [...dispoEtat().creneaux].sort((a, b) => (a.jour < b.jour ? -1 : 1));
const optionsHeures = (choisie) => HEURES_DISPO
  .map((h) => `<option value="${h}"${h === choisie ? ' selected' : ''}>${libelleHeure(h)}</option>`).join('');

// Le petit calendrier et la liste des jours choisis.
function dispoHtml() {
  const e = dispoEtat();
  const [annee, mois] = e.mois.split('-').map(Number);
  const aujourdhui = aujourdhuiIso();
  const choisis = new Set(e.creneaux.map((c) => c.jour));
  const complet = e.creneaux.length >= DISPO_MAX;
  const decalage = (new Date(annee, mois - 1, 1).getDay() + 6) % 7; // la semaine commence le lundi
  const nombre = new Date(annee, mois, 0).getDate();
  let cases = '<span class="cal-vide" aria-hidden="true"></span>'.repeat(decalage);
  for (let jour = 1; jour <= nombre; jour++) {
    const iso = dateIso(annee, mois, jour);
    const choisi = choisis.has(iso);
    const desactive = iso < aujourdhui || (complet && !choisi);
    cases += `<button type="button" class="cal-jour${iso === aujourdhui ? ' aujourdhui' : ''}" data-action="dispo-jour" data-val="${iso}" aria-pressed="${choisi}" aria-label="${libelleJour(iso)}"${desactive ? ' disabled' : ''}>${jour}</button>`;
  }
  const creneaux = creneauxTries();
  const n = creneaux.length;
  return `
    <p class="meta">Touchez les jours où vous êtes disponible. Chaque jour reçoit l’heure indiquée ci-dessous, que vous pouvez changer dans la liste.</p>
    <div class="cal">
      <div class="cal-entete">
        <button type="button" class="cal-nav" data-action="dispo-mois" data-val="-1" aria-label="Mois précédent"${e.mois <= aujourdhui.slice(0, 7) ? ' disabled' : ''}>‹</button>
        <p aria-live="polite">${capitale(MOIS_ANNEE[mois - 1])} ${annee}</p>
        <button type="button" class="cal-nav" data-action="dispo-mois" data-val="1" aria-label="Mois suivant">›</button>
      </div>
      <div class="cal-grille">
        ${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((l) => `<span class="cal-titre" aria-hidden="true">${l}</span>`).join('')}
        ${cases}
      </div>
    </div>
    <label>Heure pour les jours que vous touchez
      <select data-dispo="heure-defaut">${optionsHeures(e.heure)}</select>
    </label>
    <div class="dispo-liste">
      ${n ? `
        <p class="meta">Jours choisis : ${n} sur ${DISPO_MAX} possibles${complet ? '. Retirez-en un pour en choisir un autre.' : '.'}</p>
        <ul>
          ${creneaux.map((c) => `
          <li>
            <span class="dispo-jour">${libelleJour(c.jour)}</span>
            <select data-dispo="heure" data-id="${c.jour}" aria-label="Heure du ${libelleJour(c.jour)}">${optionsHeures(c.heure)}</select>
            <button type="button" class="btn petit secondaire" data-action="dispo-retirer" data-id="${c.jour}">Retirer</button>
          </li>`).join('')}
        </ul>`
        : '<p class="meta">Aucun jour choisi pour l’instant.</p>'}
    </div>`;
}

// Redessine seulement le calendrier : le texte de la question reste en place. « cible » : le bouton à remettre au point, pour le clavier.
function redessinerDispo(cible) {
  const zone = document.getElementById('zone-dispo');
  if (!zone) return;
  zone.innerHTML = dispoHtml();
  if (cible) zone.querySelector(cible)?.focus();
}

// Le texte envoyé : une ligne par jour, par exemple « mardi 15 décembre 2026 à 14 h 00 ».
const texteDisponibilites = () => creneauxTries()
  .map((c) => `${libelleJour(c.jour)} à ${libelleHeure(c.heure)}`)
  .join('\n');

// ---------- personnes (administrateurs) ----------
async function vueMembres() {
  etat.membres = await etat.api.membres();
  const roles = Object.entries(ROLES).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  const sansCompte = etat.membres.filter((m) => !m.inscrit).length;
  return `
  <section class="bloc">
    <h2>QR code d’inscription</h2>
    <p class="meta">Ce QR code est le même pour tout le monde. Il ouvre la création de compte : nom, prénom, code personnel. Pour une personne qui n’a pas encore créé son compte, envoyez-lui ce lien ou faites-lui scanner ce code.</p>
    <div class="qr-personnes">${qrInscription(lienInscription())}</div>
    <div class="actions">
      ${typeof navigator.share === 'function' ? '<button class="btn" data-action="partager-lien">Envoyer le lien</button>' : ''}
      <button class="btn secondaire" data-action="copier-lien">Copier le lien</button>
      <button class="btn secondaire" data-action="ouvrir-affiche">Afficher en grand</button>
    </div>
    <p id="message-lien" class="message" role="status"></p>
    <p class="adresse">${esc(lienInscription())}</p>
  </section>
  <section class="bloc">
    <h2>Ajouter une personne</h2>
    <form class="formulaire" data-form="ajouter-une-personne">
      <label>Nom <input name="nom" required autocapitalize="words"></label>
      <label>Prénom <input name="prenom" required autocapitalize="words"></label>
      <label>Rôle <select name="role">${roles}</select></label>
      <button class="btn" type="submit">Ajouter à la liste</button>
      <p class="message" role="alert"></p>
    </form>
    <p class="meta">Dès qu’elle a créé son compte, la liste indique « Créé&nbsp;».</p>
  </section>
  <section class="bloc">
    <details class="repliable" data-cle="ajout-multiple" ${etat.ouvertes.has('ajout-multiple') ? 'open' : ''}>
      <summary>Ajouter plusieurs personnes d’un coup</summary>
      <div class="repliable-contenu">
        <p class="meta">Sert à charger plusieurs personnes en une seule fois : la liste du personnel au départ, ou un groupe (arrivées, intérimaires, CDD). Une personne par ligne, au format NOM;Prénom. 100 personnes au maximum par envoi. Une personne déjà sur la liste n’est pas ajoutée une seconde fois.</p>
        <form class="formulaire" data-form="ajouter-personnes">
          <label>Une personne par ligne, au format NOM;Prénom
            <textarea name="liste" rows="6" required></textarea>
          </label>
          <label>Rôle <select name="role">${roles}</select></label>
          <button class="btn" type="submit">Ajouter à la liste</button>
          <p class="message" role="alert"></p>
        </form>
      </div>
    </details>
  </section>
  <section class="bloc">
    <h2>Salariés (${etat.membres.length})</h2>
    <p class="meta">${sansCompte} personne(s) n’ont pas encore créé leur compte. Ouvrez une ligne pour voir les actions sur la personne, dont la désignation pour recevoir les demandes du personnel. Un administrateur ne lit ces demandes que s’il est lui-même désigné.</p>
    <input class="recherche" type="search" data-input="filtre" value="${esc(etat.filtre)}" placeholder="Nom, prénom, rôle ou statut" aria-label="Rechercher dans les personnes" autocomplete="off">
    <div id="liste-membres">${listePersonnes()}</div>
  </section>`;
}

// Liste des personnes : une ligne par personne, qui s’ouvre pour afficher ses actions.
// La recherche porte sur le nom, le prénom, le rôle et le statut, sans accents ni majuscules, dans l’ordre qu’on veut.
function listePersonnes() {
  const mots = sansAccent(etat.filtre).split(/\s+/).filter(Boolean);
  const trouvees = etat.membres.filter((m) => {
    const cible = sansAccent(`${m.nom} ${m.prenom} ${ROLES[m.role] ?? ''} ${STATUTS[m.statut_personnel] ?? ''}`);
    return mots.every((mot) => cible.includes(mot));
  });
  if (!trouvees.length) return '<p class="muet">Aucune personne trouvée.</p>';
  const resultats = mots.length
    ? `<p class="meta">${trouvees.length} résultat${trouvees.length > 1 ? 's' : ''} sur ${etat.membres.length}</p>`
    : '';
  return `${resultats}<ul class="liste-personnes">${trouvees.map((m) => ligneDePersonne(m)).join('')}</ul>`;
}

function ligneDePersonne(m) {
  const soi = m.id === etat.membre.id;
  const cle = `personne:${m.id}`;
  const roles = Object.entries(ROLES)
    .map(([v, l]) => `<option value="${v}" ${m.role === v ? 'selected' : ''}>${esc(l)}</option>`)
    .join('');
  return `
  <li class="personne">
    <details data-cle="${esc(cle)}" ${etat.ouvertes.has(cle) ? 'open' : ''}>
      <summary>
        <span class="identite">
          <span class="nom-complet"><strong>${esc(m.nom)}</strong> ${esc(m.prenom)}</span>
          <span class="meta">${esc([ROLES[m.role], STATUTS[m.statut_personnel]].filter(Boolean).join(' · '))}</span>
        </span>
        <span class="etats">
          ${m.inscrit ? '<span class="pastille-ok etat-compte">Créé</span>' : '<span class="badge etat-compte">Pas encore créé</span>'}
          ${m.actif ? '' : '<span class="badge neutre">Désactivé</span>'}
        </span>
      </summary>
      <div class="details-personne">
        <label class="champ-ligne">Rôle
          <select data-change="role" data-id="${esc(m.id)}" ${soi ? 'disabled' : ''}>${roles}</select>
        </label>
        <label class="champ-ligne">Statut
          <select data-change="statut" data-id="${esc(m.id)}">${optionsStatuts(m.statut_personnel, 'Non renseigné', [], statutsPrisPar(m, etat.membres))}</select>
        </label>
        <label class="case-ligne">
          <input type="checkbox" data-change="destinataire" data-id="${esc(m.id)}" ${m.destinataire ? 'checked' : ''} ${m.inscrit ? '' : 'disabled'}>
          Reçoit les demandes du personnel
        </label>
        ${m.inscrit ? '' : '<p class="meta">Désignable une fois le compte créé.</p>'}
        <div class="actions">
          ${m.inscrit ? `<button class="btn petit secondaire" data-action="reinitialiser" data-id="${esc(m.id)}" ${soi ? 'disabled' : ''}>Réinitialiser le compte</button>` : ''}
          <button class="btn petit secondaire" data-action="statut" data-id="${esc(m.id)}" data-val="${m.actif ? '0' : '1'}" ${soi ? 'disabled' : ''}>${m.actif ? 'Désactiver' : 'Réactiver'}</button>
          <button class="btn petit danger" data-action="supprimer-membre" data-id="${esc(m.id)}" ${soi ? 'disabled' : ''}>Supprimer</button>
        </div>
      </div>
    </details>
  </li>`;
}

// ---------- affiche d'inscription (QR code) ----------
// Le QR code ouvre l'application sur l'écran de création de compte. Il ne contient aucun secret.
const lienInscription = () => `${location.origin}${location.pathname}#inscription`;

function vueAffiche() {
  const lien = lienInscription();
  return `
  ${enteteEcran()}
  <section class="affiche">
    <div class="actions no-print">
      <button class="btn" data-action="imprimer">Imprimer</button>
      <button class="btn secondaire" data-action="fermer-affiche">Retour</button>
    </div>
    <h2>Créez votre compte</h2>
    <div class="qr-affiche">${qrInscription(lien)}</div>
    <ol>
      <li>Scannez ce code avec l’appareil photo de votre téléphone.</li>
      <li>Indiquez votre nom et votre prénom.</li>
      <li>Choisissez votre code personnel à 6 chiffres.</li>
    </ol>
    <p>Vous devez figurer sur la liste du personnel. Un seul compte par personne.</p>
    <p class="adresse">${esc(lien)}</p>
  </section>`;
}

async function ajouterUneDepuisFormulaire(fd) {
  const nom = texte(fd.get('nom'));
  const prenom = texte(fd.get('prenom'));
  const role = String(fd.get('role') || 'salarie');
  if (!nom || !prenom) throw new Error('Indiquez le nom et le prénom.');
  if (!identifiantDe(nom, prenom)) throw new Error('Nom ou prénom non reconnu.');
  if (!ROLES[role]) throw new Error('Rôle inconnu.');
  const { ajoutes } = await etat.api.ajouter([{ nom, prenom }], role);
  if (!ajoutes) throw new Error('Cette personne est déjà sur la liste.');
  flash(`Ajout fait : ${prenom} ${nom}. Son compte se crée avec le QR code de cette page.`);
  await afficherOnglet();
}

// QR code généré dans le navigateur : aucun service externe n'est sollicité.
function qrInscription(lien) {
  const qr = qrcode(0, 'M');
  qr.addData(lien);
  qr.make();
  return qr.createSvgTag({ cellSize: 8, scalable: true, alt: 'QR code pour créer son compte' });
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
    const { fichier, photo } = await preparerFichierPublication(image, table);
    objet.media_path = await etat.api.media(fichier, table, photo);
  }

  const idLigne = await etat.api.enregistrer(table, objet);
  // Un article publié prévient le personnel sur son téléphone. Le serveur n’envoie qu’une fois par article.
  if (table === 'actualites' && objet.publie && idLigne) void alerterSansBloquer('article', idLigne);
  etat.edition = null;
  flash(objet.publie ? 'Enregistré et publié.' : 'Enregistré en brouillon.');
  await afficherOnglet();
}

async function ajouterDepuisFormulaire(fd) {
  const lignes = String(fd.get('liste') ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lignes.length) throw new Error('Saisissez au moins une personne.');
  if (lignes.length > 100) throw new Error('100 personnes au maximum par envoi.');
  const role = String(fd.get('role') || 'salarie');
  if (!ROLES[role]) throw new Error('Rôle inconnu.');
  const personnes = lignes.map((ligneTexte, i) => {
    const [nom = '', prenom = ''] = ligneTexte.split(';').map((x) => x.trim());
    if (!nom || !prenom) throw new Error(`Ligne ${i + 1} : écrivez NOM;Prénom.`);
    if (!identifiantDe(nom, prenom)) throw new Error(`Ligne ${i + 1} : nom ou prénom non reconnu.`);
    return { nom, prenom };
  });
  const { ajoutes, existants } = await etat.api.ajouter(personnes, role);
  const details = existants.length ? ` Déjà sur la liste, non ajoutées : ${existants.join(', ')}.` : '';
  const suite = ajoutes ? ' Elles créent leur compte avec le QR code affiché au travail.' : '';
  flash(`${ajoutes} personne(s) ajoutée(s) à la liste.${suite}${details}`, ajoutes ? 'succes' : 'erreur');
  if (ajoutes) etat.ouvertes.delete('ajout-multiple');
  await afficherOnglet();
}

async function traiter(form) {
  const type = form.dataset.form;
  const fd = new FormData(form);

  if (type === 'connexion') {
    const code = lireCodePersonnel(fd);
    preferenceRester(fd.has('rester'));
    etat.membre = await etat.api.connexion(texte(fd.get('nom')), texte(fd.get('prenom')), code);
    etat.ecran = 'connexion';
    return rendre();
  }
  if (type === 'inscription') {
    const nom = texte(fd.get('nom'));
    const prenom = texte(fd.get('prenom'));
    if (!nom || !prenom) throw new Error('Indiquez votre nom et votre prénom.');
    const statut = String(fd.get('statut') ?? '');
    if (!estStatut(statut) || STATUTS_ATTRIBUES_PAR_ADMIN.includes(statut)) throw new Error(MSG_STATUT);
    const code = lireCodePersonnel(fd);
    if (code !== String(fd.get('confirmation') ?? '').trim()) throw new Error('Les deux codes ne correspondent pas.');
    preferenceRester(true); // après la création, la personne reste connectée sur ce téléphone, comme auparavant
    etat.membre = await etat.api.inscrire(nom, prenom, code, statut);
    etat.ecran = 'connexion';
    flash('Votre compte est créé. Vous êtes connecté.');
    return rendre();
  }
  if (type === 'actualite') return enregistrerContenu(fd, 'actualites');
  if (type === 'offre') return enregistrerContenu(fd, 'offres');
  if (type === 'ajouter-une-personne') return ajouterUneDepuisFormulaire(fd);
  if (type === 'ajouter-personnes') return ajouterDepuisFormulaire(fd);
  if (type === 'conge') return envoyerCongeDepuisFormulaire(fd);
  if (type === 'fermer-periode') return fermerPeriodeDepuisFormulaire(fd);
  if (type === 'creer-reunion') return creerReunionDepuisFormulaire(fd);
  if (type === 'repondre-reunion') return repondreReunionDepuisFormulaire(fd, form.dataset.id);
  if (type === 'repondre') {
    const message = composerReponse(fd, form.querySelector('input[name="creneau"]') !== null);
    try {
      await etat.api.repondre(form.dataset.id, message);
    } catch (e) {
      // Une autre personne désignée a répondu entre-temps : on affiche la situation à jour, sans garder le formulaire.
      if (e.message !== MSG_DEJA_REPONDU) throw e;
      flash('Une autre personne désignée a déjà répondu à cette demande.', 'erreur');
      return rendre();
    }
    void alerterSansBloquer('reponse_conseil', form.dataset.id);
    flash('Réponse envoyée. Seule la personne qui a posé la demande la voit.');
    return rendre();
  }
  if (type === 'question') {
    const question = texte(fd.get('question'));
    const disponibilites = texteDisponibilites();
    const sujet = String(fd.get('sujet') ?? '');
    if (!question) throw new Error('Écrivez votre demande.');
    if ([...question].length > 2000) throw new Error('Votre demande dépasse 2000 caractères.');
    if ([...disponibilites].length > 300) throw new Error('Les disponibilités dépassent 300 caractères.');
    if (!SUJETS[sujet]) throw new Error('Choisissez un sujet.');
    // Un jour choisi avant minuit, resté dans la liste : on demande de le retirer plutôt que d’envoyer une date passée.
    if (dispoEtat().creneaux.some((c) => c.jour < aujourdhuiIso())) throw new Error('Un des jours choisis est passé : retirez-le de la liste.');
    const piece = await preparerPiece(fd.get('piece'));
    const idDemande = await etat.api.envoyerDemande({ sujet, question, disponibilites }, piece);
    if (idDemande) void alerterSansBloquer('demande_conseil', idDemande); // les personnes désignées sont prévenues, sans contenu
    etat.dispo = null; // le calendrier repart vide pour la question suivante
    flash('Votre demande est envoyée. Les personnes désignées la liront.');
    await afficherOnglet();
  }
}

// ---------- réunions (statut Directeur) ----------
// La personne au statut Directeur organise une réunion : jour, heures, objet, lieu, ordre du jour et personnes convoquées.
// Les personnes convoquées la voient, confirment leur présence ou leur absence (motif obligatoire en cas d’absence),
// et la lecture de la convocation est notée : l’organisateur la voit dans le suivi. La base refait les contrôles (migration 0018).
// Pour les autres, l’onglet n’apparaît que s’il y a une réunion à venir qui les concerne.
const estDirecteur = () => etat.membre?.statut_personnel === 'directeur';
const peutVoirReunions = (avis) => estDirecteur() || (avis?.reunionsAVenir ?? 0) > 0;
// Ce que montre l’écran : mois affiché, jour choisi, formulaire ouvert ou non, réponse en cours de modification, réunions chargées, personnes proposées.
const reunionEtat = () => (etat.reunion ??= { mois: aujourdhuiIso().slice(0, 7), jour: '', formulaire: false, reponseOuverte: null, toutes: [], personnel: [] });
const decalerMoisReunion = (mois, n) => {
  const [annee, numero] = mois.split('-').map(Number);
  const suivant = new Date(annee, numero - 1 + n, 1);
  return `${suivant.getFullYear()}-${String(suivant.getMonth() + 1).padStart(2, '0')}`;
};
const fonctionDe = (p) => STATUTS[p.statut_personnel] ?? 'Fonction non renseignée';
// « 3 résultats sur 12 » pendant une recherche, « 12 personnes » sinon.
const libelleCompteReunion = (visibles, total, recherche) => (recherche
  ? `${visibles} résultat${visibles > 1 ? 's' : ''} sur ${total}`
  : `${total} personne${total > 1 ? 's' : ''}`);
// En-tête de la liste des personnes choisies.
const enteteChoixReunion = (n) => (n
  ? `${n} personne${n > 1 ? 's' : ''} convoquée${n > 1 ? 's' : ''} :`
  : 'Aucune personne convoquée pour l’instant.');

// Calendrier du mois : un point sous les jours qui ont une réunion. Seul le directeur touche un jour, pour créer une réunion.
function calendrierReunions(reunions, mois, choisi) {
  const [annee, numero] = mois.split('-').map(Number);
  const aujourdhui = aujourdhuiIso();
  const jours = new Set(reunions.map((r) => Reunions.cleJour(r.debut)));
  const cases = Conges.grilleMois(annee, numero).map((k) => {
    if (!k) return '<span aria-hidden="true"></span>';
    const avecReunion = jours.has(k);
    const classes = `cal-jour${k === aujourdhui ? ' aujourdhui' : ''}`;
    const point = avecReunion ? '<span class="point-reunion" aria-hidden="true"></span>' : '';
    if (!estDirecteur()) return `<span class="${classes}">${Number(k.slice(8, 10))}${point}</span>`;
    const libelle = Conges.libelleDates({ debut: k }) + (avecReunion ? ', réunion prévue' : '');
    return `<button type="button" class="${classes}" data-action="reunion-jour" data-val="${k}" aria-pressed="${k === choisi}" aria-label="${esc(libelle)}"${k < aujourdhui ? ' disabled' : ''}>${Number(k.slice(8, 10))}${point}</button>`;
  }).join('');
  return `
    <div class="cal reunion-calendrier">
      <div class="cal-entete">
        <button type="button" class="cal-nav" data-action="reunion-mois" data-val="-1" aria-label="Mois précédent">‹</button>
        <p>${esc(Conges.MOIS_LONGS[numero - 1])} ${annee}</p>
        <button type="button" class="cal-nav" data-action="reunion-mois" data-val="1" aria-label="Mois suivant">›</button>
      </div>
      <div class="cal-grille">
        ${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((j) => `<span class="cal-titre" aria-hidden="true">${j}</span>`).join('')}
        ${cases}
      </div>
    </div>`;
}

// Formulaire de création, ouvert sous le calendrier. Les personnes viennent de la liste du personnel (nom, fonction) :
// on les cherche par nom, on coche, et les personnes choisies s’affichent en puces que l’on retire d’un clic.
function formulaireReunion() {
  const r = reunionEtat();
  const aujourdhui = aujourdhuiIso();
  const personnes = r.personnel.map((p) => {
    const nom = `${p.prenom} ${p.nom}`;
    return `
        <label class="choix-personne" data-nom="${esc(nom)}">
          <input type="checkbox" name="participants" value="${esc(p.id)}" data-nom="${esc(nom)}">
          <span>${esc(nom)}<small>${esc(fonctionDe(p))}${p.inscrit ? '' : ' · sans compte pour l’instant'}</small></span>
        </label>`;
  }).join('');
  return `
    <form class="formulaire reunion-formulaire" data-form="creer-reunion" novalidate>
      <p class="titre-formulaire">Nouvelle réunion</p>
      <label>Objet
        <input type="text" name="titre" maxlength="150" required>
      </label>
      <label>Jour
        <span class="saisie">${ICONE_CALENDRIER}<input type="date" name="jour" value="${esc(r.jour || aujourdhui)}" min="${aujourdhui}" required></span>
      </label>
      <div class="champs-reunion">
        <label>Début
          <span class="saisie">${ICONE_HORLOGE}<input type="time" name="heureDebut" value="09:00" required></span>
        </label>
        <label><span>Fin <span class="meta">facultatif</span></span>
          <span class="saisie">${ICONE_HORLOGE}<input type="time" name="heureFin"></span>
        </label>
      </div>
      <label><span>Lieu <span class="meta">facultatif</span></span>
        <input type="text" name="lieu" maxlength="200">
      </label>
      <label><span>Ordre du jour <span class="meta">facultatif, un point par ligne</span></span>
        <textarea name="ordre_du_jour" rows="4" maxlength="3000"></textarea>
      </label>
      <fieldset class="convoques">
        <legend>Personnes convoquées</legend>
        <label class="reunion-recherche">Rechercher une personne
          <span class="saisie">${ICONE_LOUPE}<input type="search" name="recherche" autocomplete="off" data-input="recherche-reunion"></span>
        </label>
        <div class="reunion-puces" id="reunion-puces" aria-live="polite"><p class="meta">${esc(enteteChoixReunion(0))}</p></div>
        <div class="reunion-resultats-entete">
          <p class="meta" id="reunion-compte">${esc(libelleCompteReunion(r.personnel.length, r.personnel.length, ''))}</p>
          <button type="button" class="btn petit secondaire" data-action="reunion-tout">Tout cocher les résultats</button>
        </div>
        <div class="reunion-resultats" id="reunion-resultats">
          ${personnes || '<p class="meta">Aucune personne dans la liste du personnel.</p>'}
        </div>
      </fieldset>
      <div class="actions">
        <button class="btn" type="submit">Valider la réunion</button>
        <button class="btn secondaire" type="button" data-action="reunion-fermer">Annuler</button>
      </div>
    </form>`;
}

// Côté organisateur : qui a répondu, et qui a lu la convocation. Les absences portent leur motif.
function blocSuivi(x) {
  const reponses = x.reponses ?? [];
  const { presences, absences, sansReponse, nonLues } = Reunions.resumeReponses(reponses);
  const cle = `reponses-${x.id}`;
  return `
    <details class="reunion-reponses" data-cle="${esc(cle)}"${etat.ouvertes.has(cle) ? ' open' : ''}>
      <summary>Suivi : ${presences} présent${presences > 1 ? 's' : ''}, ${absences} absent${absences > 1 ? 's' : ''}, ${sansReponse} sans réponse, ${nonLues} non lue${nonLues > 1 ? 's' : ''}</summary>
      <ul class="reunion-liste-reponses">
        ${reponses.map((p) => `
        <li class="${Reunions.classeReponse(p)}">
          <span class="reunion-personne">${esc(`${p.prenom} ${p.nom}`)}</span>
          <span class="reunion-etat-reponse">${esc(Reunions.libelleReponse(p))}</span>
          <span class="reunion-lecture${p.lu_le ? '' : ' a-lire'}">${esc(Reunions.libelleLecture(p.lu_le))}</span>
        </li>`).join('')}
      </ul>
    </details>`;
}

// Côté personne convoquée : sa réponse. Le formulaire est ouvert tant qu’elle n’a pas répondu, puis sur « Modifier ».
// Il n’y a plus de réponse possible une fois la réunion commencée (la base le refuse aussi).
function blocReponseReunion(x) {
  const r = reunionEtat();
  const aRepondu = x.ma_reponse === true || x.ma_reponse === false;
  const peut = Reunions.peutRepondre(x.debut);
  const ouvert = peut && (!aRepondu || r.reponseOuverte === x.id);
  let action = '';
  if (ouvert) action = formulaireReponse(x, aRepondu);
  else if (peut) action = `<div class="actions"><button type="button" class="btn petit secondaire" data-action="reunion-repondre-ouvrir" data-id="${esc(x.id)}">Modifier ma réponse</button></div>`;
  else action = '<p class="meta">La réunion a commencé : la réponse n’est plus possible.</p>';
  return `
    <section class="reunion-reponse" aria-label="Ma réponse">
      <p class="reunion-etat-reponse ${Reunions.classeReponse({ reponse: x.ma_reponse })}">${esc(Reunions.libelleReponse({ reponse: x.ma_reponse, motif: x.mon_motif, repondu_le: x.repondu_le }))}</p>
      ${action}
    </section>`;
}

// Présence, ou absence avec le motif (obligatoire). Le champ du motif n’apparaît qu’en cas d’absence.
function formulaireReponse(x, aRepondu) {
  const absent = x.ma_reponse === false;
  return `
    <form class="formulaire reunion-reponse-formulaire" data-form="repondre-reunion" data-id="${esc(x.id)}" novalidate>
      <fieldset class="choix-reponse">
        <legend>Serez-vous présent ?</legend>
        <label><input type="radio" name="presence" value="oui"${x.ma_reponse === true ? ' checked' : ''}><span>Je confirme ma présence</span></label>
        <label><input type="radio" name="presence" value="non"${absent ? ' checked' : ''}><span>Je ne peux pas venir</span></label>
      </fieldset>
      <label class="motif-reunion"${absent ? '' : ' hidden'}><span>Motif de mon absence <span class="meta">obligatoire</span></span>
        <textarea name="motif" rows="2" maxlength="500">${esc(x.mon_motif ?? '')}</textarea>
      </label>
      <div class="actions">
        <button class="btn" type="submit">Envoyer ma réponse</button>
        ${aRepondu ? '<button class="btn secondaire" type="button" data-action="reunion-repondre-fermer">Annuler</button>' : ''}
      </div>
    </form>`;
}

// Le directeur voit le nombre de participants d’un coup d’œil : une barre (présents, absents, sans réponse) et les chiffres en clair.
function visuelParticipants(x) {
  const reponses = x.reponses ?? [];
  if (reponses.length === 0) return '';
  const { presences, absences, sansReponse } = Reunions.resumeReponses(reponses);
  return `
    <div class="participants-visuel">
      <p class="participants-chiffre">${esc(Reunions.libelleParticipants(reponses))}</p>
      <div class="barre-participants" aria-hidden="true">
        ${presences ? `<span class="part-presents" style="flex-grow:${presences}"></span>` : ''}
        ${absences ? `<span class="part-absents" style="flex-grow:${absences}"></span>` : ''}
        ${sansReponse ? `<span class="part-sans" style="flex-grow:${sansReponse}"></span>` : ''}
      </div>
      <p class="meta">${absences} absent${absences > 1 ? 's' : ''} · ${sansReponse} sans réponse</p>
    </div>`;
}

// Une réunion : quand, objet, lieu, ordre du jour. Organisateur : le suivi et la suppression. Personne convoquée : sa réponse.
const carteReunion = (x) => `
  <article class="carte reunion-carte">
    <p class="reunion-date">${esc(Reunions.libelleCreneau(x.debut, x.fin))}</p>
    <h2>${esc(x.titre)}</h2>
    ${x.lieu ? `<p class="meta">${esc(x.lieu)}</p>` : ''}
    ${x.ordre_du_jour ? `<ol class="ordre-du-jour">${Reunions.lignesOrdre(x.ordre_du_jour).map((l) => `<li>${esc(l)}</li>`).join('')}</ol>` : ''}
    ${x.est_organisateur
      ? `${visuelParticipants(x)}
    ${blocSuivi(x)}
    <div class="actions marge"><button type="button" class="btn petit danger" data-action="supprimer-reunion" data-id="${esc(x.id)}">Supprimer la réunion</button></div>`
      : `<p class="convoques-liste">Convoqués : ${esc((x.convoques ?? []).join(', ') || 'personne')}</p>
    ${blocReponseReunion(x)}
    <p class="meta">Organisée par ${esc(x.organisateur)}</p>`}
  </article>`;

// Écran Réunions : calendrier et formulaire (directeur seulement), réunions à venir, puis les passées.
// La lecture est notée à l’ouverture de l’onglet (ouvrirOnglet), avant l’affichage de l’enveloppe.
async function vueReunions() {
  const r = reunionEtat();
  r.toutes = await etat.api.mesReunions();
  const maintenant = Date.now();
  const aVenir = r.toutes.filter((x) => millisecondes(x.debut) >= maintenant);
  const passees = r.toutes.filter((x) => millisecondes(x.debut) < maintenant).reverse();
  // Le calendrier et le formulaire sont pour le directeur : une personne convoquée voit seulement la liste.
  return `
    ${estDirecteur() ? `<div class="bloc">
      <h2>Réunions</h2>
      <div id="reunions-calendrier">${calendrierReunions(r.toutes, r.mois, r.formulaire ? r.jour : '')}</div>
      <div id="reunions-formulaire">${r.formulaire ? formulaireReunion() : ''}</div>
    </div>` : ''}
    <div class="bloc" id="reunions-liste">
      <h2>À venir</h2>
      ${aVenir.map(carteReunion).join('') || '<p class="muet">Aucune réunion à venir.</p>'}
      ${passees.length ? `<details class="reunions-passees"><summary>Réunions passées (${passees.length})</summary>${passees.map(carteReunion).join('')}</details>` : ''}
    </div>`;
}

function redessinerFormulaireReunion() {
  const zone = document.getElementById('reunions-formulaire');
  if (zone) zone.innerHTML = reunionEtat().formulaire ? formulaireReunion() : '';
}
function redessinerCalendrierReunions() {
  const zone = document.getElementById('reunions-calendrier');
  const r = reunionEtat();
  if (zone) zone.innerHTML = calendrierReunions(r.toutes, r.mois, r.formulaire ? r.jour : '');
}

// Ouvre le formulaire pour un jour ; la liste des personnes se charge à l’ouverture.
async function ouvrirFormulaireReunion(jour) {
  const r = reunionEtat();
  r.jour = jour;
  r.personnel = await etat.api.personnelPourReunion();
  r.formulaire = true;
  redessinerFormulaireReunion();
  redessinerCalendrierReunions();
  document.getElementById('reunions-formulaire')?.scrollIntoView({ block: 'start' });
}

// La recherche ne redessine pas la liste : elle masque les lignes, pour garder la saisie et les cases déjà cochées.
function majRechercheReunion() {
  const recherche = document.querySelector('#reunions-formulaire input[name="recherche"]')?.value.trim() ?? '';
  const lignes = [...document.querySelectorAll('#reunion-resultats .choix-personne')];
  let visibles = 0;
  for (const ligne of lignes) {
    const ok = Reunions.correspondNom(ligne.dataset.nom, recherche);
    ligne.hidden = !ok;
    if (ok) visibles++;
  }
  const compte = document.getElementById('reunion-compte');
  if (compte) compte.textContent = libelleCompteReunion(visibles, lignes.length, recherche);
}

// Les personnes cochées s’affichent en puces ; un clic sur × retire la personne.
function majChoixReunion() {
  const zone = document.getElementById('reunion-puces');
  if (!zone) return;
  const cochees = [...document.querySelectorAll('#reunions-formulaire input[name="participants"]:checked')];
  zone.innerHTML = `<p class="meta">${esc(enteteChoixReunion(cochees.length))}</p>${cochees.map((c) => `
    <button type="button" class="reunion-puce" data-action="reunion-retirer" data-val="${esc(c.value)}" aria-label="Retirer ${esc(c.dataset.nom)}">${esc(c.dataset.nom)}<span aria-hidden="true"> ×</span></button>`).join('')}`;
}

// Envoi : composerReunion contrôle la saisie (messages en français), puis la base refait les contrôles.
// L’alerte part après l’enregistrement : si elle échoue, la réunion reste enregistrée et le dit.
async function creerReunionDepuisFormulaire(fd) {
  const reunion = Reunions.composerReunion({
    titre: fd.get('titre'), jour: fd.get('jour'), heureDebut: fd.get('heureDebut'), heureFin: fd.get('heureFin'),
    lieu: fd.get('lieu'), ordre_du_jour: fd.get('ordre_du_jour'), participants: fd.getAll('participants'),
  });
  const id = await etat.api.creerReunion(reunion);
  const nombre = reunion.participants.length;
  const r = reunionEtat();
  r.formulaire = false;
  r.jour = '';
  r.mois = Reunions.cleJour(reunion.debut).slice(0, 7); // le calendrier montre le mois de la réunion créée
  const bilan = `Réunion créée : ${nombre} personne${nombre > 1 ? 's' : ''} convoquée${nombre > 1 ? 's' : ''}.`;
  if (!CONFIG.vapidPublicKey) flash(bilan);
  else if (await alerterSansBloquer('reunion', id)) flash(`${bilan} Une alerte part vers les téléphones qui ont activé les alertes.`);
  else flash(`${bilan} L’alerte n’a pas pu partir : les personnes convoquées la verront dans l’onglet Réunions.`, 'erreur');
  await afficherOnglet();
}

// Réponse d’une personne convoquée. La base refait les contrôles (réunion pas encore commencée, motif si absence).
async function repondreReunionDepuisFormulaire(fd, id) {
  const reponse = Reunions.composerReponse({ presence: fd.get('presence'), motif: fd.get('motif') });
  await etat.api.repondreReunion(id, reponse.presence, reponse.motif);
  // Le directeur est prévenu sur son téléphone, sans attendre (la base n’envoie qu’une alerte par réponse).
  void alerterSansBloquer('reponse_reunion', id);
  reunionEtat().reponseOuverte = null;
  flash(reponse.presence ? 'Votre présence est confirmée.' : 'Votre absence est enregistrée, avec son motif.');
  await afficherOnglet();
}

// ---------- congés ----------
// Demande de congé, suivi, réponse du responsable d’exploitation, périodes fermées et alertes sur le téléphone.
// Les règles qui comptent sont dans la base (migration 0010) : elle recalcule le décompte et refuse ce qu’elle doit refuser.
// web/conges.js sert à l’aperçu. Une seule réponse par demande : la première personne qui répond décide.
const CONGE_RUBRIQUES = { demander: 'Demander', mes: 'Mes demandes', valider: 'Valider les congés', fermetures: 'Périodes fermées' };
const STATUT_CONGE = {
  en_attente: ['En attente', 'attente'],
  accepte: ['Acceptée', 'acceptee'],
  refuse: ['Refusée', 'refusee'],
  annule: ['Annulée', 'annulee'],
};
const TEXTES_ALERTES = {
  demo: 'Démonstration : les alertes ne sont envoyées qu’avec le site connecté à Supabase.',
  iphone: 'Sur iPhone, les alertes ne marchent qu’une fois l’appli ajoutée à l’écran d’accueil (menu Partager, puis « Sur l’écran d’accueil »), puis lancée depuis cette icône. iOS 16.4 ou plus récent est nécessaire.',
  indisponible: 'Ce navigateur ne permet pas les alertes sur le téléphone.',
  'non-configure': 'Les alertes sur le téléphone ne sont pas encore activées pour ce site.',
  refusee: 'Les notifications sont refusées pour ce site. Autorisez-les dans les réglages du téléphone ou du navigateur, puis revenez ici.',
  active: 'Les alertes sont activées sur ce téléphone.',
  inactive: 'Les alertes ne sont pas activées sur ce téléphone.',
};

const estResponsable = () => etat.membre?.statut_personnel === 'responsable_exploitation';
// La base renvoie les heures en « HH:MM:SS » : on ne garde que « HH:MM », comme le navigateur.
const heureCourte = (h) => String(h ?? '').slice(0, 5);
// Une demande telle que la base la renvoie, avec les noms que lit web/conges.js.
const periodeDe = (c) => ({ debut: c.debut, fin: c.fin, heureDebut: heureCourte(c.heure_debut), heureFin: heureCourte(c.heure_fin) });
const fermeDans = (periodes) => (k) => periodes.some((p) => k >= p.debut && k <= p.fin);
const chevaucheDans = (demandes) => (debut, fin) => demandes.some((c) => ['en_attente', 'accepte'].includes(c.statut)
  && c.debut <= fin && c.fin >= debut);
// Le service worker doit être prêt pour les alertes : au-delà de quelques secondes, on renonce.
const serviceWorkerPret = () => Promise.race([
  navigator.serviceWorker.ready,
  new Promise((ok) => setTimeout(() => ok(null), 4000)),
]);
// Clé publique VAPID (base64url) : octets pour le navigateur.
const octetsDeCle = (texte) => {
  const brut = atob(texte.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(texte.length / 4) * 4, '='));
  return Uint8Array.from(brut, (c) => c.charCodeAt(0));
};

// Brouillon de la demande, gardé entre deux affichages (comme le calendrier des disponibilités).
function brouillonConge() {
  etat.conge ??= { type: 'payes', debut: '', fin: '', heureDebut: '', heureFin: '', partielle: false, motif: '', mois: aujourdhuiIso().slice(0, 7) };
  return etat.conge;
}
// Premier jour touché : il ouvre la période ; le suivant la ferme. Toucher avant le début déplace le début.
// Quelques heures (partielle) : un seul jour, celui qu’on touche.
function choisirJourConge(k) {
  const c = brouillonConge();
  if (c.partielle || !c.debut || c.fin || k < c.debut) {
    c.debut = k;
    c.fin = '';
  } else {
    c.fin = k;
  }
}
function decalerMois(c, n) {
  const [annee, mois] = c.mois.split('-').map(Number);
  const suivant = new Date(annee, mois - 1 + n, 1);
  const nouveau = `${suivant.getFullYear()}-${String(suivant.getMonth() + 1).padStart(2, '0')}`;
  if (nouveau >= aujourdhuiIso().slice(0, 7)) c.mois = nouveau; // pas de mois passé
}

// Calendrier : jours passés et fermés désactivés ; fermés hachurés ; dimanches et jours fériés estompés (non comptés).
function calendrierConge(periodes, c) {
  const [annee, mois] = c.mois.split('-').map(Number);
  const aujourdhui = aujourdhuiIso();
  const ferme = fermeDans(periodes);
  const fin = c.fin || c.debut;
  const cases = Conges.grilleMois(annee, mois).map((k) => {
    if (!k) return '<span aria-hidden="true"></span>';
    const fermee = ferme(k);
    const nonCompte = Conges.estFerie(k) || Conges.jourSemaine(k) === 0;
    const dedans = Boolean(c.debut) && k > c.debut && k < fin;
    const choisi = k === c.debut || (Boolean(c.fin) && k === c.fin);
    const classes = [k === aujourdhui ? 'aujourdhui' : '', nonCompte ? 'conge-non-ouvre' : '', fermee ? 'conge-ferme' : '', dedans ? 'conge-dans' : ''].join(' ');
    const libelle = Conges.libelleDates({ debut: k }) + (fermee ? ', fermé aux congés' : '') + (nonCompte ? ', non compté' : '');
    return `<button type="button" class="cal-jour ${classes}" data-action="conge-jour" data-val="${k}" aria-pressed="${choisi}" aria-label="${esc(libelle)}"${k < aujourdhui || fermee ? ' disabled' : ''}>${Number(k.slice(8, 10))}</button>`;
  }).join('');
  return `
    <div class="cal conge-calendrier">
      <div class="cal-entete">
        <button type="button" class="cal-nav" data-action="conge-mois" data-val="-1" aria-label="Mois précédent"${c.mois <= aujourdhui.slice(0, 7) ? ' disabled' : ''}>‹</button>
        <p>${esc(Conges.MOIS_LONGS[mois - 1])} ${annee}</p>
        <button type="button" class="cal-nav" data-action="conge-mois" data-val="1" aria-label="Mois suivant">›</button>
      </div>
      <div class="cal-grille">
        ${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((j) => `<span class="cal-titre" aria-hidden="true">${j}</span>`).join('')}
        ${cases}
      </div>
      <p class="meta">${c.partielle
        ? 'Touchez le jour de l’absence. Hachurés : fermés aux congés.'
        : 'Touchez le premier jour, puis le dernier. Hachurés : fermés aux congés. Les dimanches et jours fériés ne sont pas comptés.'}</p>
      <button type="button" class="btn petit secondaire" data-action="conge-effacer">Effacer la sélection</button>
    </div>`;
}

// Heures au menu : la première ligne ne donne aucune heure, pour que personne ne parte avec une heure qu’il n’a pas choisie.
const optionsHeuresConge = (valeur) => `<option value="" ${valeur ? '' : 'selected'}>Choisir l’heure</option>`
  + Conges.HEURES.map((h) => `<option value="${h.valeur}" ${valeur === h.valeur ? 'selected' : ''}>${esc(h.libelle)}</option>`).join('');

// Formulaire : type de congé, durée (journée ou quelques heures), calendrier, heures (quelques heures seulement), motif, décompte, envoi.
function formulaireConge() {
  const c = brouillonConge();
  const { periodes = [], demandes = [] } = etat.congeCache ?? {};
  const fin = c.fin || c.debut;
  const bilan = Conges.bilanDemande({
    debut: c.debut, fin, heureDebut: c.heureDebut, heureFin: c.heureFin, partielle: c.partielle,
    aujourdhui: aujourdhuiIso(), ferme: fermeDans(periodes), chevauche: chevaucheDans(demandes),
  });
  // Une heure qui reste à choisir n’est pas une erreur : le message reste neutre.
  const enAttente = c.partielle && (!c.heureDebut || !c.heureFin);
  const recap = !bilan.erreur
    ? `<p class="conge-recap">${esc(Conges.libelleDates({ debut: c.debut, fin, heureDebut: c.heureDebut, heureFin: c.heureFin }))} : <strong>${esc(Conges.libelleJours(bilan.nombre))}</strong></p>`
    : `<p class="${c.debut && !enAttente ? 'erreur' : 'meta'}">${esc(bilan.erreur)}</p>`;
  return `
    <form class="formulaire conge-formulaire" data-form="conge" novalidate>
      <p class="conge-titre">Type de congé</p>
      <div class="conge-types" role="group" aria-label="Type de congé">
        ${Object.entries(Conges.TYPES_CONGE).map(([val, libelle]) => `<button type="button" class="conge-type" data-action="conge-type" data-val="${val}" aria-pressed="${c.type === val}">${esc(libelle)}</button>`).join('')}
      </div>
      <p class="conge-titre">Durée de l’absence</p>
      <div class="conge-types" role="group" aria-label="Durée de l’absence">
        <button type="button" class="conge-type" data-action="conge-mode" data-val="journee" aria-pressed="${!c.partielle}">Jours entiers, un ou plusieurs</button>
        <button type="button" class="conge-type" data-action="conge-mode" data-val="heures" aria-pressed="${c.partielle}">Quelques heures dans la journée</button>
      </div>
      ${calendrierConge(periodes, c)}
      ${c.partielle ? `
      <div class="conge-heures" role="group" aria-labelledby="conge-heures-titre">
        <p class="conge-titre" id="conge-heures-titre">Heures d’absence</p>
        <label>Absent de
          <select name="heure_debut" data-conge="champ" data-val="heureDebut">${optionsHeuresConge(c.heureDebut)}</select>
        </label>
        <label>Jusqu’à
          <select name="heure_fin" data-conge="champ" data-val="heureFin">${optionsHeuresConge(c.heureFin)}</select>
        </label>
        <p class="meta">De 5 h 00 à 20 h 30, au quart d’heure, pour ce seul jour.</p>
        <button type="button" class="btn petit secondaire" data-action="conge-heures-effacer">Effacer les heures</button>
      </div>` : ''}
      <label>Motif (facultatif)
        <textarea name="motif" rows="2" maxlength="500" data-conge="champ" data-val="motif">${esc(c.motif)}</textarea>
      </label>
      <div class="conge-bilan" aria-live="polite">${recap}</div>
      <p class="message" aria-live="polite"></p>
      <button class="btn" type="submit"${bilan.erreur ? ' disabled' : ''}>Envoyer la demande</button>
    </form>`;
}

function redessinerFormulaireConge() {
  const zone = document.getElementById('conge-formulaire');
  if (zone) zone.innerHTML = formulaireConge();
}

// Une rubrique charge ses données au moment où elle s’affiche.
async function vueConges() {
  const responsable = estResponsable();
  // Le responsable d’exploitation ne fait pas de demande : il valide celles des salariés et gère les fermetures.
  const rubriques = responsable ? ['valider', 'fermetures'] : ['demander', 'mes'];
  if (!etat.congesOnglet) {
    const avis = avisCourant ?? {};
    etat.congesOnglet = responsable ? 'valider' : avis.congesReponses ? 'mes' : 'demander';
  }
  if (!rubriques.includes(etat.congesOnglet)) etat.congesOnglet = rubriques[0];
  const vues = { demander: vueDemanderConge, mes: vueMesConges, valider: vueAValider, fermetures: vueFermetures };
  const corps = await vues[etat.congesOnglet]();
  const aValider = avisCourant?.congesAValider ?? 0;
  const boutons = rubriques.map((id) => {
    const libelle = id === 'valider' && aValider ? `${CONGE_RUBRIQUES[id]} (${aValider})` : CONGE_RUBRIQUES[id];
    return `<button type="button" data-action="conges-sous" data-val="${id}"${etat.congesOnglet === id ? ' aria-current="page"' : ''}>${esc(libelle)}</button>`;
  }).join('');
  return `<nav class="conges-sous" aria-label="Rubriques des congés">${boutons}</nav>${corps}`;
}

async function vueDemanderConge() {
  const [periodes, demandes] = await Promise.all([etat.api.periodesFermees(), etat.api.congesMes()]);
  etat.congeCache = { periodes, demandes };
  return `
    <section class="bloc">
      <h2>Demander un congé</h2>
      <p class="meta">La demande part aux personnes au statut « Responsable d’exploitation ». La première réponse compte.</p>
      <div id="conge-formulaire">${formulaireConge()}</div>
    </section>`;
}

const carteConge = (c) => {
  const [libelle, classe] = STATUT_CONGE[c.statut] ?? ['', ''];
  const decidee = c.statut === 'accepte' || c.statut === 'refuse';
  return `
    <article class="carte conge-carte">
      <div class="conge-entete">
        <h2>${esc(Conges.TYPES_CONGE[c.type] ?? '')}</h2>
        <span class="conge-statut ${classe}">${esc(libelle)}</span>
      </div>
      <p>${esc(Conges.libelleDates(periodeDe(c)))} · ${esc(Conges.libelleJours(Number(c.nombre)))}</p>
      ${c.motif ? `<p class="meta">Motif : ${esc(c.motif)}</p>` : ''}
      ${decidee ? `
      <div class="conge-reponse">
        <p class="meta">Réponse de ${esc(c.repondant ?? 'la personne désignée')}, le ${esc(dateHeure(c.decide_le))}${c.vue_par_demandeur ? '' : '<span class="nouveau">Nouveau</span>'}</p>
        ${c.reponse ? `<p>${paragraphe(c.reponse)}</p>` : ''}
        ${c.statut === 'accepte' && CONFIG.conges?.webplace ? `
        <div class="conge-webplace">
          <p class="meta">Il faut valider vos congés dans Webplace.</p>
          <a class="btn" href="${esc(CONFIG.conges.webplace)}" target="_blank" rel="noopener noreferrer">Ouvrir webplace</a>
          <p class="meta">Ouvre Webplace dans un nouvel onglet.</p>
        </div>` : ''}
      </div>` : ''}
      ${c.statut === 'en_attente' ? `<button class="btn petit danger" data-action="conge-annuler" data-id="${c.id}">Annuler la demande</button>` : ''}
      ${c.statut === 'annule' ? `<button class="btn petit danger" data-action="conge-supprimer" data-id="${c.id}">Supprimer</button>` : ''}
    </article>`;
};

async function vueMesConges() {
  const demandes = await etat.api.congesMes();
  const liste = demandes.map(carteConge).join('') || '<p class="muet">Vous n’avez pas encore fait de demande de congé.</p>';
  // Les réponses montrées ici ne sont plus « nouvelles » : on le marque après avoir composé la liste.
  if (demandes.some((c) => ['accepte', 'refuse'].includes(c.statut) && !c.vue_par_demandeur)) {
    await etat.api.congesMarquerVus();
    await rafraichirAvis();
  }
  // Les annulations se retirent d’un coup, ou une par une (bouton sur chaque carte).
  const annulees = demandes.filter((c) => c.statut === 'annule').length;
  const toutes = annulees > 1
    ? `<p><button class="btn petit danger" data-action="conges-supprimer-annulations">Supprimer mes ${annulees} annulations</button></p>`
    : '';
  return `<section class="bloc"><h2>Mes demandes</h2>${toutes}${liste}</section>`;
}

const carteAValider = (d) => `
  <article class="carte conge-carte">
    <h2>${esc(d.prenom)} ${esc(d.nom)}</h2>
    <p class="meta">${esc(STATUTS[d.statut_personnel] ?? '')} · ${esc(Conges.TYPES_CONGE[d.type] ?? '')}</p>
    <p>${esc(Conges.libelleDates(periodeDe(d)))} · ${esc(Conges.libelleJours(Number(d.nombre)))}</p>
    ${d.motif ? `<p class="meta">Motif : ${esc(d.motif)}</p>` : ''}
    <label>Motif ou message (facultatif)
      <textarea id="reponse-${d.id}" rows="2" maxlength="500"></textarea>
    </label>
    <div class="conge-actions">
      <button class="btn" data-action="conge-repondre" data-id="${d.id}" data-val="accepte">Accepter</button>
      <button class="btn danger" data-action="conge-repondre" data-id="${d.id}" data-val="refuse">Refuser</button>
    </div>
  </article>`;

async function vueAValider() {
  const demandes = await etat.api.congesAValider();
  return `
    <section class="bloc">
      <h2>Demandes à valider</h2>
      <p class="meta">La première réponse compte : les autres personnes désignées voient alors la demande comme traitée.</p>
      ${demandes.map(carteAValider).join('') || '<p class="muet">Aucune demande à valider pour le moment.</p>'}
    </section>`;
}

const cartePeriode = (p) => `
  <article class="carte conge-carte">
    <h2>${esc(Conges.libelleDates({ debut: p.debut, fin: p.fin }))}</h2>
    <p>${p.motif ? esc(p.motif) : '<span class="muet">Sans motif.</span>'}</p>
    <p class="meta">${p.prevenir
      ? (p.prevenu_le ? `Personnel prévenu le ${esc(dateHeure(p.prevenu_le))}.` : 'Personnel à prévenir : l’alerte n’est pas encore partie.')
      : 'Personnel non prévenu : les salariés voient seulement les jours hachurés.'}</p>
    <button class="btn petit secondaire" data-action="periode-rouvrir" data-id="${p.id}">Rouvrir cette période</button>
  </article>`;

async function vueFermetures() {
  const periodes = await etat.api.periodesFermees();
  etat.fermetureCache = periodes;
  return `
    <section class="bloc">
      <h2>Fermer des dates aux congés</h2>
      <p class="meta">Touchez les jours à fermer, un par un, ou le numéro de la semaine (à gauche) pour toute la semaine, puis validez. Les dates fermées ne peuvent plus être demandées. Le motif n’est montré au personnel que si vous le prévenez.</p>
      <form class="formulaire" data-form="fermer-periode" novalidate>
        <div id="zone-calendrier-fermeture">${calendrierFermeture(periodes)}</div>
        <label>Motif (facultatif) <textarea name="motif" rows="2" maxlength="300"></textarea></label>
        <label class="case"><input type="checkbox" name="prevenir"> Prévenir tout le personnel (alerte sur le téléphone)</label>
        <p class="message" aria-live="polite"></p>
        <button class="btn" type="submit">Fermer les jours choisis</button>
      </form>
    </section>
    <section class="bloc">
      <h2>Périodes fermées</h2>
      ${periodes.map(cartePeriode).join('') || '<p class="muet">Aucune période fermée en cours ou à venir.</p>'}
    </section>`;
}

// ---------- périodes fermées : choix de jours sur un calendrier ----------
// Le responsable touche les jours à fermer, un par un ou par semaine entière. Les jours choisis sont enregistrés en
// périodes continues : une semaine complète donne une seule période. Les jours passés et déjà fermés ne se choisissent pas.
const fermetureEtat = () => (etat.fermeture ??= { mois: aujourdhuiIso().slice(0, 7), jours: [] });
const ajouterJours = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const joursEntre = (debut, fin) => {
  const jours = [];
  for (let k = debut; k <= fin; k = ajouterJours(k, 1)) jours.push(k);
  return jours;
};
// Regroupe les jours choisis en périodes continues.
function plagesDesJours(jours) {
  const plages = [];
  for (const k of [...jours].sort()) {
    const dernier = plages[plages.length - 1];
    if (dernier && ajouterJours(dernier.fin, 1) === k) dernier.fin = k;
    else plages.push({ debut: k, fin: k });
  }
  return plages;
}
// Numéro de semaine (ISO) : la semaine commence le lundi, et la semaine 1 contient le premier jeudi de l’année.
function numeroSemaine(iso) {
  const decalage = (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 pour un lundi, 6 pour un dimanche
  const [annee, mois, jour] = ajouterJours(iso, 3 - decalage).split('-').map(Number); // le jeudi de la semaine
  const rang = (Date.UTC(annee, mois - 1, jour) - Date.UTC(annee, 0, 1)) / 86400000 + 1;
  return Math.ceil(rang / 7);
}

// Calendrier : une ligne par semaine, avec son numéro à gauche (il ferme ou rouvre la semaine entière).
function calendrierFermeture(periodes) {
  const f = fermetureEtat();
  const [annee, mois] = f.mois.split('-').map(Number);
  const aujourdhui = aujourdhuiIso();
  const ferme = fermeDans(periodes);
  f.jours = f.jours.filter((k) => k >= aujourdhui && !ferme(k)); // une sélection ne garde ni les jours passés, ni les jours déjà fermés
  const choisis = new Set(f.jours);
  const cases = Conges.grilleMois(annee, mois);
  let lignes = '';
  for (let debut = 0; debut < cases.length; debut += 7) {
    const semaine = cases.slice(debut, debut + 7);
    const reference = semaine.find(Boolean);
    const lundi = ajouterJours(reference, -((Conges.jourSemaine(reference) + 6) % 7));
    const dimanche = ajouterJours(lundi, 6);
    const libres = joursEntre(lundi, dimanche).filter((k) => k >= aujourdhui && !ferme(k));
    const toutesChoisies = libres.length > 0 && libres.every((k) => choisis.has(k));
    const libelleSemaine = Conges.libelleDates({ debut: lundi, fin: dimanche });
    lignes += `<button type="button" class="cal-semaine" data-action="fermeture-semaine" data-val="${lundi}" aria-pressed="${toutesChoisies}" aria-label="${esc(`Toute la semaine, ${libelleSemaine}`)}"${libres.length ? '' : ' disabled'}>S${numeroSemaine(lundi)}</button>`;
    lignes += semaine.map((k) => {
      if (!k) return '<span aria-hidden="true"></span>';
      const fermee = ferme(k);
      const libelle = Conges.libelleDates({ debut: k }) + (fermee ? ', déjà fermé' : '');
      return `<button type="button" class="cal-jour${k === aujourdhui ? ' aujourdhui' : ''}${fermee ? ' conge-ferme' : ''}" data-action="fermeture-jour" data-val="${k}" aria-pressed="${choisis.has(k)}" aria-label="${esc(libelle)}"${k < aujourdhui || fermee ? ' disabled' : ''}>${Number(k.slice(8, 10))}</button>`;
    }).join('');
  }
  const plages = plagesDesJours(f.jours);
  const resume = f.jours.length
    ? `${f.jours.length} jour${f.jours.length > 1 ? 's' : ''} choisi${f.jours.length > 1 ? 's' : ''}, en ${plages.length} période${plages.length > 1 ? 's' : ''}.`
    : 'Aucun jour choisi pour le moment.';
  return `
    <div class="cal conge-calendrier fermeture-calendrier">
      <div class="cal-entete">
        <button type="button" class="cal-nav" data-action="fermeture-mois" data-val="-1" aria-label="Mois précédent"${f.mois <= aujourdhui.slice(0, 7) ? ' disabled' : ''}>‹</button>
        <p>${esc(Conges.MOIS_LONGS[mois - 1])} ${annee}</p>
        <button type="button" class="cal-nav" data-action="fermeture-mois" data-val="1" aria-label="Mois suivant">›</button>
      </div>
      <div class="cal-grille">
        <span class="cal-titre" aria-hidden="true">Sem.</span>
        ${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((j) => `<span class="cal-titre" aria-hidden="true">${j}</span>`).join('')}
        ${lignes}
      </div>
      <p class="meta fermeture-resume">${resume} Les jours hachurés sont déjà fermés.</p>
      <button type="button" class="btn petit secondaire" data-action="fermeture-effacer"${f.jours.length ? '' : ' disabled'}>Effacer la sélection</button>
    </div>`;
}
function redessinerCalendrierFermeture() {
  const zone = document.getElementById('zone-calendrier-fermeture');
  if (zone) zone.innerHTML = calendrierFermeture(etat.fermetureCache ?? []);
}
function toggleJourFermeture(k) {
  const f = fermetureEtat();
  f.jours = f.jours.includes(k) ? f.jours.filter((j) => j !== k) : [...f.jours, k].sort();
}
// Toucher le numéro d’une semaine : si toute sa partie libre est déjà choisie, elle est retirée ; sinon elle est choisie.
function toggleSemaineFermeture(lundi) {
  const f = fermetureEtat();
  const ferme = fermeDans(etat.fermetureCache ?? []);
  const aujourdhui = aujourdhuiIso();
  const libres = joursEntre(lundi, ajouterJours(lundi, 6)).filter((k) => k >= aujourdhui && !ferme(k));
  if (libres.length === 0) return;
  f.jours = libres.every((k) => f.jours.includes(k))
    ? f.jours.filter((j) => !libres.includes(j))
    : [...new Set([...f.jours, ...libres])].sort();
}

// L’alerte part après l’enregistrement : si elle échoue, la demande ou la réponse reste enregistrée.
async function alerterSansBloquer(evenement, id) {
  // Alertes non configurées (pas de clé publique dans web/config.js) : rien à envoyer, donc rien à signaler.
  if (!CONFIG.vapidPublicKey) return true;
  try {
    await etat.api.alerter(evenement, id);
    return true;
  } catch (_) {
    return false;
  }
}

// Envoi d’une demande : la base refait le décompte et les contrôles ; l’aperçu n’est qu’une aide.
async function envoyerCongeDepuisFormulaire(fd) {
  const c = brouillonConge();
  Object.assign(c, {
    motif: texte(fd.get('motif')),
    heureDebut: c.partielle ? String(fd.get('heure_debut') ?? '') : '',
    heureFin: c.partielle ? String(fd.get('heure_fin') ?? '') : '',
  });
  const { periodes = [], demandes = [] } = etat.congeCache ?? {};
  const fin = c.fin || c.debut;
  const bilan = Conges.bilanDemande({
    debut: c.debut, fin, heureDebut: c.heureDebut, heureFin: c.heureFin, partielle: c.partielle,
    aujourdhui: aujourdhuiIso(), ferme: fermeDans(periodes), chevauche: chevaucheDans(demandes),
  });
  if (bilan.erreur) throw new Error(bilan.erreur);
  if ([...c.motif].length > 500) throw new Error('Le motif dépasse 500 caractères.');
  const envoyee = await etat.api.congesDemander({
    type: c.type, debut: c.debut, fin, heure_debut: c.heureDebut, heure_fin: c.heureFin, motif: c.motif,
  });
  Object.assign(etat, { conge: null, congeCache: null, congesOnglet: 'mes' });
  let message = `Demande envoyée : ${Conges.libelleJours(Number(envoyee.nombre))}, ${Conges.libelleDates({ debut: c.debut, fin, heureDebut: c.heureDebut, heureFin: c.heureFin })}.`;
  let type = 'succes';
  if (!envoyee.destinataires) {
    // Ce n’est pas un échec : la demande est bien enregistrée, mais personne n’en reçoit l’alerte pour l’instant.
    message += ' Aucun autre responsable d’exploitation n’est enregistré : personne ne recevra la demande, car elle ne revient jamais à la personne qui la dépose.';
    type = 'attention';
  } else if (!(await alerterSansBloquer('demande', envoyee.id))) {
    message += ' L’alerte sur le téléphone n’a pas pu partir : la demande reste enregistrée.';
    type = 'erreur';
  }
  flash(message, type);
  await afficherOnglet();
}

// Fermeture des jours choisis : chaque suite de jours devient une période, et une semaine complète n’en fait qu’une.
// Une seule alerte part pour l’ensemble : elle ne détaille pas les dates, l’appli les montre à chacun.
async function fermerPeriodeDepuisFormulaire(fd) {
  const f = fermetureEtat();
  const motif = texte(fd.get('motif'));
  const prevenir = fd.get('prevenir') === 'on';
  const aujourdhui = aujourdhuiIso();
  const jours = f.jours.filter((k) => k >= aujourdhui);
  if (jours.length === 0) throw new Error('Touchez au moins un jour à fermer, puis validez.');
  const crees = [];
  let erreur = null;
  for (const plage of plagesDesJours(jours)) {
    try {
      const id = await etat.api.fermerPeriode({ ...plage, motif, prevenir });
      crees.push({ ...plage, id });
    } catch (e) {
      erreur = e;
      break;
    }
  }
  if (crees.length === 0) throw erreur;
  // Les jours enregistrés sortent de la sélection ; si une suite a échoué, ses jours restent choisis.
  const fermes = new Set(crees.flatMap((p) => joursEntre(p.debut, p.fin)));
  f.jours = f.jours.filter((k) => !fermes.has(k));
  const nJours = fermes.size;
  const bilan = `${nJours} jour${nJours > 1 ? 's' : ''} fermé${nJours > 1 ? 's' : ''}, en ${crees.length} période${crees.length > 1 ? 's' : ''}.`;
  let message = prevenir ? `${bilan} Le personnel est prévenu.` : `${bilan} Les salariés voient seulement les jours hachurés.`;
  let type = 'succes';
  if (prevenir && !(await alerterSansBloquer('fermeture', crees[0].id))) {
    message = `${bilan} L’alerte sur le téléphone n’a pas pu partir.`;
    type = 'erreur';
  }
  if (erreur) {
    message += ` La suite n’a pas été fermée : ${messageUtilisateur(erreur)}`;
    type = 'erreur';
  }
  flash(message, type);
  await afficherOnglet();
}

// Ce qui manque pour recevoir les alertes sur cet appareil, ou son état (active / inactive).
async function situationAlertes() {
  if (etat.api.mode === 'demo') return 'demo';
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const installee = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (iphone && !installee) return 'iphone';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'indisponible';
  if (!CONFIG.vapidPublicKey) return 'non-configure';
  if (Notification.permission === 'denied') return 'refusee';
  const reg = await serviceWorkerPret();
  if (!reg) return 'indisponible';
  return (await reg.pushManager.getSubscription()) ? 'active' : 'inactive';
}

// Bandeau des alertes, en tête de l’onglet Info CSE : c’est le premier écran que chacun voit. Tant que le téléphone n’est pas
// abonné, il invite à activer (ou explique l’étape à faire, sur iPhone) ; une fois abonné, il ne prend qu’une ligne.
const INVITATION_ALERTES = 'Recevez une alerte quand une demande de congé, une question au Conseil ou un article arrive.';
// Lien vers la charte de confidentialité : il figure dans le bandeau, quel que soit l’état des alertes.
const LIEN_CHARTE = '<a class="charte-lien" href="confidentialite.html" target="_blank" rel="noopener">Charte de confidentialité</a>';
async function bandeauAlertes() {
  const situation = await situationAlertes().catch(() => 'indisponible');
  if (situation === 'active') {
    return `
    <div class="bandeau-alertes bandeau-alertes-ok no-print">
      <span>${esc(TEXTES_ALERTES.active)}</span>
      <button class="btn petit secondaire" data-action="alertes-desactiver">Désactiver</button>
      ${LIEN_CHARTE}
    </div>`;
  }
  const inviter = situation === 'inactive';
  return `
    <section class="bandeau-alertes no-print">
      <p><strong>Alertes sur ce téléphone.</strong> ${esc(inviter ? INVITATION_ALERTES : TEXTES_ALERTES[situation])}</p>
      ${inviter ? '<button class="btn petit" data-action="alertes-activer">Activer les alertes</button>' : ''}
      ${LIEN_CHARTE}
    </section>`;
}

// Activation : l’autorisation est demandée en premier, pendant le geste de la personne (exigence d’iOS).
async function activerAlertes() {
  const autorisation = await Notification.requestPermission();
  if (autorisation !== 'granted') throw new Error('Les notifications ne sont pas autorisées : les alertes restent désactivées.');
  const reg = await serviceWorkerPret();
  if (!reg) throw new Error('L’appli n’est pas prête pour les alertes. Réessayez dans un instant.');
  const ancien = await reg.pushManager.getSubscription();
  if (ancien) {
    await ancien.unsubscribe();
    await etat.api.desabonner(ancien.endpoint);
  }
  const nouveau = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octetsDeCle(CONFIG.vapidPublicKey) });
  const { endpoint, keys } = nouveau.toJSON();
  await etat.api.abonner({ endpoint, cle_p256dh: keys.p256dh, secret_auth: keys.auth });
}

async function desactiverAlertes() {
  const reg = await serviceWorkerPret();
  const abonnement = reg && (await reg.pushManager.getSubscription());
  if (!abonnement) return;
  await etat.api.desabonner(abonnement.endpoint);
  await abonnement.unsubscribe();
}

// ---------- événements ----------
// Les erreurs de la base arrivent en anglais, avec un code à cinq caractères. On affiche une phrase en français ;
// l’erreur d’origine reste dans la console, pour le dépannage.
const MESSAGES_BASE = {
  '42501': 'Vous n’avez pas le droit de faire cela. Si cela continue, prévenez l’administrateur.',
  '23505': 'Cet élément existe déjà.',
  '23514': 'Une valeur saisie n’est pas acceptée.',
  '22P02': 'Une valeur saisie n’est pas valide.',
};
// Traduit une erreur pour l’écran. Le détail technique reste dans la console, pour l’administrateur.
function messageUtilisateur(e) {
  // Erreur de la base ou de Supabase (elle porte un code) : traduite ; le code reste visible pour l’administrateur.
  if (typeof e?.code === 'string' && e.code !== '') {
    console.error(e);
    return MESSAGES_BASE[e.code] ?? `Une erreur est survenue (code ${e.code}). Réessayez, ou prévenez l’administrateur.`;
  }
  if (/failed to fetch|networkerror|load failed/i.test(String(e?.message ?? ''))) {
    return 'Connexion impossible. Vérifiez le réseau, puis réessayez.';
  }
  return e?.message ?? 'Une erreur est survenue.';
}

document.addEventListener('submit', async (ev) => {
  const form = ev.target;
  if (!form.dataset.form) return;
  ev.preventDefault();
  const bouton = form.querySelector('button[type="submit"]');
  if (bouton) bouton.disabled = true;
  try {
    await traiter(form);
  } catch (e) {
    flash(messageUtilisateur(e), 'erreur');
    if (bouton) bouton.disabled = false;
  }
});

document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const { action, id, table, val } = el.dataset;
  try {
    switch (action) {
      case 'voir-inscription':
        etat.ecran = 'inscription';
        await rendre();
        break;
      case 'voir-connexion':
        etat.ecran = 'connexion';
        await rendre();
        break;
      case 'onglet':
        await ouvrirOnglet(val);
        break;
      case 'avantage-compris':
        voletAvantageFerme = true; // fermé pour cette visite, même si le navigateur ne retient pas le choix
        try { localStorage.setItem(CLE_AVANTAGE_PRIX, String(CONFIG.siteOffres.information.version)); } catch (_) { /* stockage indisponible : le bandeau reviendra à la prochaine ouverture */ }
        majFeuilleAvantage();
        break;
      case 'avantage-fermer':
        voletAvantageFerme = true;
        majFeuilleAvantage();
        break;
      case 'fermer-volet':
        fermerVolet();
        break;
      case 'deconnexion':
        await etat.api.deconnexion();
        await effacerPhotos();
        Object.assign(etat, { membre: null, ecran: 'connexion', onglet: 'actus', affiche: false, edition: null, filtre: '', ouvertes: new Set(), vuAvant: { reponses: null, questions: null }, dispo: null, conge: null, congesOnglet: null, congeCache: null });
        dernierAvis = '';
        await rendre();
        break;
      case 'partager-lien': {
        try {
          await navigator.share({
            title: CONFIG.nomAppli,
            text: `Créez votre compte ${CONFIG.nomAppli}.`,
            url: lienInscription(),
          });
        } catch (e) {
          if (e.name !== 'AbortError') flash('Envoi impossible : copiez le lien.', 'erreur');
        }
        break;
      }
      case 'copier-lien': {
        try {
          await navigator.clipboard.writeText(lienInscription());
          flash('Lien copié.');
        } catch (_) {
          flash('Copie impossible : sélectionnez le lien sous le QR code.', 'erreur');
        }
        break;
      }
      case 'ouvrir-affiche':
        etat.affiche = true;
        await rendre();
        break;
      case 'fermer-affiche':
        etat.affiche = false;
        await rendre();
        break;
      case 'imprimer':
        window.print();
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
        // Publier un brouillon depuis la liste prévient aussi le personnel, comme la publication à l’enregistrement.
        if (table === 'actualites' && val === '1') void alerterSansBloquer('article', id);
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
      case 'reinitialiser':
        // Même confirmation dans la page que pour les suppressions.
        if (el.dataset.confirme !== '1') {
          el.dataset.confirme = '1';
          el.textContent = 'Confirmer la réinitialisation';
          break;
        }
        await etat.api.reinitialiser(id);
        flash('Compte réinitialisé. La personne crée un nouveau compte avec le QR code.');
        await afficherOnglet();
        break;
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
      case 'dispo-mois': {
        // Le calendrier ne remonte pas avant le mois en cours.
        const e = dispoEtat();
        const [annee, mois] = e.mois.split('-').map(Number);
        const suivant = new Date(annee, mois - 1 + Number(val), 1);
        const nouveau = dateIso(suivant.getFullYear(), suivant.getMonth() + 1, 1).slice(0, 7);
        if (nouveau >= aujourdhuiIso().slice(0, 7)) e.mois = nouveau;
        redessinerDispo(`[data-action="dispo-mois"][data-val="${val}"]`);
        break;
      }
      case 'dispo-jour': {
        // Toucher un jour le choisit (avec l’heure proposée) ou le retire ; huit jours au plus.
        const e = dispoEtat();
        if (e.creneaux.some((c) => c.jour === val)) e.creneaux = e.creneaux.filter((c) => c.jour !== val);
        else if (e.creneaux.length < DISPO_MAX) e.creneaux = [...e.creneaux, { jour: val, heure: e.heure }];
        redessinerDispo(`[data-action="dispo-jour"][data-val="${val}"]`);
        break;
      }
      case 'dispo-retirer':
        dispoEtat().creneaux = dispoEtat().creneaux.filter((c) => c.jour !== id);
        redessinerDispo(`[data-action="dispo-jour"][data-val="${id}"]`);
        break;
      case 'supprimer-ma-question':
        // Même confirmation dans la page que pour les autres suppressions.
        if (el.dataset.confirme !== '1') {
          el.dataset.confirme = '1';
          el.textContent = 'Confirmer la suppression';
          break;
        }
        await etat.api.supprimerDemande(id);
        await rafraichirMesQuestions('Demande supprimée.');
        break;
      case 'basculer-demande':
        await etat.api.changerTraitee(id, val === '1');
        flash(val === '1' ? 'Demande marquée comme traitée.' : 'Demande rouverte.');
        await rendre();
        break;
      case 'conges-sous':
        etat.congesOnglet = val;
        await afficherOnglet();
        break;
      case 'conge-type':
        brouillonConge().type = val;
        redessinerFormulaireConge();
        break;
      case 'conge-mois':
        decalerMois(brouillonConge(), Number(val));
        redessinerFormulaireConge();
        break;
      case 'conge-jour':
        choisirJourConge(val);
        redessinerFormulaireConge();
        break;
      case 'fermeture-mois':
        decalerMois(fermetureEtat(), Number(val));
        redessinerCalendrierFermeture();
        break;
      case 'fermeture-jour':
        toggleJourFermeture(val);
        redessinerCalendrierFermeture();
        break;
      case 'fermeture-semaine':
        toggleSemaineFermeture(val);
        redessinerCalendrierFermeture();
        break;
      case 'fermeture-effacer':
        fermetureEtat().jours = [];
        redessinerCalendrierFermeture();
        break;
      case 'conge-effacer':
        Object.assign(brouillonConge(), { debut: '', fin: '' });
        redessinerFormulaireConge();
        break;
      case 'conge-mode':
        // Jours entiers : pas d’heures. Quelques heures dans la journée : les heures se choisissent ensuite.
        Object.assign(brouillonConge(), val === 'heures'
          ? { partielle: true, fin: '' }
          : { partielle: false, heureDebut: '', heureFin: '' });
        redessinerFormulaireConge();
        break;
      case 'conge-heures-effacer':
        Object.assign(brouillonConge(), { heureDebut: '', heureFin: '' });
        redessinerFormulaireConge();
        break;
      case 'conge-annuler':
        // Même confirmation dans la page que pour les autres suppressions.
        if (el.dataset.confirme !== '1') {
          el.dataset.confirme = '1';
          el.textContent = 'Confirmer l’annulation';
          break;
        }
        await etat.api.congesAnnuler(id);
        flash('Demande annulée.');
        await rafraichirAvis();
        await afficherOnglet();
        break;
      case 'conge-supprimer':
        // Même confirmation dans la page que pour les autres suppressions.
        if (el.dataset.confirme !== '1') {
          el.dataset.confirme = '1';
          el.textContent = 'Confirmer la suppression';
          break;
        }
        await etat.api.congesSupprimer(id);
        flash('Demande supprimée.');
        await afficherOnglet();
        break;
      case 'conges-supprimer-annulations':
        if (el.dataset.confirme !== '1') {
          el.dataset.confirme = '1';
          el.textContent = 'Confirmer la suppression';
          break;
        }
        await etat.api.congesSupprimerAnnulations();
        flash('Annulations supprimées.');
        await afficherOnglet();
        break;
      case 'conge-repondre': {
        const reponse = texte(document.getElementById(`reponse-${id}`)?.value);
        if ([...reponse].length > 500) throw new Error('Le message dépasse 500 caractères.');
        await etat.api.congesRepondre(id, val, reponse);
        const alerte = await alerterSansBloquer('reponse', id);
        const quoi = val === 'accepte' ? 'Demande acceptée' : 'Demande refusée';
        flash(alerte ? `${quoi}.` : `${quoi}, mais l’alerte sur le téléphone n’a pas pu partir.`, alerte ? 'succes' : 'erreur');
        await rafraichirAvis(); // la pastille et « À valider (n) » suivent tout de suite, sans attendre le relevé
        await afficherOnglet();
        break;
      }
      case 'periode-rouvrir':
        await etat.api.rouvrirPeriode(id);
        flash('Période rouverte : elle peut de nouveau être demandée.');
        await afficherOnglet();
        break;
      case 'alertes-activer':
        await activerAlertes();
        flash('Alertes activées sur ce téléphone.');
        await afficherOnglet();
        break;
      case 'alertes-desactiver':
        await desactiverAlertes();
        flash('Alertes désactivées sur ce téléphone.');
        await afficherOnglet();
        break;
      case 'reunion-mois':
        reunionEtat().mois = decalerMoisReunion(reunionEtat().mois, Number(val));
        redessinerCalendrierReunions();
        break;
      case 'reunion-jour': {
        const r = reunionEtat();
        r.jour = val;
        if (r.formulaire) {
          // Le formulaire est déjà ouvert : seul le jour change, ce qui est déjà écrit reste.
          const champ = document.querySelector('#reunions-formulaire input[name="jour"]');
          if (champ) champ.value = val;
          redessinerCalendrierReunions();
        } else {
          await ouvrirFormulaireReunion(val);
        }
        break;
      }
      case 'reunion-nouvelle':
        await ouvrirNouvelleReunion();
        break;
      case 'outils-plus':
        ouvrirOutilsPlus();
        break;
      case 'choix-outil':
        fermerOutilsPlus();
        if (val === 'reunion') await ouvrirNouvelleReunion();
        else if (val && val !== 'annuler') await ouvrirOnglet(val);
        break;
      case 'reunion-retirer': {
        const personne = [...document.querySelectorAll('#reunions-formulaire input[name="participants"]')].find((c) => c.value === val);
        if (personne) personne.checked = false;
        majChoixReunion();
        break;
      }
      case 'reunion-repondre-ouvrir':
        reunionEtat().reponseOuverte = id;
        await afficherOnglet();
        break;
      case 'reunion-repondre-fermer':
        reunionEtat().reponseOuverte = null;
        await afficherOnglet();
        break;
      case 'reunion-fermer':
        reunionEtat().formulaire = false;
        redessinerFormulaireReunion();
        redessinerCalendrierReunions();
        break;
      case 'reunion-tout':
        // Coche les personnes affichées par la recherche (toutes, si la recherche est vide).
        document.querySelectorAll('#reunion-resultats .choix-personne:not([hidden]) input[name="participants"]')
          .forEach((c) => { c.checked = true; });
        majChoixReunion();
        break;
      case 'supprimer-reunion':
        // Même confirmation que pour les autres suppressions : un premier clic demande la confirmation.
        if (el.dataset.confirme !== '1') {
          el.dataset.confirme = '1';
          el.textContent = 'Confirmer la suppression';
          break;
        }
        await etat.api.supprimerReunion(id);
        flash('Réunion supprimée.');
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
        flash('Demande supprimée.');
        await rendre();
        break;
    }
  } catch (e) {
    flash(messageUtilisateur(e), 'erreur');
    await afficherOnglet();
  }
});

document.addEventListener('change', async (ev) => {
  const el = ev.target;
  if (!['role', 'statut', 'destinataire'].includes(el.dataset.change)) return;
  try {
    if (el.dataset.change === 'role') {
      await etat.api.changerRole(el.dataset.id, el.value);
      flash('Rôle mis à jour.');
    } else if (el.dataset.change === 'statut') {
      await etat.api.changerStatutPersonnel(el.dataset.id, el.value);
      flash(el.value ? 'Statut mis à jour.' : 'Statut retiré.');
    } else {
      await etat.api.changerDestinataire(el.dataset.id, el.checked);
      flash(el.checked ? 'Personne désignée pour recevoir les demandes.' : 'Désignation retirée.');
    }
  } catch (e) {
    flash(messageUtilisateur(e), 'erreur');
  }
  await afficherOnglet();
});

// Réunions : une case cochée met à jour les puces ; le motif d’absence n’apparaît qu’en cas d’absence.
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.name === 'participants' && el.form?.dataset.form === 'creer-reunion') majChoixReunion();
  if (el.name === 'presence' && el.form?.dataset.form === 'repondre-reunion') {
    const motif = el.form.querySelector('.motif-reunion');
    if (motif) motif.hidden = el.value !== 'non';
  }
});
// La recherche ne doit pas envoyer le formulaire de création quand on appuie sur Entrée.
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.dataset?.input === 'recherche-reunion') ev.preventDefault();
});

// Heure du calendrier : l’heure proposée pour les prochains jours touchés, ou celle d’un jour déjà choisi.
// Pas de redessin ici : la liste affiche déjà la valeur choisie, et le champ garde le focus.
// Heures et motif de la demande de congé : gardés dans le brouillon. Une heure met à jour le décompte.
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.conge !== 'champ') return;
  brouillonConge()[el.dataset.val] = el.value;
  if (el.dataset.val !== 'motif') redessinerFormulaireConge();
});

document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.dispo === 'heure-defaut') dispoEtat().heure = el.value;
  if (el.dataset.dispo === 'heure') {
    const c = dispoEtat().creneaux.find((x) => x.jour === el.dataset.id);
    if (c) c.heure = el.value;
  }
});

// Relit à l’écran les lignes et blocs ouverts : c’est la référence au moment de redessiner la liste.
function memoriserOuvertures() {
  document.querySelectorAll('details[data-cle]').forEach((d) => {
    if (d.open) etat.ouvertes.add(d.dataset.cle);
    else etat.ouvertes.delete(d.dataset.cle);
  });
}

document.addEventListener('input', (ev) => {
  if (ev.target.dataset.input === 'recherche-reunion') return majRechercheReunion();
  if (ev.target.dataset.input !== 'filtre') return;
  memoriserOuvertures();
  etat.filtre = ev.target.value;
  const zone = document.getElementById('liste-membres');
  if (zone) zone.innerHTML = listePersonnes();
});

// Une ligne ou un bloc ouvert reste ouvert après chaque affichage : son état est gardé dans etat.ouvertes.
document.addEventListener('toggle', (ev) => {
  const el = ev.target;
  if (!(el instanceof HTMLDetailsElement) || !el.dataset.cle) return;
  if (el.open) etat.ouvertes.add(el.dataset.cle);
  else etat.ouvertes.delete(el.dataset.cle);
}, true);

// ---------- lien d'inscription (QR code affiché au travail) ----------
// Le QR code ouvre l'application avec « #inscription » : l'écran de création de compte s'affiche.
// Ce lien ne contient aucun secret ; il est nettoyé dès la lecture.
function lireLienInscription() {
  if (location.hash !== '#inscription') return false;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (_) { /* adresse non modifiable */ }
  return true;
}

// ---------- démarrage ----------
async function demarrer() {
  etat.api = await creerApi();
  const lien = lireLienInscription();
  if (location.hash === '#conges') {
    etat.onglet = 'conges'; // ouvert depuis une alerte sur le téléphone
    history.replaceState(null, '', location.pathname + location.search);
  }
  if (location.hash === '#reunions') {
    etat.onglet = 'reunions'; // ouvert depuis une alerte sur le téléphone
    history.replaceState(null, '', location.pathname + location.search);
  }
  etat.membre = await etat.api.session();
  // Ouvert depuis l’alerte : la convocation est lue, comme à l’ouverture de l’onglet (la pastille ne reste pas affichée).
  if (etat.membre && etat.onglet === 'reunions') await etat.api.marquerReunionsLues().catch(() => {});
  if (lien) {
    if (etat.membre) flash('Vous avez déjà un compte sur ce téléphone : c’est terminé, vous êtes connecté.');
    else etat.ecran = 'inscription';
  }
  await rendre();
  demarrerAvis();
  proposerInstallation();
  // La météo et les titres se remettent à jour pendant que l'onglet Info / météo est ouvert ; le contrôle a lieu toutes les 10 minutes.
  setInterval(() => { if (etat.membre && !etat.affiche && etat.onglet === 'info') actualiserInfos(); }, 10 * 60 * 1000);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

demarrer().catch((e) => {
  app.innerHTML = `<p class="erreur" style="margin:16px">Impossible de démarrer l’application : ${esc(messageUtilisateur(e))}</p>`;
});
