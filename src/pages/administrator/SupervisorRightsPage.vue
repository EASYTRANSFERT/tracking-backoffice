<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { onBeforeRouteLeave } from 'vue-router'

import AppEmptyState from '@/Components/common/AppEmptyState.vue'
import AppTableFooter from '@/Components/common/AppTableFooter.vue'
import PageHeader from '@/Components/layout/PageHeader.vue'
import TotpConfirmDialog from '@/Components/security/TotpConfirmDialog.vue'
import UserAvatar from '@/Components/users/UserAvatar.vue'
import { useCursorPages } from '@/composables/useCursorPages'
import { usePermissionStore } from '@/stores/permission.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { apiErrorCode, getApiErrorMessage } from '@/utils/api-error'
import { delegationErrorMessage } from '@/utils/permission-error'
import type { DelegableRole, PermissionDefinitionResponse, PermissionHolderResponse, PermissionKey } from '@/types/permission'

/**
 * « Gestion des droits » : colonnes du catalogue de l'API (GET /permissions/catalog), lignes des superviseurs
 * et superviseurs généraux (GET /permissions/grants). Les cases modifiées sont gardées d'une page à l'autre ;
 * « Enregistrer » n'envoie que les comptes modifiés, chacun avec son jeu complet de droits.
 */
const PAGE_SIZE = 25
const store = usePermissionStore()
const feedback = useUiFeedbackStore()
const { catalog, isCatalogLoading, invalidUserIds, isSaving, changes, isDirty } = storeToRefs(store)

const search = ref('')
const role = ref<DelegableRole | null>(null)
const roleOptions: { title: string; value: DelegableRole }[] = [
  { title: 'Superviseurs', value: 'SUPERVISOR' },
  { title: 'Superviseurs généraux', value: 'GENERAL_SUPERVISOR' },
]
const loadError = ref<string | null>(null)
const catalogError = ref<string | null>(null)

const pages = useCursorPages<PermissionHolderResponse>((cursor) => store.listHolders({
  search: (search.value ?? '').trim() || undefined,
  role: role.value ?? undefined,
  cursor,
  limit: PAGE_SIZE,
}))
const { items: rows, page, hasNext, hasPrevious, isLoading } = pages

/** Colonnes regroupées par module, dans l'ordre du catalogue. */
const groups = computed(() => catalog.value.reduce<{ title: string; actions: PermissionDefinitionResponse[] }[]>((list, item) => {
  const last = list[list.length - 1]
  if (last?.title === item.group) last.actions.push(item)
  else list.push({ title: item.group, actions: [item] })
  return list
}, []))

async function loadCatalog() {
  catalogError.value = null
  try { await store.loadCatalog() } catch (error) { catalogError.value = getApiErrorMessage(error, 'Impossible de charger la liste des droits.') }
}

async function load(move: 'first' | 'next' | 'previous' = 'first') {
  loadError.value = null
  try { await pages[move]() } catch (error) { loadError.value = getApiErrorMessage(error, 'Impossible de charger les superviseurs.') }
}

let debounce: ReturnType<typeof setTimeout> | undefined
watch(search, () => { clearTimeout(debounce); debounce = setTimeout(() => load(), 350) })
watch(role, () => load())
onBeforeUnmount(() => clearTimeout(debounce))
onMounted(() => { void loadCatalog(); void load() })

const holderName = (holder: PermissionHolderResponse) => `${holder.firstName} ${holder.lastName}`.trim()
const avatarOf = (holder: PermissionHolderResponse) => ({ firstName: holder.firstName, lastName: holder.lastName })
const roleOf = (holder: PermissionHolderResponse) => holder.roles.includes('GENERAL_SUPERVISOR') ? 'Superviseur général' : 'Superviseur'
const isGranted = (userId: string, key: PermissionKey) => store.grantsOf(userId).includes(key)
const allGranted = (userId: string) => catalog.value.length > 0 && catalog.value.every((item) => isGranted(userId, item.key))
const someGranted = (userId: string) => !allGranted(userId) && store.grantsOf(userId).length > 0
const isChanged = (userId: string) => changes.value.some((change) => change.userId === userId)
const isInvalid = (userId: string) => invalidUserIds.value.includes(userId)
// Le superviseur général travaille sur le mobile, sans code de ré-authentification : ces droits restent attribuables mais n'y fonctionnent pas.
const STEP_UP_PERMISSIONS: PermissionKey[] = ['PERIODS_CLOSE', 'DEVICES_REVOKE', 'DEVICES_REPLACE']
const MOBILE_STEP_UP_HINT = 'Nécessite une ré-authentification, indisponible sur le mobile'
const needsStepUpOnMobile = (holder: PermissionHolderResponse, key: PermissionKey) => holder.roles.includes('GENERAL_SUPERVISOR') && STEP_UP_PERMISSIONS.includes(key)

// Enregistrement : une ré-authentification TOTP récente est exigée ; la même requête est rejouée après le code.
const totpOpen = ref(false)
const totpError = ref<string | null>(null)
const saveError = ref<string | null>(null)

async function save(totpCode?: string) {
  saveError.value = null
  totpError.value = null
  const count = changes.value.length
  try {
    await store.saveGrants(totpCode)
    totpOpen.value = false
    feedback.success(count > 1 ? `Droits de ${count} comptes enregistrés.` : 'Droits enregistrés.')
  } catch (error) {
    const code = apiErrorCode(error)
    if (code === 'STEP_UP_REQUIRED' && !totpCode) { totpOpen.value = true; return }
    if (code === 'STEP_UP_REQUIRED' || code === 'TOTP_INVALID') { totpError.value = 'Code TOTP refusé ou expiré : saisissez un code récent.'; return }
    totpOpen.value = false
    saveError.value = delegationErrorMessage(error, 'Impossible d’enregistrer les droits.')
    if (code === 'PERMISSION_HOLDER_INVALID' && invalidUserIds.value.length) {
      saveError.value += ` ${invalidUserIds.value.length > 1 ? `${invalidUserIds.value.length} comptes sont surlignés` : 'Le compte concerné est surligné'} : décochez leurs droits ou annulez les modifications.`
    }
  }
}

function discard() { store.discardChanges(); saveError.value = null }

onBeforeRouteLeave(async () => {
  if (!isDirty.value) return true
  const leave = await feedback.askConfirmation({ title: 'Quitter sans enregistrer ?', message: 'Les droits modifiés ne seront pas enregistrés.', confirmText: 'Quitter' })
  if (leave) store.discardChanges()
  return leave
})
</script>

<template>
  <div class="mx-auto w-full max-w-[1200px]">
    <PageHeader>
      <template #title>Gestion des droits</template>
      <template #description>Choisissez les actions que chaque superviseur peut réaliser en plus de son rôle. Son périmètre continue de s’appliquer.</template>
      <template #actions><v-btn variant="text" prepend-icon="mdi-arrow-left" :to="{ name: 'admin-settings' }">Retour</v-btn></template>
    </PageHeader>

    <v-card>
      <v-card-title class="flex flex-wrap items-center gap-3 px-6 py-5">
        <v-avatar color="red-lighten-5" rounded="lg"><v-icon icon="mdi-shield-account-outline" color="primary" /></v-avatar>
        <div class="flex-1"><h2 class="text-base font-bold">Superviseurs</h2><p class="mt-1 text-xs font-normal text-[#747985]">Superviseurs et superviseurs généraux non désactivés</p></div>
        <v-select v-model="role" class="max-w-[220px]" density="compact" :items="roleOptions" placeholder="Tous les rôles" hide-details clearable />
        <v-text-field v-model="search" class="max-w-[280px]" density="compact" prepend-inner-icon="mdi-magnify" placeholder="Rechercher" hide-details clearable />
      </v-card-title>
      <v-divider />

      <v-progress-linear v-if="(isLoading || isCatalogLoading) && (!rows.length || !catalog.length)" indeterminate color="primary" />
      <AppEmptyState v-else-if="catalogError" icon="mdi-alert-circle-outline" title="Droits indisponibles" :description="catalogError">
        <v-btn color="primary" variant="tonal" prepend-icon="mdi-refresh" @click="loadCatalog">Réessayer</v-btn>
      </AppEmptyState>
      <AppEmptyState v-else-if="loadError && !rows.length" icon="mdi-alert-circle-outline" title="Superviseurs indisponibles" :description="loadError">
        <v-btn color="primary" variant="tonal" prepend-icon="mdi-refresh" @click="load()">Réessayer</v-btn>
      </AppEmptyState>
      <AppEmptyState v-else-if="!rows.length" icon="mdi-account-tie-outline" title="Aucun superviseur" :description="search || role ? 'Aucun superviseur ne correspond à cette recherche.' : 'Créez un compte superviseur depuis la page Employés pour lui attribuer des droits.'" />

      <div v-else class="overflow-x-auto">
        <v-progress-linear v-if="isLoading" indeterminate color="primary" height="2" />
        <v-table class="rights-table" density="comfortable">
          <thead>
            <tr>
              <th rowspan="2" class="sticky-col min-w-[240px]">Superviseur</th>
              <th v-for="group in groups" :key="group.title" :colspan="group.actions.length" class="module-start text-center !h-10">{{ group.title }}</th>
              <th rowspan="2" class="module-start min-w-[80px] text-center">Tous</th>
            </tr>
            <tr>
              <template v-for="group in groups" :key="group.title">
                <th v-for="(action, index) in group.actions" :key="action.key" class="action-head min-w-[88px] text-center !h-9" :class="{ 'module-start': index === 0 }">
                  <v-tooltip :text="action.routes.join(' · ')" location="top" :disabled="!action.routes.length">
                    <template #activator="{ props: tip }"><span v-bind="tip" class="cursor-help">{{ action.action }}</span></template>
                  </v-tooltip>
                </th>
              </template>
            </tr>
          </thead>
          <tbody>
            <tr v-for="holder in rows" :key="holder.userId" :class="{ 'row-invalid': isInvalid(holder.userId), 'row-changed': isChanged(holder.userId) && !isInvalid(holder.userId) }">
              <td class="sticky-col">
                <div class="flex items-center gap-3 py-2">
                  <UserAvatar :user="avatarOf(holder)" :size="34" />
                  <div class="min-w-0">
                    <p class="truncate font-medium">
                      {{ holderName(holder) }}
                      <v-icon v-if="isInvalid(holder.userId)" icon="mdi-alert-circle" color="error" size="16" class="ml-1" />
                    </p>
                    <p class="truncate text-xs text-[#747985]">{{ roleOf(holder) }}<template v-if="holder.email"> · {{ holder.email }}</template></p>
                    <p v-if="isInvalid(holder.userId)" class="text-xs text-error">Ce compte ne peut pas recevoir de droits.</p>
                  </div>
                </div>
              </td>
              <template v-for="group in groups" :key="group.title">
                <td v-for="(action, index) in group.actions" :key="action.key" class="text-center" :class="{ 'module-start': index === 0 }">
                  <v-tooltip :text="MOBILE_STEP_UP_HINT" location="top" :disabled="!needsStepUpOnMobile(holder, action.key)">
                    <template #activator="{ props: tip }">
                      <div v-bind="tip" class="relative inline-flex">
                        <v-checkbox-btn class="justify-center" color="primary" :disabled="isSaving" :model-value="isGranted(holder.userId, action.key)" :aria-label="`${group.title} : ${action.action} — ${holderName(holder)}`" :aria-description="needsStepUpOnMobile(holder, action.key) ? MOBILE_STEP_UP_HINT : undefined" @update:model-value="store.toggle(holder.userId, action.key, Boolean($event))" />
                        <v-icon v-if="needsStepUpOnMobile(holder, action.key)" icon="mdi-cellphone-lock" size="12" color="warning" class="pointer-events-none absolute -right-1 top-1" />
                      </div>
                    </template>
                  </v-tooltip>
                </td>
              </template>
              <td class="module-start text-center">
                <v-checkbox-btn class="justify-center" color="primary" :disabled="isSaving" :model-value="allGranted(holder.userId)" :indeterminate="someGranted(holder.userId)" :aria-label="`Tous les droits pour ${holderName(holder)}`" @update:model-value="store.toggleAll(holder.userId, Boolean($event))" />
              </td>
            </tr>
          </tbody>
        </v-table>
      </div>

      <AppTableFooter
        v-if="rows.length || hasPrevious"
        mode="cursor"
        :page="page"
        :page-count="1"
        :start="1"
        :end="rows.length"
        label="superviseurs"
        :has-next="hasNext && !isLoading"
        :has-previous="hasPrevious && !isLoading"
        @next="load('next')"
        @previous="load('previous')"
      />
    </v-card>

    <v-alert v-if="saveError" class="mt-6" type="error" variant="tonal" closable :text="saveError" @click:close="saveError = null" />

    <div class="mt-6 flex flex-wrap items-center justify-end gap-3">
      <span v-if="isDirty" class="text-sm text-[#747985]">{{ changes.length }} compte{{ changes.length > 1 ? 's' : '' }} modifié{{ changes.length > 1 ? 's' : '' }}</span>
      <v-btn v-if="isDirty" variant="text" :disabled="isSaving" @click="discard">Annuler les modifications</v-btn>
      <v-btn color="primary" variant="flat" prepend-icon="mdi-content-save-outline" :disabled="!isDirty" :loading="isSaving && !totpOpen" @click="save()">Enregistrer</v-btn>
    </div>

    <TotpConfirmDialog
      v-model="totpOpen"
      title="Enregistrer les droits"
      :message="`Les droits de ${changes.length > 1 ? `${changes.length} comptes` : 'ce compte'} seront remplacés. Confirmez avec votre code de vérification.`"
      confirm-text="Enregistrer"
      :loading="isSaving"
      :error-message="totpError"
      @confirm="save"
    />
  </div>
</template>

<style scoped>
.rights-table .sticky-col {
  position: sticky;
  left: 0;
  z-index: 1;
  background: rgb(var(--v-theme-surface));
}

/* Un filet discret sépare les modules ; les actions d'un même module restent groupées. */
.rights-table .module-start {
  border-left: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.rights-table .action-head {
  font-size: 12px;
  font-weight: 400;
  color: rgb(var(--v-theme-secondary));
}

/* Compte modifié, pas encore enregistré. */
.rights-table .row-changed > td {
  background-image: linear-gradient(rgba(var(--v-theme-primary), 0.04), rgba(var(--v-theme-primary), 0.04));
}

/* Compte refusé par l'API (PERMISSION_HOLDER_INVALID). */
.rights-table .row-invalid > td {
  background-image: linear-gradient(rgba(var(--v-theme-error), 0.08), rgba(var(--v-theme-error), 0.08));
}
</style>
