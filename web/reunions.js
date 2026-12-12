// Espace CSE : réunions (statut Directeur). Fonctions pures : l'application les utilise, et les tests aussi.
// La base refait les mêmes contrôles (migration 0018_reunions.sql) : ce module évite seulement les allers-retours inutiles.
import * as Conges from './conges.js';

export const TITRE_MAX = 150;
export const LIEU_MAX = 200;
export const ORDRE_MAX = 3000;
export const MOTIF_MAX = 500;

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;

// Vrai pour une date « AAAA-MM-JJ » qui existe vraiment (le 31 février n'existe pas).
export function estJour(jour) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(jour ?? ''))) return false;
  return Conges.cleDeDate(Conges.dateDeCle(jour)) === jour;
}

// Lit ce qui a été saisi et renvoie la réunion telle qu'elle part vers la base ; sinon lève une erreur en français.
export function composerReunion(saisie, maintenant = new Date()) {
  const titre = String(saisie.titre ?? '').trim();
  const lieu = String(saisie.lieu ?? '').trim();
  const ordre = String(saisie.ordre_du_jour ?? '').trim();
  const jour = String(saisie.jour ?? '');
  const heureDebut = String(saisie.heureDebut ?? '');
  const heureFin = String(saisie.heureFin ?? '');
  const participants = [...new Set(saisie.participants ?? [])];

  if (!titre) throw new Error('Donnez un objet à la réunion.');
  if ([...titre].length > TITRE_MAX) throw new Error(`L’objet compte ${TITRE_MAX} caractères au plus.`);
  if ([...lieu].length > LIEU_MAX) throw new Error(`Le lieu compte ${LIEU_MAX} caractères au plus.`);
  if ([...ordre].length > ORDRE_MAX) throw new Error(`L’ordre du jour compte ${ORDRE_MAX} caractères au plus.`);
  if (!estJour(jour)) throw new Error('Choisissez le jour de la réunion.');
  if (!HEURE.test(heureDebut)) throw new Error('Indiquez l’heure de début.');
  if (heureFin && !HEURE.test(heureFin)) throw new Error('L’heure de fin n’est pas valable.');
  const debut = new Date(`${jour}T${heureDebut}:00`);
  const fin = heureFin ? new Date(`${jour}T${heureFin}:00`) : null;
  if (debut <= maintenant) throw new Error('La réunion doit être prévue dans le futur.');
  if (fin && fin <= debut) throw new Error('L’heure de fin doit être après l’heure de début.');
  if (participants.length === 0) throw new Error('Choisissez au moins une personne convoquée.');
  return {
    titre,
    lieu: lieu || null,
    ordre_du_jour: ordre || null,
    debut: debut.toISOString(),
    fin: fin ? fin.toISOString() : null,
    participants,
  };
}

// Les points de l'ordre du jour : une ligne par point, sans lignes vides.
export const lignesOrdre = (texte) => String(texte ?? '').split('\n').map((l) => l.trim()).filter(Boolean);

// Jour local (AAAA-MM-JJ) d'une date reçue de la base : c'est ce jour-là que la réunion apparaît dans le calendrier.
export const cleJour = (iso) => Conges.cleDeDate(new Date(iso));

// « Lundi 28 décembre 2026, de 9 h 00 à 10 h 30 » ; sans heure de fin : « Lundi 28 décembre 2026, à 9 h 00 ».
export function libelleCreneau(debut, fin = null) {
  const d = new Date(debut);
  const jour = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const heure = (x) => `${x.getHours()} h ${String(x.getMinutes()).padStart(2, '0')}`;
  const plage = fin ? `de ${heure(d)} à ${heure(new Date(fin))}` : `à ${heure(d)}`;
  return `${jour.charAt(0).toUpperCase()}${jour.slice(1)}, ${plage}`;
}

// Recherche de personnes : sans accents ni majuscules. Chaque mot tapé doit se trouver dans « prénom nom ».
export function sansAccents(texte) {
  return String(texte ?? '')
    .replace(/œ/gi, 'oe').replace(/æ/gi, 'ae')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}
export function correspondNom(nomComplet, recherche) {
  const cible = sansAccents(nomComplet);
  return sansAccents(recherche).split(/\s+/).filter(Boolean).every((mot) => cible.includes(mot));
}
export const correspond = (personne, recherche) => correspondNom(`${personne?.prenom ?? ''} ${personne?.nom ?? ''}`, recherche);

// « 11 déc. à 10 h 14 » : jour et heure d’un moment reçu de la base, en heure locale.
export function libelleMoment(iso) {
  const d = new Date(iso);
  const jour = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `${jour} à ${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
}
// « Lue le 11 déc. à 10 h 14 », ou « Pas encore lue ».
export const libelleLecture = (lu) => (lu ? `Lue le ${libelleMoment(lu)}` : 'Pas encore lue');
// Ce qu’une personne convoquée a répondu : présence (avec l’heure), absence (avec son motif), ou rien encore.
export function libelleReponse(x) {
  if (x.reponse === true) return x.repondu_le ? `Présence confirmée, le ${libelleMoment(x.repondu_le)}` : 'Présence confirmée';
  if (x.reponse === false) return x.motif ? `Absence : ${x.motif}` : 'Absence';
  return 'Pas encore de réponse';
}
// Classe CSS de la réponse : presence, absence ou attente.
export const classeReponse = (x) => (x.reponse === true ? 'presence' : x.reponse === false ? 'absence' : 'attente');
// On ne répond qu’avant le début de la réunion.
export const peutRepondre = (debut, maintenant = new Date()) => new Date(debut) > maintenant;

// Réponse à une convocation : présence, ou absence avec un motif obligatoire. Lève une erreur en français sinon.
export function validerReponse({ presence, motif }) {
  if (typeof presence !== 'boolean') throw new Error('Indiquez si vous serez présent.');
  const texte = String(motif ?? '').trim();
  if (!presence && !texte) throw new Error('Indiquez le motif de votre absence.');
  if ([...texte].length > MOTIF_MAX) throw new Error(`Le motif compte ${MOTIF_MAX} caractères au plus.`);
  return { presence, motif: presence ? null : texte };
}
// Saisie du formulaire : « oui » ou « non » pour la présence.
export function composerReponse(saisie) {
  const presence = saisie.presence === 'oui' ? true : saisie.presence === 'non' ? false : null;
  return validerReponse({ presence, motif: saisie.motif });
}

// Résumé pour la personne qui organise : présences, absences, sans réponse, et convocations non lues.
export function resumeReponses(reponses = []) {
  return {
    presences: reponses.filter((x) => x.reponse === true).length,
    absences: reponses.filter((x) => x.reponse === false).length,
    sansReponse: reponses.filter((x) => x.reponse !== true && x.reponse !== false).length,
    nonLues: reponses.filter((x) => !x.lu_le).length,
  };
}

// Le nombre de participants, en clair : « 3 présents sur 5 convoqués ». Sans personne convoquée, une phrase le dit.
export function libelleParticipants(reponses = []) {
  const total = reponses.length;
  if (total === 0) return 'Aucune personne convoquée';
  const { presences } = resumeReponses(reponses);
  return `${presences} présent${presences > 1 ? 's' : ''} sur ${total} convoqué${total > 1 ? 's' : ''}`;
}
