<script setup lang="ts">
import { computed, ref } from 'vue'
import type { RouteLocationRaw } from 'vue-router'

import employeeTemplateUrl from '@/assets/templates/modele-import-employes.xlsx?url'
import AppDataTable, { type AppDataTableColumn } from '@/Components/common/AppDataTable.vue'
import { useEmployeeImportStore } from '@/stores/employee-import.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { getApiErrorMessage } from '@/utils/api-error'
import { openDownload } from '@/utils/download'
import {
  EMPLOYEE_IMPORT_ACCEPT,
  employeeFileProblem,
  employeeImportErrorMessage,
  importedRoleLabels,
  isImportConflict,
  isImportOutcomeUnknown,
  rejectionLabel,
} from '@/utils/employee-import'
import type { EmployeeImportReport } from '@/types/employee-import'

/**
 * Création d'employés à partir d'un fichier : choix, aperçu (dryRun), confirmation, résultat. Tout ou rien.
 * Le même composant sert l'entreprise et l'opérateur : seule change `usersUrl` (voir employee-import.service).
 */
const props = defineProps<{
  usersUrl: string
  /** Module « Zones et suivi en direct » de l'entreprise visée : sans lui, pas de superviseur général. */
  trackingEnabled?: boolean
  /** Superviseur délégué : agents et chefs d'équipe de ses équipes seulement, sans création d'équipe. */
  delegated?: boolean
  /** Fiche où déposer la photo. Absente pour l'opérateur : c'est l'entreprise cliente qui ajoute les photos. */
  userRoute?: (userId: string) => RouteLocationRaw
}>()
const emit = defineEmits<{ imported: [report: EmployeeImportReport] }>()

const store = useEmployeeImportStore()
const feedback = useUiFeedbackStore()

const input = ref<HTMLInputElement>()
const dragging = ref(false)
const file = ref<File | null>(null)
const report = ref<EmployeeImportReport | null>(null)
const errorMessage = ref<string | null>(null)
const checking = ref(false)
const applying = ref(false)
const busy = computed(() => checking.value || applying.value)

const canConfirm = computed(() => Boolean(file.value && report.value && !report.value.applied && !report.value.rejected.length && report.value.valid > 0))
const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`
const confirmLabel = computed(() => report.value?.rejected.length
  ? 'Corrigez le fichier puis rechargez-le'
  : `Créer ${plural(report.value?.valid ?? 0, 'employé', 'employés')}`)

const stats = computed(() => {
  const current = report.value
  if (!current) return []
  if (current.applied) return [
    { label: 'Lignes lues', value: current.read, color: 'text-[#252830]' },
    { label: 'Comptes créés', value: current.created.length, color: 'text-[#1E7D4F]' },
    { label: 'Invitations envoyées', value: current.invitationsSent, color: 'text-[#535865]' },
  ]
  return [
    { label: 'Lignes lues', value: current.read, color: 'text-[#252830]' },
    { label: 'Lignes valides', value: current.valid, color: 'text-[#1E7D4F]' },
    { label: 'Lignes en erreur', value: current.rejected.length, color: current.rejected.length ? 'text-[#D80F16]' : 'text-[#535865]' },
  ]
})

function pick(candidate?: File | null) {
  if (!candidate || busy.value) return
  report.value = null
  errorMessage.value = employeeFileProblem(candidate)
  file.value = errorMessage.value ? null : candidate
  if (file.value) void preview()
}

function onInput(event: Event) {
  const target = event.target as HTMLInputElement
  pick(target.files?.[0])
  // Sans cela, recharger le même fichier après correction ne déclencherait rien.
  target.value = ''
}

function onDrop(event: DragEvent) {
  dragging.value = false
  pick(event.dataTransfer?.files?.[0])
}

async function preview() {
  if (!file.value) return
  checking.value = true
  try { report.value = await store.importEmployees(props.usersUrl, file.value, true) }
  catch (error) { errorMessage.value = employeeImportErrorMessage(error, 'Impossible de vérifier ce fichier') || null }
  finally { checking.value = false }
}

async function apply() {
  if (!file.value || !canConfirm.value || busy.value) return
  applying.value = true
  errorMessage.value = null
  let conflict = false
  try {
    const result = await store.importEmployees(props.usersUrl, file.value, false)
    if (result.applied === true) {
      report.value = result
      feedback.success(`${plural(result.created.length, 'employé créé', 'employés créés')}.`)
      emit('imported', result)
    } else if (result.rejected.length) {
      report.value = result
    } else {
      report.value = null
      errorMessage.value = 'Le serveur n’a pas confirmé l’import. Rechargez le fichier : les employés déjà créés y seront signalés.'
    }
  } catch (error) {
    conflict = isImportConflict(error)
    const message = employeeImportErrorMessage(error, 'Impossible de créer les employés')
    errorMessage.value = message || null
    // Résultat inconnu : un nouvel aperçu dira si les comptes existent déjà, avant tout second envoi.
    if (isImportOutcomeUnknown(error)) {
      report.value = null
      errorMessage.value = `${message} Avant de recommencer, rechargez le fichier : les employés déjà créés y seront signalés.`
    }
  } finally {
    applying.value = false
  }
  // Rien n'a été créé : l'aperçu est refait, le message de l'API reste affiché.
  if (conflict) {
    report.value = null
    const message = errorMessage.value
    await preview()
    errorMessage.value = message ?? errorMessage.value
  }
}

function restart() {
  file.value = null
  report.value = null
  errorMessage.value = null
}

const downloadTemplate = () => openDownload(employeeTemplateUrl, 'modele-import-employes.xlsx')

// --- Après l'import ---
const photosToAdd = computed(() => report.value?.created.filter((employee) => employee.photoRequired).length ?? 0)
const failedInvitations = computed(() => {
  const failed = new Set(report.value?.invitationsFailed)
  return report.value?.created.filter((employee) => failed.has(employee.userId)) ?? []
})
const resending = ref<string[]>([])
const resent = ref<string[]>([])
async function resendInvitation(userId: string) {
  if (resending.value.includes(userId)) return
  resending.value = [...resending.value, userId]
  try {
    await store.resendInvitation(props.usersUrl, userId)
    resent.value = [...resent.value, userId]
    feedback.success('Invitation renvoyée.')
  } catch (error) {
    feedback.error(getApiErrorMessage(error, 'Impossible de renvoyer l’invitation.'))
  } finally {
    resending.value = resending.value.filter((id) => id !== userId)
  }
}

const roles = computed(() => ['Agent', 'Chef d’équipe', ...(props.delegated ? [] : ['Superviseur', ...(props.trackingEnabled ? ['Superviseur général'] : [])])].join(', '))
const fileColumns = computed(() => [
  { name: 'Nom', required: true, hint: '' },
  { name: 'Prénoms', required: true, hint: '' },
  { name: 'Téléphone', required: true, hint: '07 00 00 00 00, 0700000000 ou +225… Unique dans l’entreprise.' },
  { name: 'Fonction', required: true, hint: `${roles.value}.` },
  ...(props.delegated ? [{ name: 'Email', required: false, hint: '' }] : [{ name: 'Email', required: false, hint: 'Obligatoire pour un superviseur, qui reçoit une invitation pour choisir son mot de passe.' }]),
  { name: 'Équipe', required: false, hint: props.delegated ? 'L’une de vos équipes : ce fichier ne peut pas en créer.' : 'Nom de l’équipe. Une équipe inconnue est créée si le fichier lui donne exactement un chef d’équipe.' },
  { name: 'Matricule', required: false, hint: 'Généré si la cellule est vide.' },
])

const cell = 'text-sm text-[#535865]'
const rejectedColumns: AppDataTableColumn[] = [
  { key: 'rowNumber', title: 'Ligne', cellClass: 'tabular-nums' },
  { key: 'reason', title: 'Motif', cellClass: 'text-sm text-[#B00C12]' },
  { key: 'lastName', title: 'Nom', cellClass: cell },
  { key: 'firstName', title: 'Prénoms', cellClass: cell },
  { key: 'phone', title: 'Téléphone', cellClass: `${cell} tabular-nums` },
  { key: 'role', title: 'Fonction', cellClass: cell },
  { key: 'team', title: 'Équipe', cellClass: cell },
]
const createdColumns = computed<AppDataTableColumn[]>(() => [
  { key: 'names', title: 'Employé' },
  { key: 'role', title: 'Fonction', cellClass: cell },
  { key: 'matricule', title: 'Matricule', cellClass: cell },
  { key: 'photo', title: 'Photo', show: Boolean(props.userRoute) },
])
</script>

<template>
  <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
    <div class="min-w-0 space-y-6">
      <v-card v-if="!report?.applied">
        <v-card-title class="px-6 py-5">Fichier des employés</v-card-title>
        <v-divider />
        <v-card-text class="px-6 py-7">
          <div
            data-test="drop-zone"
            class="rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors"
            :class="dragging ? 'border-primary bg-red-50' : 'border-gray-300 bg-gray-50'"
            @dragover.prevent="dragging = true"
            @dragleave="dragging = false"
            @drop.prevent="onDrop"
          >
            <v-icon icon="mdi-file-table-outline" color="primary" size="48" />
            <h3 class="mt-4 font-bold break-all text-[#292d38]">{{ file?.name ?? 'Déposez un fichier Excel (.xlsx) ou CSV' }}</h3>
            <p class="mx-auto mt-2 max-w-md text-sm text-[#747985]">Une ligne par employé, 2 Mo et 5 000 lignes maximum. Seule la première feuille est lue.</p>
            <v-btn class="mt-6" variant="outlined" color="primary" prepend-icon="mdi-paperclip" :loading="checking" :disabled="applying" @click="input?.click()">{{ file ? 'Recharger le fichier' : 'Choisir un fichier' }}</v-btn>
            <input ref="input" type="file" class="hidden" aria-label="Fichier des employés" :accept="EMPLOYEE_IMPORT_ACCEPT" @change="onInput">
          </div>
          <v-alert v-if="errorMessage" data-test="import-error" class="mt-5" type="error" variant="tonal" density="compact" :text="errorMessage" />
        </v-card-text>
      </v-card>

      <v-card v-if="report" data-test="report">
        <v-card-title class="flex items-center justify-between gap-3 px-6 py-5">
          <span>{{ report.applied ? 'Import terminé' : 'Aperçu' }}</span>
          <v-chip v-if="report.applied" color="success" variant="tonal" prepend-icon="mdi-check-circle-outline">Enregistré</v-chip>
          <v-chip v-else-if="report.rejected.length" color="error" variant="tonal" prepend-icon="mdi-close-circle-outline">À corriger</v-chip>
          <v-chip v-else color="primary" variant="tonal" prepend-icon="mdi-file-check-outline">Prêt à importer</v-chip>
        </v-card-title>
        <v-divider />
        <v-card-text class="space-y-6 px-6 py-6">
          <div class="grid gap-3 sm:grid-cols-3">
            <div v-for="stat in stats" :key="stat.label" class="rounded-lg border border-[#eceef2] px-4 py-3">
              <p class="text-xs text-[#848484]">{{ stat.label }}</p>
              <p class="mt-1 text-2xl font-bold tabular-nums" :class="stat.color">{{ stat.value }}</p>
            </div>
          </div>

          <div v-if="report.teamsToCreate.length">
            <h3 class="mb-2 text-sm font-bold text-[#292d38]">{{ report.applied ? 'Équipes créées' : 'Équipes qui seront créées' }}</h3>
            <div class="flex flex-wrap gap-2"><v-chip v-for="team in report.teamsToCreate" :key="team" size="small" variant="tonal" prepend-icon="mdi-account-multiple-plus-outline">{{ team }}</v-chip></div>
          </div>

          <v-alert v-if="report.rejected.length" type="error" variant="tonal" density="compact" text="Aucun employé n’est créé tant qu’une ligne est en erreur. Un seul motif est indiqué par ligne : d’autres erreurs peuvent apparaître après correction." />

          <template v-if="report.applied">
            <v-alert v-if="photosToAdd" data-test="photos" type="info" variant="tonal" density="compact" icon="mdi-camera-outline">
              <strong>{{ plural(photosToAdd, 'photo', 'photos') }} à ajouter</strong>
              {{ userRoute ? ': ouvrez la fiche de chaque agent et chef d’équipe. Les photos manquantes restent signalées dans la liste des employés.' : ': l’entreprise cliente les ajoutera depuis ses fiches employés.' }}
            </v-alert>
            <div v-if="failedInvitations.length" data-test="invitations">
              <h3 class="mb-2 text-sm font-bold text-[#292d38]">Invitations non envoyées</h3>
              <ul class="space-y-2">
                <li v-for="employee in failedInvitations" :key="employee.userId" class="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>{{ employee.names }}</span>
                  <v-chip v-if="resent.includes(employee.userId)" size="small" color="success" variant="tonal" prepend-icon="mdi-email-check-outline">Invitation envoyée</v-chip>
                  <v-btn v-else size="small" variant="text" color="primary" prepend-icon="mdi-email-sync-outline" :loading="resending.includes(employee.userId)" @click="resendInvitation(employee.userId)">Renvoyer l’invitation</v-btn>
                </li>
              </ul>
            </div>
          </template>
        </v-card-text>

        <template v-if="report.rejected.length">
          <v-divider />
          <AppDataTable bare :items="report.rejected" :columns="rejectedColumns" item-key="rowNumber" :page-size="10" density="compact" label="lignes en erreur" table-class="min-w-[800px]">
            <template #cell-reason="{ item }">{{ rejectionLabel(item.reason) }}</template>
            <template #cell-lastName="{ item }">{{ item.lastName || '—' }}</template>
            <template #cell-firstName="{ item }">{{ item.firstName || '—' }}</template>
            <template #cell-phone="{ item }">{{ item.phone || '—' }}</template>
            <template #cell-role="{ item }">{{ item.role || '—' }}</template>
            <template #cell-team="{ item }">{{ item.team || '—' }}</template>
          </AppDataTable>
        </template>
        <template v-if="report.applied">
          <v-divider />
          <AppDataTable bare :items="report.created" :columns="createdColumns" item-key="userId" :page-size="10" density="compact" label="comptes créés">
            <template #cell-role="{ item }">{{ importedRoleLabels[item.role] ?? item.role }}</template>
            <template #cell-photo="{ item }">
              <v-btn v-if="item.photoRequired && userRoute" size="small" variant="text" color="primary" prepend-icon="mdi-camera-plus-outline" :to="userRoute(item.userId)">Ajouter la photo</v-btn>
              <span v-else class="text-sm text-[#848484]">Facultative</span>
            </template>
          </AppDataTable>
        </template>

        <v-divider />
        <v-card-actions class="flex-wrap justify-end gap-2 px-6 py-4">
          <v-btn v-if="report.applied" variant="outlined" color="primary" prepend-icon="mdi-file-upload-outline" @click="restart">Importer un autre fichier</v-btn>
          <v-btn v-else data-test="confirm" color="primary" variant="flat" prepend-icon="mdi-account-multiple-plus-outline" :disabled="!canConfirm || applying" :loading="applying" @click="apply">{{ confirmLabel }}</v-btn>
        </v-card-actions>
      </v-card>
    </div>

    <v-card class="h-fit">
      <v-card-title class="px-5 py-5">Colonnes du fichier</v-card-title>
      <v-divider />
      <v-card-text class="px-5 py-5">
        <v-btn block variant="tonal" color="primary" prepend-icon="mdi-download-outline" @click="downloadTemplate">Télécharger le modèle Excel</v-btn>
        <dl class="mt-5 space-y-3 text-sm">
          <div v-for="column in fileColumns" :key="column.name">
            <dt class="font-semibold text-[#292d38]">{{ column.name }}<span v-if="column.required" class="ml-1 text-xs font-normal text-[#D80F16]">obligatoire</span></dt>
            <dd v-if="column.hint" class="mt-0.5 text-xs leading-5 text-[#747985]">{{ column.hint }}</dd>
          </div>
        </dl>
        <p class="mt-5 text-xs leading-5 text-[#747985]">La première ligne contient les en-têtes. Un administrateur ne se crée pas par fichier. Pour un CSV, choisissez « CSV UTF-8 » dans Excel afin de garder les accents.</p>
      </v-card-text>
    </v-card>
  </div>
</template>
