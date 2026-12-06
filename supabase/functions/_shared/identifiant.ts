// Identifiant technique d'une personne : « nom.prenom », en minuscules, sans accent, espace ni signe.
// Il retrouve la personne sur la liste et sert d'identifiant de connexion.
// Doit rester identique à identifiantDe() dans web/app.js.
const radical = (v: string): string =>
  v
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export function identifiantDe(nom: string, prenom: string): string {
  const n = radical(nom);
  const p = radical(prenom);
  return n && p ? `${n}.${p}` : '';
}
