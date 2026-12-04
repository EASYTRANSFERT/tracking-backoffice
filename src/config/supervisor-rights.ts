/**
 * Droits affichés dans « Gestion des droits », regroupés par module.
 * Liste provisoire, en attente du modèle de l'API : seules les colonnes du tableau en dépendent.
 * La clé d'un droit est `${module.key}.${action.key}` (ex. `sites.create`).
 */
export interface SupervisorRightAction {
  key: string
  label: string
  description: string
}

export interface SupervisorRightModule {
  key: string
  title: string
  actions: SupervisorRightAction[]
}

const create = (what: string): SupervisorRightAction => ({ key: 'create', label: 'Créer', description: `Créer ${what}` })
const update = (what: string): SupervisorRightAction => ({ key: 'update', label: 'Modifier', description: `Modifier ${what}` })

export const supervisorRightModules: SupervisorRightModule[] = [
  { key: 'users', title: 'Employés', actions: [create('des employés'), update('les employés')] },
  { key: 'teams', title: 'Équipes', actions: [create('des équipes'), update('les équipes')] },
  { key: 'sites', title: 'Sites', actions: [create('des sites'), update('les sites')] },
  { key: 'missions', title: 'Missions', actions: [create('des missions'), update('les missions')] },
  {
    key: 'periods',
    title: 'Périodes',
    actions: [
      { key: 'close', label: 'Clôturer', description: 'Clôturer une période' },
      { key: 'reopen', label: 'Rouvrir', description: 'Rouvrir une période clôturée' },
    ],
  },
  { key: 'adjustments', title: 'Régularisations', actions: [{ key: 'validate', label: 'Valider', description: 'Valider les régularisations' }] },
  {
    key: 'devices',
    title: 'Appareils',
    actions: [
      { key: 'replace', label: 'Remplacer', description: 'Remplacer l’appareil d’un agent' },
      { key: 'revoke', label: 'Révoquer', description: 'Révoquer un appareil' },
    ],
  },
  { key: 'audit', title: 'Journal d’audit', actions: [{ key: 'read', label: 'Consulter', description: 'Consulter le journal d’audit' }] },
]

/** Tous les droits à plat, dans l'ordre des colonnes. */
export const supervisorRightKeys = supervisorRightModules.flatMap((module) => module.actions.map((action) => `${module.key}.${action.key}`))
