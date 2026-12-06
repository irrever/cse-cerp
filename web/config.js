// Configuration. Tant que supabaseUrl est vide, l'application tourne en mode démonstration
// (données fictives, stockées dans le navigateur).
export const CONFIG = {
  entreprise: 'Cerp Dijon',         // nom de la société, affiché au-dessus du nom de l'application
  nomAppli: 'Espace CSE',          // nom provisoire, à remplacer
  supabaseUrl: '',                 // ex. 'https://xxxxxxxx.supabase.co'
  supabaseAnonKey: '',             // clé « anon public » du projet (jamais la clé service_role)
  domaineEmail: 'cse.invalid',     // domaine technique des comptes : identique dans la fonction admin-membres
  // Onglet « Info / météo », dans cet ordre : à la une, météo, horoscope.
  // À la une : titres d'un flux RSS public, lu directement depuis le navigateur ; un clic ouvre l'article sur le site.
  actualites: {
    libelle: 'franceinfo',
    lien: 'https://www.franceinfo.fr/',
    flux: 'https://www.franceinfo.fr/titres.rss',
    nombre: 3,
  },
  // Force Ouvrière, en bas de l'onglet Actualités, après les actualités du CSE : les trois articles les plus récents (titre, lien, date, photo) sont
  // relevés dans le fichier `donnees` par scripts/actualiser-force-ouvriere.py. Accord de Force Ouvrière pour utiliser
  // son site, déclaré par le CSE : à conserver par écrit.
  forceOuvriere: {
    libelle: 'Force Ouvrière',
    lien: 'https://www.force-ouvriere.fr/',
    donnees: 'force-ouvriere.json',
  },
  // Météo : coordonnées des villes (Open-Meteo) et page Météo-France de chacune.
  meteo: {
    villes: [
      { nom: 'Dijon', latitude: 47.322, longitude: 5.041, lien: 'https://meteofrance.com/previsions-meteo-france/dijon/21000' },
      { nom: 'Beaune', latitude: 47.026, longitude: 4.840, lien: 'https://meteofrance.com/previsions-meteo-france/beaune/21200' },
      { nom: 'Avallon', latitude: 47.492, longitude: 3.910, lien: 'https://meteofrance.com/previsions-meteo-france/avallon/89200' },
      { nom: 'Langres', latitude: 47.864, longitude: 5.334, lien: 'https://meteofrance.com/previsions-meteo-france/langres/52200' },
      { nom: 'Chaumont', latitude: 48.110, longitude: 5.139, lien: 'https://meteofrance.com/previsions-meteo-france/chaumont/52000' },
      { nom: 'Dole', latitude: 47.092, longitude: 5.489, lien: 'https://meteofrance.com/previsions-meteo-france/dole/39100' },
      { nom: 'Châtillon-sur-Seine', latitude: 47.862, longitude: 4.569, lien: 'https://meteofrance.com/previsions-meteo-france/chatillon-sur-seine/21400' },
    ],
  },
  // Horoscope : horoscope.fr ne publie pas de flux. L'application ne montre que des liens vers les pages du jour,
  // qui s'ouvrent dans un nouvel onglet ; aucun texte d'horoscope n'est copié.
  horoscope: {
    libelle: 'horoscope.fr',
    lien: 'https://www.horoscope.fr/horoscopes/aujourdhui',
    signes: [
      { nom: 'Bélier', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/belier' },
      { nom: 'Taureau', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/taureau' },
      { nom: 'Gémeaux', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/gemeaux' },
      { nom: 'Cancer', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/cancer' },
      { nom: 'Lion', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/lion' },
      { nom: 'Vierge', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/vierge' },
      { nom: 'Balance', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/balance' },
      { nom: 'Scorpion', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/scorpion' },
      { nom: 'Sagittaire', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/sagittaire' },
      { nom: 'Capricorne', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/capricorne' },
      { nom: 'Verseau', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/verseau' },
      { nom: 'Poissons', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/poissons' },
    ],
  },
};
