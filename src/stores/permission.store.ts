import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import { isAxiosError } from 'axios'

import { permissionService } from '@/Services/permission.service'
import { useAuthStore } from '@/stores/auth.store'
import { readInvalidHolderIds } from '@/utils/permission-error'

import type {
  PermissionDefinitionResponse,
  PermissionGrant,
  PermissionHolderListQuery,
  PermissionHolderPageResponse,
  PermissionHolderResponse,
  PermissionKey,
} from '@/types/permission'

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((key) => b.includes(key))

/**
 * Droits délégués.
 * - Compte connecté : `GET /permissions/me`, chargé à l'ouverture de la session ; `can(clé)` décide des boutons.
 * - « Gestion des droits » (administrateur) : catalogue, droits enregistrés des comptes vus, cases modifiées
 *   (gardées d'une page ou d'une recherche à l'autre jusqu'à « Enregistrer »).
 */
export const usePermissionStore = defineStore('permission', () => {
  const mine = ref<PermissionKey[]>([])
  const hasLoadedMine = ref(false)

  const catalog = shallowRef<PermissionDefinitionResponse[]>([])
  const isCatalogLoading = ref(false)
  /** Droits enregistrés côté serveur, par compte déjà affiché. */
  const saved = ref<Record<string, PermissionKey[]>>({})
  /** Droits cochés à l'écran et pas encore enregistrés, par compte. */
  const drafts = ref<Record<string, PermissionKey[]>>({})
  /** Comptes refusés au dernier enregistrement (PERMISSION_HOLDER_INVALID). */
  const invalidUserIds = ref<string[]>([])
  const isSaving = ref(false)

  const catalogKeys = computed(() => catalog.value.map((item) => item.key))

  /**
   * Droit d'afficher une action ouverte par délégation. L'administrateur a déjà tout par son rôle ;
   * superviseur et superviseur général n'ont que les droits cochés pour eux ; l'opérateur n'agit pas dans l'entreprise.
   * Une page combine ce droit avec ce que le rôle permet déjà (ex. le superviseur crée ses périodes sans droit délégué).
   */
  function can(key: PermissionKey): boolean {
    const role = useAuthStore().activeRole
    if (role === 'administrator') return true
    if (role === 'supervisor' || role === 'generalSupervisor') return mine.value.includes(key)
    return false
  }

  /** Sans réponse, aucun droit délégué : les boutons restent masqués, l'API refuserait de toute façon. */
  async function loadMine() {
    try {
      mine.value = (await permissionService.mine()).permissions
    } catch (error) {
      console.warn('Droits délégués indisponibles :', isAxiosError(error) ? error.response?.status ?? 'réseau' : error)
      mine.value = []
    } finally {
      hasLoadedMine.value = true
    }
  }

  async function loadCatalog() {
    if (catalog.value.length) return
    isCatalogLoading.value = true
    try {
      catalog.value = (await permissionService.catalog()).items
    } finally {
      isCatalogLoading.value = false
    }
  }

  function remember(holders: PermissionHolderResponse[]) {
    saved.value = { ...saved.value, ...Object.fromEntries(holders.map((holder) => [holder.userId, holder.permissions])) }
  }

  async function listHolders(query: PermissionHolderListQuery): Promise<PermissionHolderPageResponse> {
    const page = await permissionService.listGrants(query)
    remember(page.items)
    return page
  }

  const grantsOf = (userId: string): PermissionKey[] => drafts.value[userId] ?? saved.value[userId] ?? []

  /** Remplace les droits cochés d'un compte ; revenir à l'état enregistré efface la modification. */
  function setGrants(userId: string, permissions: PermissionKey[]) {
    const ordered = catalogKeys.value.filter((key) => permissions.includes(key))
    const next = { ...drafts.value }
    if (sameSet(ordered, saved.value[userId] ?? [])) delete next[userId]
    else next[userId] = ordered
    drafts.value = next
    invalidUserIds.value = invalidUserIds.value.filter((id) => id !== userId)
  }

  function toggle(userId: string, key: PermissionKey, granted: boolean) {
    const current = grantsOf(userId).filter((item) => item !== key)
    setGrants(userId, granted ? [...current, key] : current)
  }

  /** « Tous » : toutes les clés du catalogue, ou aucune. */
  function toggleAll(userId: string, granted: boolean) {
    setGrants(userId, granted ? [...catalogKeys.value] : [])
  }

  const changes = computed<PermissionGrant[]>(() => Object.entries(drafts.value).map(([userId, permissions]) => ({ userId, permissions })))
  const isDirty = computed(() => changes.value.length > 0)

  /**
   * « Enregistrer » : les comptes modifiés seulement, chacun avec son jeu complet de droits.
   * `totpCode` : après un refus STEP_UP_REQUIRED, ré-authentifie puis rejoue la même requête.
   * Les erreurs remontent telles quelles ; PERMISSION_HOLDER_INVALID note d'abord les comptes refusés.
   */
  async function saveGrants(totpCode?: string) {
    if (!isDirty.value || isSaving.value) return
    isSaving.value = true
    try {
      if (totpCode) await useAuthStore().stepUp(totpCode)
      const response = await permissionService.setGrants({ items: changes.value })
      remember(response.items)
      drafts.value = {}
      invalidUserIds.value = []
    } catch (error) {
      const invalid = readInvalidHolderIds(error)
      if (invalid.length) invalidUserIds.value = invalid
      throw error
    } finally {
      isSaving.value = false
    }
  }

  function discardChanges() {
    drafts.value = {}
    invalidUserIds.value = []
  }

  function resetData() {
    mine.value = []
    hasLoadedMine.value = false
    catalog.value = []
    saved.value = {}
    drafts.value = {}
    invalidUserIds.value = []
  }

  return {
    mine,
    hasLoadedMine,
    catalog,
    isCatalogLoading,
    invalidUserIds,
    isSaving,
    changes,
    isDirty,
    can,
    loadMine,
    loadCatalog,
    listHolders,
    grantsOf,
    toggle,
    toggleAll,
    saveGrants,
    discardChanges,
    resetData,
  }
})
