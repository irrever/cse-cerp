// Espace CSE : statuts du personnel (la fonction exercée dans l'entreprise).
// Même liste que STATUTS dans web/app.js et que la contrainte membres_statut_personnel_check de la migration 0009 :
// à modifier aux trois endroits à la fois.
export const STATUTS: string[] = [
  'chauffeur_livreur',
  'chef_equipe',
  'commercial',
  'directeur',
  'pharmacien',
  'preparateur_commandes',
  'receptionnaire',
  'responsable_exploitation',
  'responsable_pharmacien',
  'secretaire',
  'standardiste',
];

// Statuts qu'un administrateur attribue seulement, car ils donnent des droits (« directeur » : réunions ;
// « responsable d'exploitation » : validation des congés). La fonction inscrire ne les accepte pas, et ne remplace
// pas celui qu'un administrateur a déjà attribué. Même liste que STATUTS_ATTRIBUES_PAR_ADMIN dans web/app.js.
export const STATUTS_ATTRIBUES_PAR_ADMIN: string[] = ['directeur', 'responsable_exploitation'];

// Statuts qu'une seule personne peut détenir : admin-membres refuse de les attribuer à une deuxième personne.
// Même liste que STATUTS_UNIQUES dans web/app.js.
export const STATUTS_UNIQUES: string[] = ['directeur', 'responsable_exploitation'];
