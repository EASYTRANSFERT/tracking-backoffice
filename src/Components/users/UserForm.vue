<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useTenantModules } from '@/composables/useTenantModules'
import { ACCOUNT_NUMBER_MAX_LENGTH, groupBankOptions } from '@/utils/payroll'
import { withoutTrackingRoles } from '@/utils/user-role'
import type { EnterpriseUser, EnterpriseUserInput, EnterpriseUserRole, Team } from '@/types/administrator'
import type { BankResponse } from '@/types/payroll'

const props = withDefaults(defineProps<{
  user?: EnterpriseUser
  teams: Team[]
  loading?: boolean
  fixedRole?: EnterpriseUserRole
  title?: string
  description?: string
  submitLabel?: string
  /** Compte invité par courriel à choisir son mot de passe : aucun mot de passe temporaire. */
  invitation?: boolean
  /** Numéro de compte et banque (fiche employé de l'administrateur) : liste de GET /banks. */
  banks?: BankResponse[]
  showBankDetails?: boolean
  banksLoading?: boolean
  /** 422 BANK_INVALID, affiché sous la banque. */
  bankError?: string | null
}>(), {
  loading: false,
  fixedRole: undefined,
  title: 'Informations utilisateur',
  description: 'Identité, accès et affectation dans l’entreprise',
  submitLabel: undefined,
  invitation: false,
  banks: () => [],
  showBankDetails: false,
  banksLoading: false,
  bankError: null,
})
const emit = defineEmits<{ submit: [payload: EnterpriseUserInput]; cancel: []; dirtyChange: [dirty: boolean] }>()
const form = ref()
const showPassword = ref(false)
const data = reactive<EnterpriseUserInput>({
  employeeNumber: props.user?.employeeNumber ?? '', firstName: props.user?.firstName ?? '',
  lastName: props.user?.lastName ?? '', email: props.user?.email ?? '', phone: props.user?.phone ?? '',
  role: props.fixedRole ?? props.user?.role ?? 'agent', teamId: props.user?.teamId,
  password: '', currentPassword: '',
  accountNumber: props.user?.accountNumber ?? '', bankId: props.user?.bankId,
})
// Banques groupées Banques / Mobile Money ; une banque archivée depuis reste affichée pour pouvoir la retirer.
const bankItems = computed(() => {
  const items = groupBankOptions(props.banks)
  const known = props.banks.some((bank) => bank.id === data.bankId)
  return data.bankId && !known && !props.banksLoading ? [...items, { title: 'Banque archivée ou retirée du catalogue', value: data.bankId }] : items
})
const accountNumberRule = (value: string) => (value ?? '').trim().length <= ACCOUNT_NUMBER_MAX_LENGTH || `${ACCOUNT_NUMBER_MAX_LENGTH} caractères au plus`
// Un administrateur ne crée pas d'autre administrateur : le choix n'existe pas, sauf pour afficher le rôle d'un compte administrateur existant (liste désactivée).
// Superviseur général : proposé seulement avec le module « Zones et suivi en direct ».
const { trackingEnabled } = useTenantModules()
const roleOptions = computed(() => withoutTrackingRoles([
  ...(props.user?.role === 'administrator' ? [{ title: 'Administrateur', value: 'administrator' }] : []),
  { title: 'Superviseur', value: 'supervisor' }, { title: 'Superviseur général', value: 'generalSupervisor' }, { title: 'Chef d’équipe', value: 'teamLeader' }, { title: 'Agent', value: 'agent' },
], trackingEnabled.value, props.user?.role))
const roleCanHaveTeam = computed(() => ['teamLeader', 'agent'].includes(data.role))
// Seuls les superviseurs (de zone) et administrateurs se connectent au back-office : e-mail (et mot de passe à la création) suivent le rôle choisi.
// Le superviseur général utilise l'application mobile, comme le chef d'équipe : nom et téléphone seulement, jamais de mot de passe.
const roleHasCredentials = computed(() => ['supervisor', 'administrator'].includes(data.role))
const isMobileAccount = computed(() => ['teamLeader', 'agent', 'generalSupervisor'].includes(data.role))
const required = (value: string) => Boolean(value?.trim()) || 'Ce champ est obligatoire'
const email = (value: string) => /.+@.+\..+/.test(value) || 'Adresse e-mail invalide'
const normalizePhone = (value: string) => value.replace(/[\s().-]/g, '')
const internationalPhone = (value: string) =>
  /^\+[1-9]\d{7,14}$/.test(normalizePhone(value)) ||
  'Ajoutez l’indicatif pays, par exemple +2250700000000'
// À la modification, le mot de passe est facultatif : s'il est saisi, il passe par PATCH /users/{id}/password, qui exige l'actuel.
const passwordRequired = computed(() => !props.user)
const currentPasswordRule = (value: string) => !data.password || Boolean(value) || 'Saisissez le mot de passe actuel'
const passwordRule = (value: string) => (!value && !passwordRequired.value) || strongEnoughPassword(value)
const strongEnoughPassword = (value: string) =>
  value.length >= 12 || 'Le mot de passe doit contenir au moins 12 caractères'
// Photo de profil : exigée par l'API à la création d'un agent ou d'un chef d'équipe (envoi en multipart),
// facultative pour un superviseur général. Les comptes back-office se créent toujours sans photo ; elle se change ensuite depuis la fiche.
// Aucun contrôle côté client : le serveur vérifie la photo (présence, type, taille) et son message est affiché tel quel.
const photo = ref<File | File[] | null>(null)
const photoFile = computed(() => (Array.isArray(photo.value) ? photo.value[0] : photo.value) ?? undefined)
const photoPreview = ref<string>()
const showPhoto = computed(() => !props.user && isMobileAccount.value)
// L'URL d'aperçu est libérée au changement de fichier comme au démontage (arrêt du watcher).
watch(photoFile, (file, _old, onCleanup) => {
  const url = file?.type.startsWith('image/') ? URL.createObjectURL(file) : undefined
  photoPreview.value = url
  onCleanup(() => { if (url) URL.revokeObjectURL(url) })
  emit('dirtyChange', true)
})
watch(data, () => emit('dirtyChange', true), { deep: true })
watch(() => data.role, () => {
  if (!roleCanHaveTeam.value) data.teamId = undefined
  if (!showPhoto.value) photo.value = null
})
async function submit() {
  const result = await form.value?.validate()
  if (!result?.valid) return
  emit('dirtyChange', false)
  emit('submit', {
    ...data,
    email: roleHasCredentials.value ? data.email : '',
    password: roleHasCredentials.value ? data.password : '',
    phone: normalizePhone(data.phone),
    teamId: data.teamId || undefined,
    photo: showPhoto.value ? photoFile.value : undefined,
    accountNumber: props.showBankDetails ? data.accountNumber?.trim() ?? '' : undefined,
    bankId: props.showBankDetails ? data.bankId ?? '' : undefined,
  })
}
</script>

<template>
  <v-form ref="form" @submit.prevent="submit">
    <v-card>
      <v-card-title class="flex items-center gap-3 px-6 py-5"><v-avatar color="red-lighten-5" rounded="lg"><v-icon icon="mdi-account-edit-outline" color="primary" /></v-avatar><div><h2 class="text-base font-bold">{{ title }}</h2><p class="mt-1 text-xs font-normal text-[#747985]">{{ description }}</p></div></v-card-title>
      <v-divider />
      <v-card-text class="grid gap-x-5 gap-y-2 px-6 py-6 md:grid-cols-2">
        <div v-if="showPhoto" class="flex items-start gap-4 md:col-span-2">
          <v-avatar size="72" color="grey-lighten-3">
            <v-img v-if="photoPreview" :src="photoPreview" alt="Aperçu de la photo de profil" cover />
            <v-icon v-else icon="mdi-account-circle-outline" size="40" color="grey" />
          </v-avatar>
          <v-file-input
            v-model="photo"
            class="flex-1"
            variant="outlined"
            label="Photo de profil"
            accept="image/jpeg,image/png,image/webp"
            prepend-icon=""
            prepend-inner-icon="mdi-camera"
            show-size
            clearable
            :hint="data.role === 'generalSupervisor' ? 'Facultative — visage bien visible, JPEG, PNG ou WebP, 5 Mo maximum' : 'Visage bien visible — JPEG, PNG ou WebP, 5 Mo maximum'"
            persistent-hint
          />
        </div>
        <v-text-field v-model="data.firstName" label="Prénom" :rules="[required]" />
        <v-text-field v-model="data.lastName" label="Nom" :rules="[required]" />
        <v-text-field v-model="data.phone" label="Téléphone" placeholder="+2250700000000" hint="Format international avec indicatif pays" persistent-hint inputmode="tel" autocomplete="tel" :rules="[required,internationalPhone]" maxlength="14"/>
        <v-text-field v-if="user && !invitation && roleHasCredentials" v-model="data.currentPassword" label="Mot de passe actuel" :type="showPassword ? 'text' : 'password'" autocomplete="current-password" hint="Requis pour changer le mot de passe" persistent-hint :rules="[currentPasswordRule]" />
        <v-text-field v-if="!invitation && roleHasCredentials" v-model="data.password" :label="user ? 'Nouveau mot de passe' : 'Mot de passe temporaire'" :type="showPassword ? 'text' : 'password'" :append-inner-icon="showPassword ? 'mdi-eye-outline' : 'mdi-eye-off-outline'" @click:append-inner="showPassword = !showPassword" autocomplete="new-password" hint="12 caractères minimum" persistent-hint counter :rules="passwordRequired ? [required, strongEnoughPassword] : [passwordRule]" />
        <v-select v-if="!fixedRole" v-model="data.role" label="Rôle" :disabled="Boolean(user)" hint="Le rôle d’un compte existant ne se modifie pas" :persistent-hint="Boolean(user)" :items="roleOptions" :rules="[required]" />
        <v-text-field v-else label="Rôle" model-value="Administrateur" readonly />
        <v-text-field v-if="roleHasCredentials" v-model="data.email" label="E-mail professionnel" type="email" :rules="[required,email]" :hint="invitation ? 'Le lien pour choisir le mot de passe sera envoyé à cette adresse.' : undefined" :persistent-hint="invitation" />
        <v-select
          v-if="roleCanHaveTeam"
          v-model="data.teamId"
          label="Équipe"
          :items="teams"
          item-title="name"
          item-value="id"
          clearable
          :hint="data.role === 'teamLeader' ? 'Facultatif — le chef sera rattaché à l’équipe dont il prendra la tête.' : 'Facultatif — l’agent pourra être ajouté à une équipe plus tard.'"
          persistent-hint
        />
        <template v-if="showBankDetails">
          <div class="md:col-span-2 mt-2 flex items-center gap-2 text-sm font-semibold text-[#292d38]"><v-icon icon="mdi-bank-outline" size="18" color="primary" />Coordonnées bancaires <span class="text-xs font-normal text-[#747985]">— facultatives, reprises sur la fiche de paie</span></div>
          <v-text-field v-model="data.accountNumber" label="Numéro de compte" placeholder="RIB ou numéro mobile money" :counter="ACCOUNT_NUMBER_MAX_LENGTH" :maxlength="ACCOUNT_NUMBER_MAX_LENGTH" :rules="[accountNumberRule]" clearable />
          <v-select v-model="data.bankId" label="Banque" :items="bankItems" :loading="banksLoading" :error-messages="bankError ?? undefined" clearable no-data-text="Aucune banque au catalogue" />
        </template>
        <v-alert v-if="!user && data.role === 'generalSupervisor'" type="info" variant="tonal" density="compact" class="md:col-span-2 mt-2">
          Le superviseur général utilise l’application mobile : il l’activera sur son téléphone avec son matricule et le code SMS reçu. Ni e-mail ni mot de passe.
        </v-alert>
      </v-card-text>
    </v-card>
    <div class="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      <v-btn variant="outlined"
             color="secondary"
             size="large"
             @click="emit('dirtyChange', false);
             emit('cancel')">Annuler</v-btn>
             <v-btn type="submit"
                    color="primary"
                    size="large"
                    prepend-icon="mdi-content-save-outline"
                    :loading="loading">{{ submitLabel ?? (user ? 'Enregistrer les modifications' : isMobileAccount ? 'Créer le compte' : 'Créer et inviter') }}</v-btn>
                  </div>
  </v-form>
</template>
