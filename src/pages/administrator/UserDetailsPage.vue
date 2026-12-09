<script setup lang="ts">
import { fullName, nameOr } from '@/utils/people'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppStatusChip from '@/Components/AppStatusChip.vue'
import AppEmptyState from '@/Components/common/AppEmptyState.vue'
import DeviceReplacementDialog from '@/Components/devices/DeviceReplacementDialog.vue'
import DeviceRevokeDialog from '@/Components/devices/DeviceRevokeDialog.vue'
import DeviceTable from '@/Components/devices/DeviceTable.vue'
import PageHeader from '@/Components/layout/PageHeader.vue'
import TotpConfirmDialog from '@/Components/security/TotpConfirmDialog.vue'
import UserAvatar from '@/Components/users/UserAvatar.vue'
import WorkScheduleCard from '@/Components/users/WorkScheduleCard.vue'
import { useDeviceRevocation } from '@/composables/useDeviceRevocation'
import { useBusy } from '@/composables/useBusy'
import { getApiErrorMessage } from '@/utils/api-error'
import { assignableRoleOptions, roleLabels, userRoleErrorMessage, withoutTrackingRoles } from '@/utils/user-role'
import { useTenantModules } from '@/composables/useTenantModules'
import { useDeviceStore } from '@/stores/device.store'
import { useAdministratorStore } from '@/stores/administrator.store'
import { usePayrollStore } from '@/stores/payroll.store'
import { bankLabel } from '@/utils/payroll'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import type { EnterpriseUserRole } from '@/types/administrator'
import type { DeviceResponse } from '@/types/device'
const route = useRoute(); const store = useAdministratorStore(); const feedback = useUiFeedbackStore(); const user = computed(() => store.findUser(route.params.userId as string)); const team = computed(() => store.findTeam(user.value?.teamId)); const canReactivate = computed(() => store.canReactivateUsers)
const router = useRouter(); const deviceStore = useDeviceStore(); const revocation = useDeviceRevocation(); const userId = computed(() => route.params.userId as string); const devices = computed(() => deviceStore.devicesByUser[userId.value] ?? [])
const payroll = usePayrollStore(); const bankName = computed(() => { const id = user.value?.bankId; if (!id) return 'Non renseignée'; const bank = payroll.findBank(id); return bank ? bankLabel(bank) : 'Banque archivée' })
onMounted(() => { payroll.loadBanks().catch(() => undefined) })
const viewDevice = (device: DeviceResponse) => router.push({ name: 'admin-device-details', params: { deviceId: device.id } })
onMounted(() => { store.ensureUsers([userId.value]).catch(() => undefined); store.loadTeamOptions().catch(() => undefined); deviceStore.loadUserDevices(userId.value).catch((error) => feedback.error(getApiErrorMessage(error, 'Impossible de charger les appareils de cet utilisateur.'))) })
// Seuls les comptes mobiles (agents, chefs d'équipe, superviseurs généraux) ont un téléphone ; un compte désactivé ne peut pas en changer.
const canReplaceDevice = computed(() => user.value?.status !== 'disabled' && ['agent', 'teamLeader', 'generalSupervisor'].includes(user.value?.role ?? ''))
const replacementTarget = ref(false); const replacementError = ref<string | null>(null)
const openReplacement = () => { replacementError.value = null; replacementTarget.value = true }
async function replaceDevice(reason: string | undefined, code: string) {
  replacementError.value = null
  try {
    const result = await deviceStore.replaceUserDevice(userId.value, reason, code)
    feedback.success(result.revokedDeviceIds.length ? 'Ancien téléphone révoqué : la personne peut activer le nouveau.' : 'Aucun appareil actif à révoquer : la personne peut activer le nouveau.')
    replacementTarget.value = false
  } catch (error) { replacementError.value = getApiErrorMessage(error, 'Impossible d’autoriser le changement de téléphone.') }
}
// Le rôle se change seul (PUT /users/{id}/roles), avec un code TOTP ; l'administrateur n'est ni attribuable ni modifiable ici.
// Sans le module « Zones et suivi en direct » : ni rôle Superviseur général à attribuer, ni horaires de suivi.
const { trackingEnabled } = useTenantModules()
const roleOptions = computed(() => withoutTrackingRoles(assignableRoleOptions, trackingEnabled.value, user.value?.role))
const canChangeRole = computed(() => Boolean(user.value) && user.value!.role !== 'administrator' && user.value!.status !== 'disabled')
const selectedRole = ref<Exclude<EnterpriseUserRole, 'administrator'>>()
const roleChanged = computed(() => Boolean(selectedRole.value) && selectedRole.value !== user.value?.role)
watch(() => user.value?.role, (role) => { selectedRole.value = role === 'administrator' ? undefined : role }, { immediate: true })
const roleDialog = ref(false); const roleSaving = ref(false); const roleError = ref<string | null>(null)
const openRoleDialog = () => { roleError.value = null; roleDialog.value = true }
// Devenir superviseur général remet un compte actif en attente d'activation (nouvelle activation mobile).
const roleWarning = computed(() => selectedRole.value === 'generalSupervisor' && user.value?.status === 'active'
  ? 'Ce compte repassera « En attente d’activation » : la personne devra activer l’application mobile avec son matricule et le code SMS reçu.'
  : null)
async function saveRole(code: string) {
  if (!user.value || !selectedRole.value) return
  roleSaving.value = true; roleError.value = null
  try {
    await store.changeUserRole(user.value.id, selectedRole.value, code)
    roleDialog.value = false
    feedback.success('Rôle modifié.')
  } catch (error) { roleError.value = userRoleErrorMessage(error) ?? getApiErrorMessage(error, 'Impossible de modifier le rôle.') }
  finally { roleSaving.value = false }
}
// Photo de profil : exigée pour un agent ou un chef d'équipe, absente des comptes créés avant cette règle (ou promus chef d'équipe).
const photoMissing = computed(() => Boolean(user.value) && !user.value!.photoUrl && (user.value!.role === 'agent' || user.value!.role === 'teamLeader'))
const photoPicker = ref<HTMLInputElement>(); const photoUpload = useBusy()
const openPhotoPicker = () => photoPicker.value?.click()
async function changePhoto(event: Event) {
  const input = event.target as HTMLInputElement; const file = input.files?.[0]; input.value = ''
  if (!file || !user.value) return
  try { await photoUpload.run(() => store.replaceUserPhoto(user.value!.id, file)); photoRefreshed = false; feedback.success('Photo de profil mise à jour.') }
  catch (error) { feedback.error(getApiErrorMessage(error, 'Impossible d’enregistrer la photo.')) }
}
// L'URL signée expire (5 min) : on relit l'utilisateur une seule fois pour en obtenir une neuve.
let photoRefreshed = false
function refreshPhoto() { if (photoRefreshed || !user.value) return; photoRefreshed = true; store.refreshUser(user.value.id).catch(() => undefined) }
const statusChange = useBusy()
async function changeStatus() { if (!user.value) return; const wasDisabled = user.value.status === 'disabled'; if (wasDisabled && !canReactivate.value) { feedback.error("L’API ne fournit pas encore de réactivation utilisateur."); return } const action = wasDisabled ? 'Réactiver' : 'Désactiver'; const confirmed = await feedback.askConfirmation({ title: `${action} ce compte ?`, message: `Cette action concerne ${fullName(user.value)}.`, confirmText: action, color: wasDisabled ? 'success' : 'error' }); if (!confirmed) return; try { await statusChange.run(() => store.toggleUserStatus(user.value!.id)); feedback.success(wasDisabled ? 'Compte réactivé.' : 'Compte désactivé.') } catch (error) { feedback.error(getApiErrorMessage(error, 'Action impossible.')) } }
</script>
<template>
  <div class="mx-auto w-full max-w-[1050px]">
    <PageHeader>
      <template #title>{{ nameOr(user, 'Utilisateur introuvable') }}</template>
      <template #description>Profil, accès et affectation de l’utilisateur.</template>
      <template #actions><v-btn variant="outlined" prepend-icon="mdi-arrow-left" :to="{ name: 'admin-users' }">Retour</v-btn>
      <v-btn v-if="user" variant="outlined" color="primary" prepend-icon="mdi-pencil-outline" :to="{ name: 'admin-user-edit', params: { userId: user.id } }">Modifier</v-btn>
      </template>
    </PageHeader>
    <v-alert v-if="!user" type="error" variant="tonal" title="Utilisateur introuvable" /><div v-else class="grid gap-6 lg:grid-cols-[1fr_320px]"><v-card><v-card-title class="px-6 py-5">Informations professionnelles</v-card-title>
        <v-divider />
        <v-card-text class="grid gap-5 px-6 py-6 sm:grid-cols-2"><div>
          <p class="text-xs text-[#848484]">E-mail</p>
          <p class="mt-1 font-medium">{{ user.email }}</p>
        </div>
        <div>
          <p class="text-xs text-[#848484]">Téléphone</p>
          <p class="mt-1 font-medium">{{ user.phone }}</p>
        </div>
        <div>
          <p class="text-xs text-[#848484]">Matricule</p>
          <p class="mt-1 font-medium">{{ user.employeeNumber }}</p>
        </div>
        <div>
          <p class="text-xs text-[#848484]">Numéro de compte</p>
          <p class="mt-1 font-medium break-all">{{ user.accountNumber || 'Non renseigné' }}</p>
        </div>
        <div>
          <p class="text-xs text-[#848484]">Banque</p>
          <p class="mt-1 font-medium">{{ bankName }}</p>
        </div>
        <div>
          <p class="text-xs text-[#848484]">Équipe</p>
          <p class="mt-1 font-medium">{{ team?.name ?? 'Aucune' }}</p>
        </div>
        <div>
          <p class="text-xs text-[#848484]">Rôle</p>
          <p v-if="!canChangeRole" class="mt-1 font-medium">{{ roleLabels[user.role] }}</p>
          <div v-else class="mt-1 flex items-start gap-2">
            <v-select v-model="selectedRole" :items="roleOptions" density="compact" hide-details aria-label="Rôle" class="min-w-0 flex-1" />
            <v-btn color="primary" variant="flat" :disabled="!roleChanged" @click="openRoleDialog">Enregistrer</v-btn>
          </div>
        </div>
      </v-card-text>
    </v-card>
    <v-card>
      <v-card-text class="pa-6">
        <div class="flex flex-col items-center gap-3 text-center">
          <UserAvatar :user="user" size="112" @photo-error="refreshPhoto" />
          <v-chip v-if="photoMissing" color="warning" variant="tonal" size="small" prepend-icon="mdi-camera-off-outline">Photo manquante</v-chip>
          <input ref="photoPicker" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" @change="changePhoto">
          <v-btn variant="outlined" color="primary" size="small" prepend-icon="mdi-camera" :loading="photoUpload.isBusy.value" @click="openPhotoPicker">Changer la photo</v-btn>
        </div>
        <v-divider class="my-5" />
        <div class="flex items-center justify-between">
          <span class="font-bold">État du compte</span>
          <AppStatusChip :status="user.status" />
        </div>
        <v-divider class="my-5" />
        <v-btn block variant="tonal" :color="user.status === 'disabled' ? 'success' : 'error'" :prepend-icon="user.status === 'disabled' ? 'mdi-account-check-outline' : 'mdi-account-off-outline'" :loading="statusChange.isBusy.value" @click="changeStatus">{{ user.status === 'disabled' ? 'Réactiver le compte' : 'Désactiver le compte' }}</v-btn></v-card-text></v-card></div><WorkScheduleCard v-if="trackingEnabled && user?.role === 'generalSupervisor'" :user-id="user.id" class="mt-6" /><v-card v-if="user" class="mt-6 overflow-hidden"><v-card-title class="d-flex align-center px-6 py-5">Appareils<v-spacer /><v-btn v-if="canReplaceDevice" :disabled="!devices.length" :class="{ '!bg-[#ececec] !text-kaybic-grey !opacity-100': !devices.length }" variant="tonal" color="warning" size="small" prepend-icon="mdi-cellphone-sync" @click="openReplacement">Changer de téléphone</v-btn></v-card-title><v-divider /><DeviceTable v-if="devices.length" :devices="devices" :agent-name="deviceStore.agentName" :show-agent="false" @view="viewDevice" @revoke="revocation.open" /><AppEmptyState v-else icon="mdi-cellphone-off" title="Aucun appareil" description="L’appareil apparaîtra ici quand l’utilisateur activera l’application mobile." /></v-card>
      <TotpConfirmDialog v-model="roleDialog" :warning="roleWarning" title="Changer le rôle" :message="`Le rôle de ${nameOr(user, 'cet utilisateur')} passera à « ${selectedRole ? roleLabels[selectedRole] : ''} ». `" confirm-text="Modifier le rôle" :loading="roleSaving" :error-message="roleError" @confirm="saveRole" /><DeviceReplacementDialog :user="replacementTarget ? user ?? null : null" :loading="deviceStore.isReplacing" :error-message="replacementError" @submit="replaceDevice" @cancel="replacementTarget = false" /><DeviceRevokeDialog :device="revocation.target.value" :agent-name="revocation.targetAgentName.value" :loading="revocation.isRevoking.value" :error-message="revocation.errorMessage.value" @submit="revocation.submit" @cancel="revocation.close" /></div></template>
