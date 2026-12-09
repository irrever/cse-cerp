// Congés : calendrier, horaires et décompte, partagés par l’écran et par les tests (tests/conges.test.mjs).
// Le décompte qui fait foi est celui de la base (fonction jours_ouvres, migrations 0010 puis 0016) : ce module le reproduit
// pour l’aperçu, et les tests vérifient qu’il donne le même résultat. Aucun accès au réseau ici.

// Heures d’absence : de 5 h 00 à 20 h 30, au quart d’heure. Aucune pause n’est retirée : chacun donne les heures qu’il travaille.
// Une journée compte 7 heures (420 minutes), base d’une absence partielle : à confirmer avec le CSE.
export const PLAGE_DEBUT = 5 * 60;
export const PLAGE_FIN = 20 * 60 + 30;
export const MINUTES_JOUR = 420;
export const PAS_HORAIRE = 15; // une heure d’absence se choisit au quart d’heure

export const TYPES_CONGE = { payes: 'Congés payés', sans: 'Congé sans solde' };
const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const JOURS_COURTS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

const deuxChiffres = (n) => String(n).padStart(2, '0');

// Heures proposées dans les menus « Absent de » et « Jusqu’à » : de 5 h 00 à 20 h 30, au quart d’heure (63 choix).
// Le menu ne propose que des heures valables, et il ne se remplit jamais tout seul.
export const HEURES = Array.from({ length: (PLAGE_FIN - PLAGE_DEBUT) / PAS_HORAIRE + 1 }, (_, i) => {
  const min = PLAGE_DEBUT + i * PAS_HORAIRE;
  return { valeur: `${deuxChiffres(Math.floor(min / 60))}:${deuxChiffres(min % 60)}`, libelle: `${Math.floor(min / 60)} h ${deuxChiffres(min % 60)}` };
});

// Dates en texte « AAAA-MM-JJ », comme dans la base. Les calculs se font à midi, pour éviter les décalages d’heure d’été.
export const cle = (annee, mois, jour) => `${annee}-${deuxChiffres(mois)}-${deuxChiffres(jour)}`;
export const cleDeDate = (d) => cle(d.getFullYear(), d.getMonth() + 1, d.getDate());
export const dateDeCle = (k) => new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, Number(k.slice(8, 10)), 12);
export const jourSuivant = (d) => { const n = new Date(d); n.setDate(n.getDate() + 1); return n; };
export const jourSemaine = (k) => dateDeCle(k).getDay(); // 0 = dimanche, 6 = samedi

// Dimanche de Pâques (algorithme de Meeus, Jones et Butcher), même calcul que la fonction paques() de la base.
export function paques(annee) {
  const a = annee % 19;
  const b = Math.floor(annee / 100);
  const c = annee % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31);
  const jour = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(annee, mois - 1, jour, 12);
}

// Les 11 jours fériés nationaux de l’année. Le 26 décembre et le Vendredi saint (Alsace-Moselle) ne sont pas comptés.
export function joursFeries(annee) {
  const dimanche = paques(annee);
  const apres = (n) => { const d = new Date(dimanche); d.setDate(d.getDate() + n); return cleDeDate(d); };
  return new Set([
    cle(annee, 1, 1), apres(1), cle(annee, 5, 1), cle(annee, 5, 8), apres(39), apres(50),
    cle(annee, 7, 14), cle(annee, 8, 15), cle(annee, 11, 1), cle(annee, 11, 11), cle(annee, 12, 25),
  ]);
}

const feriesParAnnee = new Map();
export function estFerie(k) {
  const annee = Number(k.slice(0, 4));
  if (!feriesParAnnee.has(annee)) feriesParAnnee.set(annee, joursFeries(annee));
  return feriesParAnnee.get(annee).has(k);
}

// « 11:00 » → 660 minutes ; vide → null ; mal écrit → NaN.
export function minutesDe(hhmm) {
  if (!hhmm) return null;
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm));
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

// « 11:00 » → « 11 h 00 », pour l’affichage.
export function libelleHeure(hhmm) {
  const min = minutesDe(hhmm);
  if (!Number.isFinite(min)) return '';
  return `${Math.floor(min / 60)} h ${deuxChiffres(min % 60)}`;
}

// Message si l’heure n’est pas une heure d’absence valable (5 h 00 à 20 h 30, au quart d’heure), sinon ''.
export function erreurHeure(hhmm) {
  if (!hhmm) return '';
  const min = minutesDe(hhmm);
  if (!Number.isFinite(min) || min < PLAGE_DEBUT || min > PLAGE_FIN || min % PAS_HORAIRE !== 0) {
    return 'Les heures d’absence vont de 5 h 00 à 20 h 30, au quart d’heure près.';
  }
  return '';
}

// Minutes d’absence entre deux heures (en minutes depuis minuit), dans la plage de 5 h 00 à 20 h 30. Aucune pause n’est retirée.
export function minutesAbsentes(debut, fin) {
  return Math.max(0, Math.min(PLAGE_FIN, fin) - Math.max(PLAGE_DEBUT, debut));
}

// Nombre de jours ouvrés d’une demande, arrondi à deux décimales. Sans heures, chaque jour ouvré compte pour 1.
// Les samedis sont des jours ouvrés (travaillés dans l’entreprise) ; les dimanches, jours fériés et jours fermés ne comptent pas.
// Avec des heures (une seule journée), l’absence se compte en heures sur 7 heures, sans dépasser un jour.
export function decompte({ debut, fin = '', heureDebut = '', heureFin = '', ferme = () => false }) {
  if (!debut) return 0;
  const dernier = fin || debut;
  const hd = minutesDe(heureDebut);
  const hf = minutesDe(heureFin);
  const partielle = dernier === debut && Number.isFinite(hd) && Number.isFinite(hf);
  let jours = 0;
  for (let d = dateDeCle(debut); cleDeDate(d) <= dernier; d = jourSuivant(d)) {
    const k = cleDeDate(d);
    if (jourSemaine(k) === 0 || estFerie(k) || ferme(k)) continue;
    jours += partielle ? Math.min(1, minutesAbsentes(hd, hf) / MINUTES_JOUR) : 1;
  }
  return Math.round(jours * 100) / 100;
}

export const formaterNombre = (n) => String(n).replace('.', ',');
export const libelleJours = (n) => `${formaterNombre(n)} ${n > 1 ? 'jours ouvrés' : 'jour ouvré'}`;

export const dateCourte = (k) => `${Number(k.slice(8, 10))} ${MOIS_COURTS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`;

// « de 11 h 00 à 16 h 30 », « à partir de 14 h 00 », « jusqu’à 10 h 00 », ou '' sans heure.
export function plageHoraire(heureDebut = '', heureFin = '') {
  if (heureDebut && heureFin) return `de ${libelleHeure(heureDebut)} à ${libelleHeure(heureFin)}`;
  if (heureDebut) return `à partir de ${libelleHeure(heureDebut)}`;
  if (heureFin) return `jusqu’à ${libelleHeure(heureFin)}`;
  return '';
}

// Période en clair : « le 18 janv. 2027, de 11 h 00 à 16 h 30 », « du 28 au 31 déc. 2026 ».
export function libelleDates({ debut, fin = '', heureDebut = '', heureFin = '' }) {
  const f = fin && fin !== debut ? fin : '';
  const heures = plageHoraire(heureDebut, heureFin);
  if (!f) return heures ? `le ${dateCourte(debut)}, ${heures}` : `le ${dateCourte(debut)}`;
  if (!heures && debut.slice(0, 7) === f.slice(0, 7)) return `du ${Number(debut.slice(8, 10))} au ${dateCourte(f)}`;
  const depart = heureDebut ? ` à partir de ${libelleHeure(heureDebut)}` : '';
  const retour = heureFin ? ` jusqu’à ${libelleHeure(heureFin)}` : '';
  return `du ${dateCourte(debut)}${depart} au ${dateCourte(f)}${retour}`;
}

// Bilan d’une demande saisie : le nombre de jours et, s’il y a lieu, le premier problème à signaler.
// Mêmes règles que demander_conge (migrations 0010 et 0016) ; la base refuse de toute façon ce qui ne passe pas.
export function bilanDemande({
  debut = '', fin = '', heureDebut = '', heureFin = '', partielle = false, aujourdhui, ferme = () => false, chevauche = () => false,
}) {
  const f = fin || debut;
  if (!debut) return { nombre: 0, erreur: partielle ? 'Touchez le jour de l’absence.' : 'Touchez le premier jour, puis le dernier.' };
  if (f < debut) return { nombre: 0, erreur: 'La date de fin doit être le jour du départ ou après.' };
  if (debut < aujourdhui) return { nombre: 0, erreur: 'On ne demande pas de congé pour un jour passé.' };
  // Absence de quelques heures (partielle) : un seul jour, et les deux heures sont obligatoires.
  if (partielle && f !== debut) return { nombre: 0, erreur: 'Une absence de quelques heures se demande pour un seul jour.' };
  if (partielle && (!heureDebut || !heureFin)) return { nombre: 0, erreur: 'Choisissez l’heure de départ et l’heure de retour.' };
  if (Boolean(heureDebut) !== Boolean(heureFin)) {
    return { nombre: 0, erreur: 'Donnez l’heure de début et l’heure de fin, ou aucune des deux.' };
  }
  if (heureDebut && f !== debut) {
    return { nombre: 0, erreur: 'Les heures ne se donnent que pour une seule journée : pour une absence partielle sur plusieurs jours, faites une demande par jour.' };
  }
  const erreur = erreurHeure(heureDebut) || erreurHeure(heureFin);
  if (erreur) return { nombre: 0, erreur };
  if (heureDebut && minutesDe(heureFin) <= minutesDe(heureDebut)) {
    return { nombre: 0, erreur: 'L’heure de retour doit être après l’heure de départ.' };
  }
  for (let d = dateDeCle(debut); cleDeDate(d) <= f; d = jourSuivant(d)) {
    if (ferme(cleDeDate(d))) return { nombre: 0, erreur: 'Cette période est fermée aux congés. Choisissez d’autres dates.' };
  }
  if (chevauche(debut, f)) return { nombre: 0, erreur: 'Vous avez déjà une demande sur ces dates.' };
  const nombre = decompte({ debut, fin: f, heureDebut, heureFin, ferme });
  if (nombre <= 0) return { nombre: 0, erreur: 'Aucun jour ouvré à demander : changez les dates ou les heures.' };
  return { nombre, erreur: '' };
}

// Cases d’un mois, lundi en premier : la date « AAAA-MM-JJ », ou null pour une case vide.
export function grilleMois(annee, mois) {
  const decalage = (new Date(annee, mois - 1, 1, 12).getDay() + 6) % 7;
  const nombre = new Date(annee, mois, 0).getDate();
  const cases = Array(decalage).fill(null);
  for (let jour = 1; jour <= nombre; jour++) cases.push(cle(annee, mois, jour));
  while (cases.length % 7 !== 0) cases.push(null);
  return cases;
}
