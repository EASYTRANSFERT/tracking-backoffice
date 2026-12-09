import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { userService } from '@/Services/user.service'
import { zoneService } from '@/Services/zone.service'
import { mapUser } from '@/stores/mappers'
import { useTenantModulesStore } from '@/stores/tenant-modules.store'
import { TRACKING_MODULE } from '@/utils/tenant-modules'
import { listAllPages } from '@/utils/pagination'
import { byName } from '@/utils/people'
import type { EnterpriseUser } from '@/types/administrator'
import { communeRef, sameCommune } from '@/utils/zone-commune'
import { loadAllTracks } from '@/utils/zone-tracking'
import type { CommuneRef, PersonTrack, UpdateZoneRequest, ZoneResponse, ZoneTracksQuery } from '@/types/zone'

/** Saisie du formulaire de zone. */
export interface ZoneInput {
  name: string
  description: string
  generalSupervisorUserIds: string[]
  /** Commune choisie dans l'annuaire (obligatoire à la création) ; en modification, celle de la zone si on n'en change pas. */
  commune?: CommuneRef | null
}

const sameIds = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join()

/**
 * Zones de missions. L'administrateur les gère toutes ; le superviseur général ne lit que les siennes
 * (l'API borne GET /zones à son périmètre).
 */
export const useZoneStore = defineStore('zone', () => {
  // Module « Zones et suivi en direct » coupé (entreprise chargée ou 403 déjà reçu) : aucune liste n'est demandée,
  // les pages n'ont rien à afficher et l'API répondrait 403 TENANT_MODULE_DISABLED.
  const modules = useTenantModulesStore()
  const trackingOff = () => modules.isDisabled(TRACKING_MODULE)

  const zones = ref<ZoneResponse[]>([])
  const isLoading = ref(false)
  const isSaving = ref(false)
  const hasLoaded = ref(false)
  /**
   * Comptes portant le rôle GENERAL_SUPERVISOR et non désactivés, proposés dans le formulaire de zone :
   * un superviseur général peut être désigné avant d'avoir activé son téléphone.
   */
  const generalSupervisors = ref<EnterpriseUser[]>([])
  const isSupervisorsLoading = ref(false)
  const hasLoadedSupervisors = ref(false)
  /**
   * Zones proposées dans le formulaire de site : GET /zones?status=ACTIVE, toutes les pages.
   * Pour un superviseur général, l'API ne renvoie que les siennes.
   */
  const zoneOptions = ref<ZoneResponse[]>([])
  const isZoneOptionsLoading = ref(false)

  /** Seules les zones actives se proposent pour une mission. */
  const activeZones = computed(() => zones.value.filter((zone) => zone.status === 'ACTIVE'))
  const findZone = (id?: string | null) => (id ? zones.value.find((zone) => zone.id === id) : undefined)

  async function loadZones(force = false) {
    if (trackingOff()) { zones.value = []; return }
    if (hasLoaded.value && !force) return
    isLoading.value = true
    try {
      const loaded = await listAllPages((query) => zoneService.list(query))
      zones.value = loaded.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      hasLoaded.value = true
    } finally {
      isLoading.value = false
    }
  }

  async function loadZoneOptions() {
    if (trackingOff()) { zoneOptions.value = []; return zoneOptions.value }
    isZoneOptionsLoading.value = true
    try {
      const loaded = await listAllPages((query) => zoneService.list({ ...query, status: 'ACTIVE' }))
      zoneOptions.value = loaded.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      return zoneOptions.value
    } finally {
      isZoneOptionsLoading.value = false
    }
  }

  async function loadGeneralSupervisors(force = false) {
    if (trackingOff()) { generalSupervisors.value = []; return }
    if (hasLoadedSupervisors.value && !force) return
    isSupervisorsLoading.value = true
    try {
      const users = await listAllPages((query) => userService.list({ ...query, role: 'GENERAL_SUPERVISOR' }))
      generalSupervisors.value = users.filter((user) => user.status !== 'DISABLED').map(mapUser).sort(byName)
      hasLoadedSupervisors.value = true
    } finally {
      isSupervisorsLoading.value = false
    }
  }

  async function saving<T>(task: () => Promise<T>) {
    isSaving.value = true
    try { return await task() }
    finally { isSaving.value = false }
  }

  function replace(zone: ZoneResponse) {
    const index = zones.value.findIndex((item) => item.id === zone.id)
    if (index >= 0) zones.value[index] = zone
    else zones.value = [...zones.value, zone].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    return zone
  }

  const createZone = (input: ZoneInput) => saving(async () => {
    if (!input.commune) throw new Error('Choisissez la commune de la zone.')
    return replace(await zoneService.create({
      name: input.name.trim(),
      commune: communeRef(input.commune),
      description: input.description.trim() || undefined,
      generalSupervisorUserIds: input.generalSupervisorUserIds,
    }))
  })

  /** PATCH des seuls champs modifiés, puis PUT de la liste des superviseurs si elle a changé. */
  const updateZone = (id: string, input: ZoneInput) => saving(async () => {
    const current = findZone(id)
    if (!current) throw new Error('Zone introuvable.')
    const payload: UpdateZoneRequest = {}
    const name = input.name.trim()
    const description = input.description.trim() || null
    if (name !== current.name) payload.name = name
    if (description !== (current.description || null)) payload.description = description
    // La commune n'est envoyée que si une autre est choisie (ou si la zone n'en avait pas).
    if (input.commune && !sameCommune(input.commune, current.commune)) payload.commune = communeRef(input.commune)
    let updated = current
    if (Object.keys(payload).length) updated = replace(await zoneService.update(id, payload))
    if (!sameIds(input.generalSupervisorUserIds, current.generalSupervisorUserIds)) {
      updated = replace(await zoneService.setGeneralSupervisors(id, { userIds: input.generalSupervisorUserIds }))
    }
    return updated
  })

  /** GET /zones/{id} : la zone avec les limites de sa commune (absentes de la liste). */
  async function fetchZone(id: string) {
    const zone = await zoneService.findOne(id)
    if (hasLoaded.value) replace(zone)
    return zone
  }

  /** GET /zones/{id}/live (ADMIN) : personnes dont le suivi est en cours. */
  const fetchZoneLive = (id: string) => zoneService.live(id)

  /** GET /zones/{id}/tracks (ADMIN), pages tronquées comprises, fusionnées dans `current`. */
  const fetchZoneTracks = (id: string, query: ZoneTracksQuery, current: PersonTrack[] = []) =>
    loadAllTracks((page) => zoneService.tracks(id, page), query, current)

  const archiveZone = (id: string) => saving(async () => replace(await zoneService.archive(id)))

  function resetData() {
    zones.value = []
    zoneOptions.value = []
    generalSupervisors.value = []
    hasLoaded.value = false
    hasLoadedSupervisors.value = false
  }

  return {
    zones, activeZones, isLoading, isSaving, hasLoaded, generalSupervisors, isSupervisorsLoading, zoneOptions, isZoneOptionsLoading,
    findZone, fetchZone, fetchZoneLive, fetchZoneTracks, loadZones, loadZoneOptions, loadGeneralSupervisors, createZone, updateZone, archiveZone, resetData,
  }
})
