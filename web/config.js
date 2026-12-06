// Configuration. Tant que supabaseUrl est vide, l'application tourne en mode démonstration
// (données fictives, stockées dans le navigateur).
export const CONFIG = {
  entreprise: 'Cerp Dijon',         // nom de la société, affiché au-dessus du nom de l'application
  nomAppli: 'Espace CSE',          // nom provisoire, à remplacer
  supabaseUrl: '',                 // ex. 'https://xxxxxxxx.supabase.co'
  supabaseAnonKey: '',             // clé « anon public » du projet (jamais la clé service_role)
  domaineEmail: 'cse.invalid',     // domaine technique des comptes : identique dans la fonction admin-membres
  // Infos du jour, en haut de l'onglet Actualités. Météo : coordonnées des villes (Open-Meteo) et page Météo-France de chacune.
  meteo: {
    villes: [
      { nom: 'Dijon', latitude: 47.322, longitude: 5.041, lien: 'https://meteofrance.com/previsions-meteo-france/dijon/21000' },
      { nom: 'Besançon', latitude: 47.238, longitude: 6.024, lien: 'https://meteofrance.com/previsions-meteo-france/besancon/25000' },
      { nom: 'Auxerre', latitude: 47.797, longitude: 3.570, lien: 'https://meteofrance.com/previsions-meteo-france/auxerre/89000' },
      { nom: 'Nevers', latitude: 46.990, longitude: 3.160, lien: 'https://meteofrance.com/previsions-meteo-france/nevers/58000' },
      { nom: 'Chalon-sur-Saône', latitude: 46.781, longitude: 4.853, lien: 'https://meteofrance.com/previsions-meteo-france/chalon-sur-saone/71100' },
    ],
  },
  // Horoscope : lien vers un site extérieur, qui s'ouvre dans un nouvel onglet.
  horoscope: { libelle: '20 Minutes', lien: 'https://www.20minutes.fr/horoscope/' },
};
