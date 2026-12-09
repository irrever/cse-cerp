// Tests des règles de congés (web/conges.js). Lancement : node --test tests/conges.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  paques, joursFeries, estFerie, decompte, minutesAbsentes, erreurHeure, libelleDates, bilanDemande, grilleMois,
  libelleHeure, libelleJours, cle, HEURES,
} from '../web/conges.js';

test('dimanche de Pâques', () => {
  const dateDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  assert.equal(dateDe(paques(2024)), '2024-03-31');
  assert.equal(dateDe(paques(2025)), '2025-04-20');
  assert.equal(dateDe(paques(2026)), '2026-04-05');
  assert.equal(dateDe(paques(2027)), '2027-03-28');
});

test('jours fériés 2026 : onze jours nationaux, Ascension et Pentecôte compris', () => {
  assert.deepEqual([...joursFeries(2026)].sort(), [
    '2026-01-01', '2026-04-06', '2026-05-01', '2026-05-08', '2026-05-14', '2026-05-25',
    '2026-07-14', '2026-08-15', '2026-11-01', '2026-11-11', '2026-12-25',
  ]);
  assert.equal(joursFeries(2027).size, 11);
  assert.ok(estFerie('2027-03-29'));
  assert.ok(!estFerie('2026-12-24'));
  assert.ok(!estFerie('2025-12-26'), '26 décembre : jour ouvré');
  assert.ok(!estFerie('2027-03-26'), 'Vendredi saint : jour ouvré');
});

test('décompte : une journée de 7 heures, aucune pause retirée', () => {
  assert.equal(minutesAbsentes(5 * 60, 20 * 60 + 30), 930, 'de 5 h 00 à 20 h 30');
  assert.equal(minutesAbsentes(12 * 60 + 30, 13 * 60 + 30), 60, 'la pause de midi n’est plus retirée');
  assert.equal(minutesAbsentes(9 * 60, 9 * 60), 0);
  assert.equal(decompte({ debut: '2026-12-28', fin: '2026-12-31' }), 4);
  assert.equal(decompte({ debut: '2027-01-18', fin: '2027-01-18', heureDebut: '11:00', heureFin: '16:30' }), 0.79, '330 min sur 420');
  assert.equal(decompte({ debut: '2027-01-18', fin: '2027-01-18', heureDebut: '13:00', heureFin: '16:30' }), 0.5, '210 min sur 420');
  assert.equal(decompte({ debut: '2027-01-18', fin: '2027-01-18', heureDebut: '12:30', heureFin: '13:30' }), 0.14, '60 min sur 420');
  assert.equal(decompte({ debut: '2027-01-18', fin: '2027-01-18', heureDebut: '14:00', heureFin: '20:30' }), 0.93, '390 min sur 420');
  assert.equal(decompte({ debut: '2027-01-18', fin: '2027-01-18', heureDebut: '05:00', heureFin: '20:30' }), 1, 'plus de 7 heures : plafonné à une journée');
});

test('décompte : dimanches, jours fériés, 26 décembre et Vendredi saint', () => {
  assert.equal(decompte({ debut: '2026-12-24', fin: '2026-12-28' }), 3, 'jeudi 24, samedi 26 et lundi 28 ; vendredi 25 férié, dimanche 27 non compté');
  assert.equal(decompte({ debut: '2026-12-25', fin: '2026-12-25' }), 0, 'jour férié');
  assert.equal(decompte({ debut: '2026-12-26', fin: '2026-12-27' }), 1, 'samedi compté, dimanche non');
  assert.equal(decompte({ debut: '2026-12-27', fin: '2026-12-27' }), 0, 'dimanche seul');
  assert.equal(decompte({ debut: '2025-12-26', fin: '2025-12-26' }), 1, '26 décembre : jour ouvré');
  assert.equal(decompte({ debut: '2027-03-26', fin: '2027-03-26' }), 1, 'Vendredi saint : jour ouvré');
  assert.equal(decompte({ debut: '2025-12-26', fin: '2025-12-26', heureDebut: '11:00', heureFin: '16:30' }), 0.79, 'heures un jour ouvré');
});

test('décompte : une période fermée ne compte pas', () => {
  const ferme = (k) => k >= '2026-12-14' && k <= '2026-12-18';
  assert.equal(decompte({ debut: '2026-12-14', fin: '2026-12-18', ferme }), 0);
  assert.equal(decompte({ debut: '2026-12-14', fin: '2026-12-21', ferme }), 2, 'le samedi 19 et le lundi 21 ne sont pas fermés');
});

test('heures d’absence : quart d’heure, plage 5 h 00 à 20 h 30', () => {
  assert.equal(erreurHeure(''), '');
  assert.equal(erreurHeure('05:00'), '');
  assert.equal(erreurHeure('20:30'), '');
  assert.notEqual(erreurHeure('04:30'), '', 'avant 5 h 00');
  assert.match(erreurHeure('04:30'), /5 h 00 à 20 h 30/);
  assert.notEqual(erreurHeure('20:45'), '', 'après 20 h 30');
  assert.notEqual(erreurHeure('11:10'), '', 'pas au quart d’heure');
  assert.notEqual(erreurHeure('11h00'), '', 'format incorrect');
  assert.equal(libelleHeure('05:00'), '5 h 00');
  assert.equal(libelleHeure('11:00'), '11 h 00');
  assert.equal(libelleHeure('20:30'), '20 h 30');
});

test('libellés des dates et des nombres', () => {
  assert.equal(libelleDates({ debut: '2027-01-18', fin: '2027-01-18', heureDebut: '11:00', heureFin: '16:30' }),
    'le 18 janv. 2027, de 11 h 00 à 16 h 30');
  assert.equal(libelleDates({ debut: '2026-12-28', fin: '2026-12-31' }), 'du 28 au 31 déc. 2026');
  assert.equal(libelleDates({ debut: '2026-12-28' }), 'le 28 déc. 2026');
  assert.equal(libelleJours(0.79), '0,79 jour ouvré');
  assert.equal(libelleJours(4), '4 jours ouvrés');
  assert.equal(libelleJours(1), '1 jour ouvré');
});

test('bilan d’une demande : refus et messages', () => {
  const base = { aujourdhui: '2026-12-07' };
  assert.deepEqual(bilanDemande({ ...base, debut: '2026-12-28', fin: '2026-12-31' }), { nombre: 4, erreur: '' });
  assert.deepEqual(bilanDemande({ ...base, debut: '2026-12-26' }), { nombre: 1, erreur: '' }, 'un samedi se demande');
  assert.match(bilanDemande({ ...base, debut: '2026-12-27' }).erreur, /Aucun jour ouvré/, 'un dimanche seul ne se demande pas');
  assert.deepEqual(bilanDemande({ ...base, debut: '2027-01-18', heureDebut: '11:00', heureFin: '16:30' }), { nombre: 0.79, erreur: '' });
  assert.match(bilanDemande({ ...base, debut: '2026-12-01', fin: '2026-12-02' }).erreur, /passé/);
  assert.match(bilanDemande({ ...base, debut: '2027-01-18', heureDebut: '04:30', heureFin: '16:30' }).erreur, /5 h 00/);
  assert.match(bilanDemande({ ...base, debut: '2027-01-18', heureDebut: '11:00' }).erreur, /Donnez l’heure de début et l’heure de fin/);
  assert.match(bilanDemande({ ...base, debut: '2026-12-28', fin: '2026-12-30', heureDebut: '14:00', heureFin: '16:30' }).erreur, /une seule journée/);
  assert.match(bilanDemande({ ...base, debut: '2027-01-18', heureDebut: '15:00', heureFin: '14:00' }).erreur, /après l’heure de départ/);
  assert.match(bilanDemande({ ...base, debut: '2026-12-15', fin: '2026-12-16', ferme: (k) => k >= '2026-12-14' && k <= '2026-12-27' }).erreur, /fermée/);
  assert.match(bilanDemande({ ...base, debut: '2026-12-29', fin: '2027-01-02', chevauche: () => true }).erreur, /déjà une demande/);
  assert.match(bilanDemande({ ...base, debut: '2027-01-01', fin: '2027-01-01' }).erreur, /Aucun jour ouvré/);
  assert.match(bilanDemande({ ...base, debut: '' }).erreur, /premier jour/);
});

test('grille du mois : lundi en premier, décalage correct', () => {
  const cases = grilleMois(2026, 12);
  assert.equal(cases.length % 7, 0);
  assert.equal(cases[0], null, '1er décembre 2026 : un mardi');
  assert.equal(cases[1], '2026-12-01');
  assert.equal(cases.filter(Boolean).length, 31);
  assert.equal(cle(2026, 12, 7), '2026-12-07');
});

test('heures au menu : 63 choix, de 5 h 00 à 20 h 30, au quart d’heure', () => {
  assert.equal(HEURES.length, 63);
  assert.deepEqual(HEURES[0], { valeur: '05:00', libelle: '5 h 00' });
  assert.deepEqual(HEURES[25], { valeur: '11:15', libelle: '11 h 15' });
  assert.deepEqual(HEURES[62], { valeur: '20:30', libelle: '20 h 30' });
  for (const h of HEURES) assert.equal(erreurHeure(h.valeur), '', h.valeur);
});

test('absence de quelques heures : un seul jour, les deux heures obligatoires', () => {
  const base = { aujourdhui: '2026-12-07', partielle: true };
  assert.match(bilanDemande({ ...base, debut: '' }).erreur, /jour de l’absence/);
  assert.match(bilanDemande({ ...base, debut: '2027-01-18' }).erreur, /Choisissez l’heure de départ et l’heure de retour/);
  assert.match(bilanDemande({ ...base, debut: '2027-01-18', heureDebut: '11:00' }).erreur, /Choisissez l’heure de départ et l’heure de retour/);
  assert.match(bilanDemande({ ...base, debut: '2027-01-18', fin: '2027-01-19', heureDebut: '11:00', heureFin: '16:30' }).erreur, /un seul jour/);
  assert.deepEqual(bilanDemande({ ...base, debut: '2027-01-18', heureDebut: '11:30', heureFin: '16:00' }), { nombre: 0.64, erreur: '' }, '270 min sur 420');
  assert.deepEqual(bilanDemande({ ...base, debut: '2026-12-26', heureDebut: '09:00', heureFin: '12:00' }), { nombre: 0.43, erreur: '' }, 'un samedi se compte en heures comme un autre jour');
  assert.match(bilanDemande({ ...base, debut: '2027-01-18', heureDebut: '16:00', heureFin: '11:30' }).erreur, /après l’heure de départ/);
});
