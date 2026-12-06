// Configuration. Tant que supabaseUrl est vide, l'application tourne en mode démonstration
// (données fictives, stockées dans le navigateur).
export const CONFIG = {
  entreprise: 'Cerp Dijon',         // nom de la société, affiché au-dessus du nom de l'application
  nomAppli: 'Espace CSE',          // nom provisoire, à remplacer
  supabaseUrl: '',                 // ex. 'https://xxxxxxxx.supabase.co'
  supabaseAnonKey: '',             // clé « anon public » du projet (jamais la clé service_role)
  domaineEmail: 'cse.invalid',     // domaine technique des comptes : identique dans la fonction admin-membres
};
