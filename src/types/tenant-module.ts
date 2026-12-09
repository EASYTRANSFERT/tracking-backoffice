/**
 * Modules optionnels d'une entreprise, activés par l'opérateur KAYBIC (PUT /platform/tenants/{id}/modules).
 * `PAYROLL` : paie. `TRACKING` : zones, superviseurs généraux et suivi en direct.
 */
export type TenantModule = 'PAYROLL' | 'TRACKING'

export interface SetTenantModulesRequest {
  /** Jeu complet des modules activés ; vide pour tous les couper. */
  modules: TenantModule[]
}
