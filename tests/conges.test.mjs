// Tests des règles de congés (web/conges.js). Lancement : node --test tests/conges.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  paques, joursFeries, estFerie, decompte, minutesAbsentes, erreurHeure, libelleDates, bilanDemande, grilleMois,
  libelleHeure, libelleJours, cle,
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
});

test('décompte : journée de 7 heures, pause déjeuner non décomptée', () => {
  assert.equal(minutesAbsentes(8 * 60 + 30, 16 * 60 + 30), 420);
  assert.equal(minutesAbsentes(12 * 60 + 30, 13 * 60 + 30), 0, 'la pause ne compte pas');
  assert.equal(decompte({ debut: '2026-12-28', fin: '2026-12-31' }), 4);
  assert.equal(decompte({ debut: '2027-01-18', fin: '2027-01-18', heureDebut: '11:00', heureFin: '16:30' }), 0.64);
  assert.equal(decompte({ debut: '2027-01-18', fin: '2027-01-18', heureDebut: '13:00', heureFin: '16:30' }), 0.43);
  assert.equal(decompte({ debut: '2027-01-18', fin: '2027-01-18', heureDebut: '12:30', heureFin: '13:30' }), 0);
  assert.equal(decompte({ debut: '2026-12-28', fin: '2026-12-30', heureDebut: '14:00', heureFin: '10:00' }), 1.57);
});

test('décompte : week-ends et jours fériés ne comptent pas', () => {
  assert.equal(decompte({ debut: '2026-12-24', fin: '2026-12-28' }), 2, 'jeudi 24 et lundi 28 seulement');
  assert.equal(decompte({ debut: '2026-12-25', fin: '2026-12-25' }), 0, 'jour férié');
  assert.equal(decompte({ debut: '2026-12-26', fin: '2026-12-27' }), 0, 'samedi et dimanche');
});

test('décompte : une période fermée ne compte pas', () => {
  const ferme = (k) => k >= '2026-12-14' && k <= '2026-12-18';
  assert.equal(decompte({ debut: '2026-12-14', fin: '2026-12-18', ferme }), 0);
  assert.equal(decompte({ debut: '2026-12-14', fin: '2026-12-21', ferme }), 1, 'seul le lundi 21 n’est pas fermé');
});

test('heures d’absence : quart d’heure, plage 8 h 30 à 16 h 30', () => {
  assert.equal(erreurHeure(''), '');
  assert.equal(erreurHeure('08:30'), '');
  assert.equal(erreurHeure('16:30'), '');
  assert.notEqual(erreurHeure('07:45'), '', 'avant 8 h 30');
  assert.notEqual(erreurHeure('16:45'), '', 'après 16 h 30');
  assert.notEqual(erreurHeure('11:10'), '', 'pas au quart d’heure');
  assert.notEqual(erreurHeure('11h00'), '', 'format incorrect');
  assert.equal(libelleHeure('11:00'), '11 h 00');
  assert.equal(libelleHeure('16:30'), '16 h 30');
});

test('libellés des dates et des nombres', () => {
  assert.equal(libelleDates({ debut: '2027-01-18', fin: '2027-01-18', heureDebut: '11:00', heureFin: '16:30' }),
    'le 18 janv. 2027, de 11 h 00 à 16 h 30');
  assert.equal(libelleDates({ debut: '2026-12-28', fin: '2026-12-31' }), 'du 28 au 31 déc. 2026');
  assert.equal(libelleDates({ debut: '2026-12-28', fin: '2026-12-31', heureDebut: '14:00' }),
    'du 28 déc. 2026 à partir de 14 h 00 au 31 déc. 2026');
  assert.equal(libelleDates({ debut: '2026-12-28' }), 'le 28 déc. 2026');
  assert.equal(libelleJours(0.64), '0,64 jour ouvré');
  assert.equal(libelleJours(4), '4 jours ouvrés');
  assert.equal(libelleJours(1), '1 jour ouvré');
});

test('bilan d’une demande : refus et messages', () => {
  const base = { aujourdhui: '2026-12-07' };
  assert.deepEqual(bilanDemande({ ...base, debut: '2026-12-28', fin: '2026-12-31' }), { nombre: 4, erreur: '' });
  assert.match(bilanDemande({ ...base, debut: '2026-12-01', fin: '2026-12-02' }).erreur, /passé/);
  assert.match(bilanDemande({ ...base, debut: '2027-01-18', heureDebut: '07:00' }).erreur, /8 h 30/);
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
