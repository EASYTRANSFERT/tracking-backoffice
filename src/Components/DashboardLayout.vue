<script setup lang="ts">
import { getApiErrorMessage } from '@/utils/api-error'
import { computed, onMounted, ref, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { useDisplay } from 'vuetify'

import { useColorMode } from '@/composables/useColorMode'
import { useProductTour } from '@/composables/useProductTour'
import ModuleDisabledAlert from '@/Components/common/ModuleDisabledAlert.vue'
import AppSidebar from '@/Components/layout/AppSidebar.vue'
import AppTopbar from '@/Components/layout/AppTopbar.vue'
import OnboardingBar from '@/Components/onboarding/OnboardingBar.vue'
import { useAdministratorStore } from '@/stores/administrator.store'
import { useAuthStore } from '@/stores/auth.store'
import { useOperatorStore } from '@/stores/operator.store'
import { useTenantModulesStore } from '@/stores/tenant-modules.store'
import { useUiFeedbackStore } from '@/stores/ui-feedback.store'
import { useZoneStore } from '@/stores/zone.store'

useColorMode().showStored()

const { lgAndUp } = useDisplay()
const drawer = ref(lgAndUp.value)
const auth = useAuthStore()
const operatorStore = useOperatorStore()
const administratorStore = useAdministratorStore()
const feedback = useUiFeedbackStore()
const route = useRoute()
const productTour = useProductTour()
const tenantModules = useTenantModulesStore()

// Page d'un module optionnel coupé (meta.requiredModule) : le message remplace la page plutôt que des listes vides.
const disabledModule = computed(() => {
  const module = route.meta.requiredModule
  return module && tenantModules.isDisabled(module) ? module : null
})

// Visite guidée proposée à la première arrivée sur l'accueil du rôle (connexion, ou retour à l'accueil plus tard).
watch(() => route.name, productTour.startIfFirstVisit, { immediate: true })

onMounted(async () => {
  try {
    if (auth.activeRole === 'operator') await operatorStore.loadCatalog()
    // Superviseur général : sans accès à GET /platform/tenants/{id}, c'est GET /zones qui dit si le module
    // « Zones et suivi en direct » est coupé (403 TENANT_MODULE_DISABLED, retenu par l'intercepteur de l'API).
    if (auth.activeRole === 'generalSupervisor') void useZoneStore().loadZones().catch(() => undefined)
    // Le superviseur charge son propre périmètre (supervisor.store) depuis ses pages.
    if (auth.activeRole === 'administrator') {
      await Promise.all([
        administratorStore.loadDirectory(),
        administratorStore.loadMissions(),
      ])
    }
  } catch (error) {
    feedback.error(getApiErrorMessage(error, 'Impossible de charger les données du tableau de bord.'))
  }
})

watch(lgAndUp, (isDesktop) => {
  drawer.value = isDesktop
})
</script>

<template>
  <v-layout class="min-h-screen bg-background">
    <AppSidebar v-model="drawer" />
    <AppTopbar @toggle-navigation="drawer = !drawer" />

    <v-main class="bg-background">
      <v-container fluid class="pa-4 pa-md-8">
        <OnboardingBar />
        <ModuleDisabledAlert v-if="disabledModule" :module="disabledModule" />
        <RouterView v-else />
      </v-container>
    </v-main>
  </v-layout>
</template>
