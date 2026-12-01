/**
 * Droits affichés dans « Gestion des droits ».
 * Liste provisoire, en attente du modèle de l'API : seules les colonnes du tableau en dépendent.
 */
export interface SupervisorRight {
  key: string
  title: string
  description: string
}

export const supervisorRights: SupervisorRight[] = [
  { key: 'users', title: 'Employés', description: 'Créer et modifier les employés' },
  { key: 'teams', title: 'Équipes', description: 'Créer et modifier les équipes' },
  { key: 'sites', title: 'Sites', description: 'Créer et modifier les sites' },
  { key: 'missions', title: 'Missions', description: 'Créer et modifier les missions' },
  { key: 'periods', title: 'Clôture des périodes', description: 'Clôturer et rouvrir les périodes' },
  { key: 'adjustments', title: 'Régularisations', description: 'Valider les régularisations' },
  { key: 'devices', title: 'Appareils', description: 'Remplacer et révoquer les appareils' },
  { key: 'audit', title: 'Journal d’audit', description: 'Consulter le journal d’audit' },
]
