// Configuration. Tant que supabaseUrl est vide, l'application tourne en mode démonstration
// (données fictives, stockées dans le navigateur).
export const CONFIG = {
  logo: 'logo-cerp.png',            // logo de la société, affiché dans l'en-tête (fichier du dossier web)
  nomAppli: 'Espace CSE',          // nom provisoire, à remplacer ; lu par les lecteurs d'écran et utilisé au partage
  supabaseUrl: 'https://yaxcialhcsuzoeyacprr.supabase.co', // projet « espace-cse » (Supabase, région West EU, Irlande)
  supabaseAnonKey: 'sb_publishable_BumyiFuNXoY3RrI67ZOSbA_NVSq5BwH', // clé publique (« publishable ») : sans danger dans le navigateur ; jamais la clé secrète ni service_role
  domaineEmail: 'cse.invalid',     // domaine technique des comptes : identique dans la fonction admin-membres
  // Clé publique des alertes sur le téléphone (VAPID). Vide : les alertes sont désactivées, le reste marche.
  // Elle est créée une fois par scripts/generer-cles-push.mjs, qui affiche la valeur à coller ici (sans la clé privée).
  vapidPublicKey: 'BDbFNNECDQ_OYT2JuB0WWyr3ZY9-OR0sOtypYIxzi_yJ-7Ir4sSt0IQebiARw2Oqg_4w6KR8-bdp8sfMR5rCFow',
  // Onglet « Info / météo », dans cet ordre : météo, agenda et sport régional, à la une, horoscope.
  // À la une : titres d'un flux RSS public, lu directement depuis le navigateur ; un clic ouvre l'article sur le site.
  actualites: {
    libelle: 'franceinfo',
    lien: 'https://www.franceinfo.fr/',
    flux: 'https://www.franceinfo.fr/titres.rss',
    nombre: 3,
  },
  // Agenda et sport régional, juste après la météo : deux liens vers des sites extérieurs, qui s'ouvrent dans un nouvel onglet.
  // L'appli ne lit ni ne copie rien sur ces sites : leurs conditions d'utilisation réservent la collecte automatisée de leurs contenus à un accord écrit.
  regional: {
    agenda: { libelle: 'Jondi', lien: 'https://jondi.fr/evenements/mois/' },
    sport: { libelle: 'Le Bien Public', lien: 'https://www.bienpublic.com/sport' },
  },
  // Force Ouvrière, en bas de l'onglet Actualités, après les actualités du CSE : trois articles (titre, lien, date, photo), dont le plus récent en tête et deux autres qui tournent, sont
  // relevés dans le fichier `donnees` par scripts/actualiser-force-ouvriere.py. Accord de Force Ouvrière pour utiliser
  // son site, déclaré par le CSE : à conserver par écrit.
  forceOuvriere: {
    libelle: 'Force Ouvrière',
    lien: 'https://www.force-ouvriere.fr/',
    donnees: 'force-ouvriere.json',
  },
  // Avantage CSE : la boutique de notre partenaire s’affiche dans l’onglet, pour la parcourir sans quitter l’appli.
  // Sans offre publiée, elle occupe toute la hauteur entre l’en-tête et la barre du bas ; seule la boutique défile. Avec des offres,
  // elle garde une hauteur fixe et les offres s’affichent en dessous. Un bouton l’ouvre dans un nouvel onglet.
  // Accord d’Accès Culture pour afficher sa boutique dans l’appli : validé.
  siteOffres: {
    libelle: 'Culture', // nom affiché au-dessus de la boutique (nom complet du partenaire : Accès Culture)
    lien: 'https://acces-culture.fr/boutique',
    // Bandeau affiché en haut de l’onglet Avantage CSE, au-dessus de la boutique. « J’ai compris » le retire sur cet appareil ;
    // changer « version » le fait réapparaître une fois, sur chaque appareil.
    information: {
      version: '1',
      titre: 'Le prix affiché n’est pas celui que vous paierez',
      texte: [
        'Les prix affichés sur la boutique ne tiennent pas compte de l’avantage CSE. Rapprochez-vous de votre CSE.',
      ],
    },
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
      { nom: 'Gray', latitude: 47.446, longitude: 5.592, lien: 'https://meteofrance.com/previsions-meteo-france/gray/70100' },
    ],
  },
  // Horoscope : horoscope.fr ne publie pas de flux. L'application ne montre que des liens vers les pages du jour,
  // qui s'ouvrent dans un nouvel onglet ; aucun texte d'horoscope n'est copié.
  // symbole : glyphe du signe (︎ demande l'affichage en texte) ; debut et fin : dates de la période, en abrégé.
  horoscope: {
    libelle: 'horoscope.fr',
    lien: 'https://www.horoscope.fr/horoscopes/aujourdhui',
    signes: [
      { nom: 'Bélier', symbole: '♈︎', debut: '21 mars', fin: '19 avril', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/belier' },
      { nom: 'Taureau', symbole: '♉︎', debut: '20 avril', fin: '20 mai', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/taureau' },
      { nom: 'Gémeaux', symbole: '♊︎', debut: '21 mai', fin: '20 juin', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/gemeaux' },
      { nom: 'Cancer', symbole: '♋︎', debut: '21 juin', fin: '22 juil.', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/cancer' },
      { nom: 'Lion', symbole: '♌︎', debut: '23 juil.', fin: '22 août', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/lion' },
      { nom: 'Vierge', symbole: '♍︎', debut: '23 août', fin: '22 sept.', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/vierge' },
      { nom: 'Balance', symbole: '♎︎', debut: '23 sept.', fin: '22 oct.', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/balance' },
      { nom: 'Scorpion', symbole: '♏︎', debut: '23 oct.', fin: '21 nov.', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/scorpion' },
      { nom: 'Sagittaire', symbole: '♐︎', debut: '22 nov.', fin: '21 déc.', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/sagittaire' },
      { nom: 'Capricorne', symbole: '♑︎', debut: '22 déc.', fin: '19 janv.', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/capricorne' },
      { nom: 'Verseau', symbole: '♒︎', debut: '20 janv.', fin: '18 févr.', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/verseau' },
      { nom: 'Poissons', symbole: '♓︎', debut: '19 févr.', fin: '20 mars', lien: 'https://www.horoscope.fr/horoscopes/aujourdhui/poissons' },
    ],
  },
  // Congés : quand une demande est acceptée, le salarié voit sous la réponse un bouton « Ouvrir webplace » (la page RH),
  // qui s’ouvre dans un nouvel onglet. Adresse publique, lisible dans le code publié comme le reste de cette configuration.
  conges: {
    webplace: 'https://cerp-rhpi.cegid.com/webplace/rhpi_crm.jsp',
  },
};
