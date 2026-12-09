<script setup lang="ts">
import { delegationErrorMessage } from '@/utils/permission-error'
import { apiErrorCode } from '@/utils/api-error'
import { usePayrollStore } from '@/stores/payroll.store'
import { computed, onMounted, ref } from 'vue'; import { storeToRefs } from 'pinia'; import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'; import PageHeader from '@/Components/layout/PageHeader.vue'; import UserForm from '@/Components/users/UserForm.vue'; import { useAdministratorStore } from '@/stores/administrator.store'; import { useUiFeedbackStore } from '@/stores/ui-feedback.store'; import type { EnterpriseUserInput } from '@/types/administrator'
const route = useRoute(); const router = useRouter(); const store = useAdministratorStore(); const feedback = useUiFeedbackStore(); const { knownTeams } = storeToRefs(store); const id = computed(() => route.params.userId as string | undefined); const user = computed(() => id.value ? store.findUser(id.value) : undefined); const dirty = ref(false)
// Compte à modifier et liste complète des équipes, même hors de la page déjà chargée.
const loadingUser = ref(Boolean(id.value) && !user.value)
// Banques proposées pour le numéro de compte (GET /banks, ouvert même sans le module Paie).
const payroll = usePayrollStore(); const { banks, isLoadingBanks } = storeToRefs(payroll); const bankError = ref<string | null>(null)
onMounted(() => { payroll.loadBanks().catch(() => undefined) })
onMounted(async () => { store.loadTeamOptions().catch(() => undefined); if (!id.value) return; try { await store.ensureUsers([id.value]) } finally { loadingUser.value = false } })
onBeforeRouteLeave(async () => !dirty.value || await feedback.askConfirmation({ title: 'Quitter sans enregistrer ?', message: 'Les modifications de cet utilisateur seront perdues.', confirmText: 'Quitter' }))
// Bouton occupé pendant l'appel : un double clic créerait deux comptes.
const saving = ref(false)
async function submit(payload: EnterpriseUserInput) {
  if (saving.value) return
  saving.value = true; dirty.value = false; bankError.value = null; let userId: string
  // Seul l'appel à l'API peut échouer ici : une fois le compte créé, la suite ne doit jamais annoncer un échec.
  try { userId = id.value ? (await store.updateUser(id.value, payload), id.value) : await store.createUser(payload) }
  catch (error) {
    dirty.value = true
    // 422 BANK_INVALID : banque inconnue ou archivée entre-temps, signalée sous le champ.
    if (apiErrorCode(error) === 'BANK_INVALID') { bankError.value = 'Cette banque n’est plus disponible : choisissez-en une autre.'; payroll.loadBanks(true).catch(() => undefined); return }
    feedback.error(delegationErrorMessage(error, 'Impossible d’enregistrer cet utilisateur.')); return
  }
  finally { saving.value = false }
  const created = id.value ? undefined : store.findUser(userId)
  if (created?.role === 'generalSupervisor') {
    // Compte mobile : il s'active sur le téléphone avec le matricule attribué par l'API.
    feedback.success(`Compte créé. Il s’activera sur son téléphone avec son matricule et le code SMS reçu.${created.employeeNumber ? ` Matricule : ${created.employeeNumber}.` : ''}`)
  } else feedback.success(id.value ? 'Utilisateur mis à jour.' : 'Utilisateur créé.')
  await router.push({ name: 'admin-user-details', params: { userId } }) }
</script>
<template><div class="mx-auto w-full max-w-[1050px]"><PageHeader><template #title>{{ id ? 'Modifier l’utilisateur' : 'Nouvel utilisateur' }}</template><template #description>{{ id ? 'Mettez à jour ses informations et ses droits.' : 'Créez le profil puis envoyez une invitation sécurisée.' }}</template><template #actions><v-btn variant="text" prepend-icon="mdi-arrow-left" :to="{ name: 'admin-users' }">Retour</v-btn></template></PageHeader><v-progress-linear v-if="loadingUser" indeterminate color="primary" /><v-alert v-else-if="id && !user" type="error" variant="tonal" title="Utilisateur introuvable" /><UserForm v-else :user="user" :teams="knownTeams" :loading="saving" show-bank-details :banks="banks" :banks-loading="isLoadingBanks" :bank-error="bankError" @submit="submit" @cancel="router.back()" @dirty-change="dirty = $event" /></div></template>
