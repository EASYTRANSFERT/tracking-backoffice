import { http, HttpResponse } from 'msw'

import { TENANT_MODULE_LABELS, TRACKING_MODULE } from '@/utils/tenant-modules'
import type { TenantResponse } from '@/types/platform'
import type { TenantModule } from '@/types/tenant-module'

/** Entreprise de l'administrateur de démonstration (src/stores/auth.store.ts) : c'est elle qui porte les modules. */
export const MOCK_MODULES_TENANT_ID = 'company-solibra'

/**
 * 403 TENANT_MODULE_DISABLED comme trc-server (`tenantModuleDisabled`) : le filtre problem details étale
 * les extensions au premier niveau (`module`) ; `extensions.module` est aussi fourni, forme lue en priorité
 * par le back-office.
 */
export function tenantModuleDisabledResponse(module: TenantModule): Response {
  const body = {
    title: 'TENANT_MODULE_DISABLED',
    status: 403,
    code: 'TENANT_MODULE_DISABLED',
    detail: `Le module ${TENANT_MODULE_LABELS[module]} n'est pas activé pour votre entreprise. Contactez KAYBIC pour l'activer.`,
    module,
    extensions: { module },
  }
  return HttpResponse.json(body, { status: 403, headers: { 'Content-Type': 'application/problem+json' } })
}

/** Modules optionnels de l'entreprise de démonstration, et refus des routes d'un module coupé. */
export function createTenantModuleMock(tenants: () => TenantResponse[]) {
  const isEnabled = (module: TenantModule) =>
    Boolean(tenants().find((tenant) => tenant.id === MOCK_MODULES_TENANT_ID)?.modules?.includes(module))
  /** Réponse 403 si le module est coupé, sinon null. */
  const refusal = (module: TenantModule) => (isEnabled(module) ? null : tenantModuleDisabledResponse(module))

  /**
   * Routes de « Zones et suivi en direct » (@RequiresModule(TRACKING) côté serveur) : placées avant les autres
   * gestionnaires, elles répondent 403 si le module est coupé et laissent sinon passer au gestionnaire suivant.
   */
  function trackingGuards(api: (path: string) => string) {
    const guard = () => refusal(TRACKING_MODULE) ?? undefined
    return [
      http.all(api('/zones'), guard),
      http.all(api('/zones/*'), guard),
      http.all(api('/tracking/*'), guard),
      http.all(api('/users/:id/work-schedule'), guard),
    ]
  }

  return { isEnabled, refusal, trackingGuards }
}
