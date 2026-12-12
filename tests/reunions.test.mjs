import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../web/reunions.js';

// 11 décembre 2026, 8 h, heure locale : la date de référence des tests.
const maintenant = new Date(2026, 11, 11, 8, 0);
const quand = new Date(2026, 11, 11, 10, 14).toISOString();

const saisie = (surcharge = {}) => ({
  titre: 'Préparation du Conseil CSE', jour: '2026-12-22', heureDebut: '09:00', heureFin: '10:30',
  lieu: 'Salle du conseil', ordre_du_jour: 'Budget\n\n  Calendrier  ', participants: ['a', 'b', 'a'], ...surcharge,
});

test('estJour n’accepte qu’une date qui existe', () => {
  assert.equal(R.estJour('2026-12-22'), true);
  assert.equal(R.estJour('2026-02-31'), false);
  assert.equal(R.estJour('2026-12-1'), false);
  assert.equal(R.estJour(''), false);
  assert.equal(R.estJour(undefined), false);
});

test('composerReunion renvoie la réunion prête à partir, sans doublon dans les personnes', () => {
  const r = R.composerReunion(saisie(), maintenant);
  assert.equal(r.titre, 'Préparation du Conseil CSE');
  assert.equal(r.lieu, 'Salle du conseil');
  assert.equal(r.ordre_du_jour, 'Budget\n\n  Calendrier');
  assert.equal(r.debut, new Date(2026, 11, 22, 9, 0).toISOString());
  assert.equal(r.fin, new Date(2026, 11, 22, 10, 30).toISOString());
  assert.deepEqual(r.participants, ['a', 'b']);
});

test('sans lieu, ordre du jour ni heure de fin, ces champs restent vides', () => {
  const r = R.composerReunion(saisie({ lieu: '  ', ordre_du_jour: '', heureFin: '' }), maintenant);
  assert.equal(r.lieu, null);
  assert.equal(r.ordre_du_jour, null);
  assert.equal(r.fin, null);
});

test('composerReunion refuse la saisie avec les messages en français, dans l’ordre des contrôles', () => {
  const cas = [
    [saisie({ titre: '  ' }), 'Donnez un objet à la réunion.'],
    [saisie({ titre: 'x'.repeat(151) }), 'L’objet compte 150 caractères au plus.'],
    [saisie({ lieu: 'x'.repeat(201) }), 'Le lieu compte 200 caractères au plus.'],
    [saisie({ ordre_du_jour: 'x'.repeat(3001) }), 'L’ordre du jour compte 3000 caractères au plus.'],
    [saisie({ jour: '2026-02-31' }), 'Choisissez le jour de la réunion.'],
    [saisie({ heureDebut: '' }), 'Indiquez l’heure de début.'],
    [saisie({ heureFin: '25:00' }), 'L’heure de fin n’est pas valable.'],
    [saisie({ jour: '2026-12-10' }), 'La réunion doit être prévue dans le futur.'],
    [saisie({ heureFin: '08:30' }), 'L’heure de fin doit être après l’heure de début.'],
    [saisie({ participants: [] }), 'Choisissez au moins une personne convoquée.'],
  ];
  for (const [donnees, message] of cas) {
    assert.throws(() => R.composerReunion(donnees, maintenant), { message });
  }
});

test('lignesOrdre garde un point par ligne, sans lignes vides', () => {
  assert.deepEqual(R.lignesOrdre('  Budget \n\n Calendrier\n'), ['Budget', 'Calendrier']);
  assert.deepEqual(R.lignesOrdre(null), []);
});

test('libelleCreneau donne le jour, la plage horaire, et seulement l’heure de début sans fin', () => {
  const debut = new Date(2026, 11, 28, 9, 0).toISOString();
  const fin = new Date(2026, 11, 28, 10, 30).toISOString();
  assert.equal(R.libelleCreneau(debut, fin), 'Lundi 28 décembre 2026, de 9 h 00 à 10 h 30');
  assert.equal(R.libelleCreneau(debut), 'Lundi 28 décembre 2026, à 9 h 00');
});

test('la recherche ignore accents et majuscules, et accepte les mots dans le désordre', () => {
  assert.equal(R.correspondNom('Élodie Martin', 'elo'), true);
  assert.equal(R.correspondNom('Élodie Martin', 'MARTIN élodie'), true);
  assert.equal(R.correspondNom('Élodie Martin', 'elodie dupont'), false);
  assert.equal(R.correspondNom('Élodie Martin', '   '), true);
  assert.equal(R.correspond({ prenom: 'Œdipe', nom: 'Roux' }, 'oedipe'), true);
});

test('libelleLecture et libelleReponse disent ce qui a été lu et répondu', () => {
  assert.equal(R.libelleLecture(null), 'Pas encore lue');
  assert.equal(R.libelleLecture(quand), 'Lue le 11 déc. à 10 h 14');
  assert.equal(R.libelleReponse({ reponse: true, repondu_le: quand }), 'Présence confirmée, le 11 déc. à 10 h 14');
  assert.equal(R.libelleReponse({ reponse: true }), 'Présence confirmée');
  assert.equal(R.libelleReponse({ reponse: false, motif: 'formation obligatoire' }), 'Absence : formation obligatoire');
  assert.equal(R.libelleReponse({ reponse: null }), 'Pas encore de réponse');
  assert.equal(R.classeReponse({ reponse: true }), 'presence');
  assert.equal(R.classeReponse({ reponse: false }), 'absence');
  assert.equal(R.classeReponse({ reponse: null }), 'attente');
});

test('on ne répond qu’avant le début de la réunion', () => {
  assert.equal(R.peutRepondre(new Date(2026, 11, 22, 9).toISOString(), maintenant), true);
  assert.equal(R.peutRepondre(new Date(2026, 11, 10, 9).toISOString(), maintenant), false);
});

test('une absence exige un motif ; une présence n’en garde pas', () => {
  assert.deepEqual(R.validerReponse({ presence: true, motif: 'ignoré' }), { presence: true, motif: null });
  assert.deepEqual(R.validerReponse({ presence: false, motif: '  formation  ' }), { presence: false, motif: 'formation' });
  assert.throws(() => R.validerReponse({ presence: false, motif: '   ' }), { message: 'Indiquez le motif de votre absence.' });
  assert.throws(() => R.validerReponse({ presence: null, motif: '' }), { message: 'Indiquez si vous serez présent.' });
  assert.throws(
    () => R.validerReponse({ presence: false, motif: 'x'.repeat(501) }),
    { message: 'Le motif compte 500 caractères au plus.' },
  );
});

test('composerReponse lit les choix du formulaire', () => {
  assert.deepEqual(R.composerReponse({ presence: 'oui', motif: '' }), { presence: true, motif: null });
  assert.deepEqual(R.composerReponse({ presence: 'non', motif: 'rendez-vous' }), { presence: false, motif: 'rendez-vous' });
  assert.throws(() => R.composerReponse({ presence: null, motif: '' }), { message: 'Indiquez si vous serez présent.' });
});

test('resumeReponses compte présences, absences, sans réponse et convocations non lues', () => {
  const reponses = [
    { reponse: true, lu_le: quand },
    { reponse: false, motif: 'formation', lu_le: quand },
    { reponse: null, lu_le: null },
    { reponse: null, lu_le: quand },
  ];
  assert.deepEqual(R.resumeReponses(reponses), { presences: 1, absences: 1, sansReponse: 2, nonLues: 1 });
  assert.deepEqual(R.resumeReponses(), { presences: 0, absences: 0, sansReponse: 0, nonLues: 0 });
});

test('libelleParticipants dit combien de personnes sont présentes sur combien de convoquées', () => {
  assert.equal(R.libelleParticipants([]), 'Aucune personne convoquée');
  assert.equal(R.libelleParticipants([{ reponse: null }]), '0 présent sur 1 convoqué');
  assert.equal(R.libelleParticipants([{ reponse: true }, { reponse: false }, { reponse: null }]), '1 présent sur 3 convoqués');
  assert.equal(R.libelleParticipants([{ reponse: true }, { reponse: true }]), '2 présents sur 2 convoqués');
});
