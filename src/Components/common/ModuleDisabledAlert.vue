<script setup lang="ts">
import { computed } from 'vue'

import { useAuthStore } from '@/stores/auth.store'
import { dashboardRouteByRole } from '@/types/roles'
import { moduleDisabledMessage, TENANT_MODULE_LABELS } from '@/utils/tenant-modules'
import type { TenantModule } from '@/types/tenant-module'

/** Page d'un module optionnel coupé (entreprise chargée ou 403 TENANT_MODULE_DISABLED) : rien à montrer, on le dit. */
const props = defineProps<{ module: TenantModule }>()
const auth = useAuthStore()
// L'accueil du superviseur général relève lui-même du module : pas de lien qui ramènerait ici.
const home = computed(() => auth.activeRole && auth.activeRole !== 'generalSupervisor' ? { name: dashboardRouteByRole[auth.activeRole] } : null)
</script>

<template>
  <v-alert
    type="warning"
    variant="tonal"
    icon="mdi-lock-outline"
    :title="`Module ${TENANT_MODULE_LABELS[props.module]} non activé`"
    :text="moduleDisabledMessage(props.module)"
    data-test="module-disabled"
  >
    <template v-if="home" #append><v-btn variant="text" :to="home">Retour à l’accueil</v-btn></template>
  </v-alert>
</template>
