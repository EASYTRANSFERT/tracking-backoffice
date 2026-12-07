import { computed } from 'vue'
import { storeToRefs } from 'pinia'

import { useAuthStore } from '@/stores/auth.store'

const listRoutes = { administrator: 'admin-periods', supervisor: 'supervisor-periods', generalSupervisor: 'general-supervisor-periods' } as const
const detailsRoutes = { administrator: 'admin-period-details', supervisor: 'supervisor-period-details', generalSupervisor: 'general-supervisor-period-details' } as const

/**
 * Les pages Périodes servent l'administrateur (gestion complète), le superviseur, qui crée les périodes
 * des équipes de son périmètre mais ne les rouvre ni ne les clôture (`readonly`), et le superviseur général,
 * en lecture seule stricte (`canCreate` faux).
 */
export function usePeriodAccess() {
  const { activeRole } = storeToRefs(useAuthStore())
  const role = computed(() => (activeRole.value === 'supervisor' || activeRole.value === 'generalSupervisor' ? activeRole.value : 'administrator'))
  const readonly = computed(() => role.value !== 'administrator')
  const canCreate = computed(() => role.value !== 'generalSupervisor')
  const listRoute = computed(() => listRoutes[role.value])
  const detailsRoute = computed(() => detailsRoutes[role.value])

  return { readonly, canCreate, listRoute, detailsRoute }
}
