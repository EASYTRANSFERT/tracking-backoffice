import { isAxiosError } from 'axios'

import type { TenantModule } from '@/types/tenant-module'

/**
 * Modules optionnels d'une entreprise, logique pure. Un module absent de `modules`
 * (GET /platform/tenants/{id}) n'apparaît pas dans le back-office, et ses routes
 * répondent 403 TENANT_MODULE_DISABLED avec le module en cause.
 */

export const PAYROLL_MODULE: TenantModule = 'PAYROLL'
export const TRACKING_MODULE: TenantModule = 'TRACKING'
/** Tous les modules, dans l'ordre d'affichage (carte « Modules », badges de la liste des entreprises). */
export const TENANT_MODULES: readonly TenantModule[] = [PAYROLL_MODULE, TRACKING_MODULE]

export const MODULE_DISABLED_CODE = 'TENANT_MODULE_DISABLED'

/** Nom complet du module, tel que le dit l'API. */
export const TENANT_MODULE_LABELS: Readonly<Record<TenantModule, string>> = {
  PAYROLL: 'Paie',
  TRACKING: 'Zones et suivi en direct',
}

/** Libellé court du badge de la liste des entreprises. */
export const TENANT_MODULE_BADGES: Readonly<Record<TenantModule, string>> = {
  PAYROLL: 'Paie',
  TRACKING: 'Suivi',
}

/** Message montré quand le module est coupé : « Module … non activé, contactez KAYBIC. » */
export const moduleDisabledMessage = (module: TenantModule) => `Module ${TENANT_MODULE_LABELS[module]} non activé, contactez KAYBIC.`

export const isTenantModule = (value: unknown): value is TenantModule =>
  typeof value === 'string' && (TENANT_MODULES as readonly string[]).includes(value)

/** Le module figure-t-il dans la liste `modules` de l'entreprise ? */
export const hasModule = (modules: readonly string[] | null | undefined, module: TenantModule) => Boolean(modules?.includes(module))

/** Modules connus, sans doublon, dans l'ordre de TENANT_MODULES ; une valeur inconnue de l'API est ignorée. */
export const normalizeModules = (modules: readonly string[] | null | undefined): TenantModule[] =>
  TENANT_MODULES.filter((module) => hasModule(modules, module))

/**
 * Corps de PUT /platform/tenants/{id}/modules après bascule d'un module : toujours la liste
 * complète (n'envoyer que le module basculé couperait les autres), sans doublon.
 */
export function toggledModules(current: readonly string[] | null | undefined, module: TenantModule, enabled: boolean): TenantModule[] {
  const others = normalizeModules(current).filter((item) => item !== module)
  return normalizeModules(enabled ? [...others, module] : others)
}

/**
 * Réponse 403 TENANT_MODULE_DISABLED : le module en cause, lu dans `extensions.module` et,
 * par prudence, au premier niveau du problem details (le serveur y étale ses extensions).
 * - `null` : ce n'est pas cette erreur ;
 * - `undefined` : c'est cette erreur, sans module reconnaissable.
 */
export function readDisabledModule(error: unknown): TenantModule | null | undefined {
  const data: unknown = isAxiosError(error) ? error.response?.data : (error as { response?: { data?: unknown } } | null)?.response?.data
  if (!data || typeof data !== 'object') return null
  const problem = data as { code?: unknown; module?: unknown; extensions?: { module?: unknown } | null }
  if (problem.code !== MODULE_DISABLED_CODE) return null
  const module = problem.extensions?.module ?? problem.module
  return isTenantModule(module) ? module : undefined
}

/**
 * L'erreur dit-elle que ce module est coupé ? Sans module dans la réponse (ancien serveur),
 * `fallback` décide : c'est le module de la route appelée.
 */
export function isModuleDisabledError(error: unknown, module?: TenantModule, fallback?: TenantModule): boolean {
  const disabled = readDisabledModule(error)
  if (disabled === null) return false
  if (!module) return true
  return (disabled ?? fallback) === module
}
