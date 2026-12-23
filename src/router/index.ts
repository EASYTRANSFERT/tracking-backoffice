import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth.store'
import { dashboardRouteByRole } from '@/types/roles'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: {
        name: 'login',
      },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/pages/LoginPage.vue'),
    },
    {
      // Lien d'invitation envoyé par courriel à la création d'un compte back-office.
      path: '/password/setup',
      name: 'password-setup',
      component: () => import('@/pages/PasswordSetupPage.vue'),
    },
    {
      path: '/dashboard',
      component: () => import('@/Components/DashboardLayout.vue'),
      meta: { requiresAuth: true },
      children: [
        {
          path: '',
          name: 'dashboard',
          component: () => import('@/pages/OperatorDashboardPage.vue'),
          meta: { title: 'Dashboard', allowedRoles: ['operator'] },
        },
        {
          path: 'companies',
          name: 'companies',
          component: () => import('@/pages/operator/CompaniesPage.vue'),
          meta: { title: 'Entreprises', allowedRoles: ['operator'] },
        },
        {
          path: 'companies/new',
          name: 'company-create',
          component: () => import('@/pages/operator/CompanyFormPage.vue'),
          meta: { title: 'Nouvelle entreprise', allowedRoles: ['operator'] },
        },
        {
          path: 'companies/:companyId',
          name: 'company-details',
          component: () => import('@/pages/operator/CompanyDetailsPage.vue'),
          meta: { title: 'Détail entreprise', allowedRoles: ['operator'] },
        },
        {
          path: 'companies/:companyId/edit',
          name: 'company-edit',
          component: () => import('@/pages/operator/CompanyFormPage.vue'),
          meta: { title: 'Modifier l’entreprise', allowedRoles: ['operator'] },
        },
        {
          path: 'companies/:companyId/administrators/new',
          name: 'company-admin-create',
          component: () => import('@/pages/operator/CompanyAdministratorFormPage.vue'),
          meta: { title: 'Nouvel administrateur', allowedRoles: ['operator'] },
        },
        {
          path: 'companies/:companyId/employees/import',
          name: 'company-employee-import',
          component: () => import('@/pages/operator/CompanyEmployeeImportPage.vue'),
          meta: { title: 'Importer des employés', allowedRoles: ['operator'] },
        },
        {
          path: 'offers',
          name: 'offers',
          component: () => import('@/pages/operator/OffersPage.vue'),
          meta: { title: 'Offres', allowedRoles: ['operator'] },
        },
        {
          path: 'offers/new',
          name: 'offer-create',
          component: () => import('@/pages/operator/OfferFormPage.vue'),
          meta: { title: 'Nouvelle offre', allowedRoles: ['operator'] },
        },
        {
          path: 'offers/:offerId',
          name: 'offer-details',
          component: () => import('@/pages/operator/OfferDetailsPage.vue'),
          meta: { title: 'Détail offre', allowedRoles: ['operator'] },
        },
        {
          path: 'offers/:offerId/edit',
          name: 'offer-edit',
          component: () => import('@/pages/operator/OfferFormPage.vue'),
          meta: { title: 'Modifier l’offre', allowedRoles: ['operator'] },
        },
        {
          path: 'demo-requests',
          name: 'demo-requests',
          component: () => import('@/pages/operator/DemoRequestsPage.vue'),
          meta: { title: 'Demandes de démo', allowedRoles: ['operator'] },
        },
        {
          path: 'platform-monitoring',
          name: 'platform-monitoring',
          component: () => import('@/pages/operator/PlatformMonitoringPage.vue'),
          meta: { title: 'Supervision', allowedRoles: ['operator'] },
        },
        {
          path: 'banks',
          name: 'banks',
          component: () => import('@/pages/operator/BanksPage.vue'),
          meta: { title: 'Banques', allowedRoles: ['operator'] },
        },
        {
          path: 'audit-logs',
          name: 'audit-logs',
          component: () => import('@/pages/AuditLogsPage.vue'),
          meta: { title: 'Journal d’audit', allowedRoles: ['operator'] },
        },
        {
          path: 'account/password',
          name: 'change-password',
          component: () => import('@/pages/ChangePasswordPage.vue'),
          meta: {
            title: 'Changer le mot de passe',
            allowedRoles: ['operator', 'administrator', 'supervisor', 'generalSupervisor'],
          },
        },
        {
          path: 'settings',
          name: 'settings',
          component: () => import('@/pages/SettingsPage.vue'),
          meta: {
            title: 'Paramètres',
            allowedRoles: ['operator', 'administrator', 'supervisor', 'generalSupervisor'],
          },
        },
      ],
    },
    {
      path: '/admin',
      component: () => import('@/Components/DashboardLayout.vue'),
      meta: { requiresAuth: true },
      children: [
        {
          path: '',
          name: 'admin-dashboard',
          component: () => import('@/pages/administrator/AdministratorDashboardPage.vue'),
          meta: { title: 'Dashboard', allowedRoles: ['administrator'] },
        },
        {
          path: 'users',
          name: 'admin-users',
          component: () => import('@/pages/administrator/UsersPage.vue'),
          meta: { title: 'Agents', allowedRoles: ['administrator'] },
        },
        {
          path: 'users/new',
          name: 'admin-user-create',
          component: () => import('@/pages/administrator/UserFormPage.vue'),
          meta: { title: 'Nouvel utilisateur', allowedRoles: ['administrator'] },
        },
        {
          path: 'users/import',
          name: 'admin-user-import',
          component: () => import('@/pages/administrator/UserImportPage.vue'),
          meta: { title: 'Importer les matricules', allowedRoles: ['administrator'] },
        },
        {
          path: 'users/import-employees',
          name: 'admin-employee-import',
          component: () => import('@/pages/administrator/EmployeeImportPage.vue'),
          meta: { title: 'Importer des employés', allowedRoles: ['administrator'] },
        },
        {
          path: 'assignments/import',
          name: 'admin-assignment-import',
          component: () => import('@/pages/administrator/AssignmentImportPage.vue'),
          meta: { title: 'Importer les affectations', allowedRoles: ['administrator'] },
        },
        {
          path: 'users/:userId',
          name: 'admin-user-details',
          component: () => import('@/pages/administrator/UserDetailsPage.vue'),
          meta: { title: 'Détail utilisateur', allowedRoles: ['administrator'] },
        },
        {
          path: 'users/:userId/edit',
          name: 'admin-user-edit',
          component: () => import('@/pages/administrator/UserFormPage.vue'),
          meta: { title: 'Modifier l’utilisateur', allowedRoles: ['administrator'] },
        },
        {
          path: 'teams',
          name: 'admin-teams',
          component: () => import('@/pages/administrator/TeamsPage.vue'),
          meta: { title: 'Équipes', allowedRoles: ['administrator'] },
        },
        {
          path: 'teams/new',
          name: 'admin-team-create',
          component: () => import('@/pages/administrator/TeamFormPage.vue'),
          meta: { title: 'Nouvelle équipe', allowedRoles: ['administrator'] },
        },
        {
          path: 'teams/:teamId',
          name: 'admin-team-details',
          component: () => import('@/pages/administrator/TeamDetailsPage.vue'),
          meta: { title: 'Détail équipe', allowedRoles: ['administrator'] },
        },
        {
          path: 'teams/:teamId/edit',
          name: 'admin-team-edit',
          component: () => import('@/pages/administrator/TeamFormPage.vue'),
          meta: { title: 'Modifier l’équipe', allowedRoles: ['administrator'] },
        },
        {
          path: 'sites',
          name: 'admin-sites',
          component: () => import('@/pages/administrator/SitesPage.vue'),
          meta: { title: 'Sites', allowedRoles: ['administrator'] },
        },
        {
          path: 'sites/new',
          name: 'admin-site-create',
          component: () => import('@/pages/administrator/SiteFormPage.vue'),
          meta: { title: 'Nouveau site', allowedRoles: ['administrator'], hasStepper: true },
        },
        {
          path: 'sites/import',
          name: 'admin-site-import',
          component: () => import('@/pages/administrator/SiteImportPage.vue'),
          meta: { title: 'Importer des sites', allowedRoles: ['administrator'] },
        },
        {
          path: 'sites/:siteId',
          name: 'admin-site-details',
          component: () => import('@/pages/administrator/SiteDetailsPage.vue'),
          meta: { title: 'Détail site', allowedRoles: ['administrator'] },
        },
        {
          path: 'sites/:siteId/edit',
          name: 'admin-site-edit',
          component: () => import('@/pages/administrator/SiteFormPage.vue'),
          meta: { title: 'Modifier le site', allowedRoles: ['administrator'], hasStepper: true },
        },
        {
          path: 'periods',
          name: 'admin-periods',
          component: () => import('@/pages/administrator/PeriodsPage.vue'),
          meta: { title: 'Périodes', allowedRoles: ['administrator'] },
        },
        {
          path: 'periods/:periodId',
          name: 'admin-period-details',
          component: () => import('@/pages/administrator/PeriodDetailsPage.vue'),
          meta: { title: 'Détail de la période', allowedRoles: ['administrator'] },
        },
        {
          path: 'adjustments',
          name: 'admin-adjustments',
          component: () => import('@/pages/administrator/AdjustmentsPage.vue'),
          meta: { title: 'Régularisations', allowedRoles: ['administrator'] },
        },
        {
          path: 'missions',
          name: 'admin-missions',
          component: () => import('@/pages/administrator/MissionsPage.vue'),
          meta: { title: 'Missions', allowedRoles: ['administrator'] },
        },
        {
          path: 'missions/new',
          name: 'admin-mission-create',
          component: () => import('@/pages/administrator/MissionFormPage.vue'),
          meta: { title: 'Nouvelle mission', allowedRoles: ['administrator'], hasStepper: true },
        },
        {
          path: 'zones',
          name: 'admin-zones',
          component: () => import('@/pages/administrator/ZonesPage.vue'),
          meta: { title: 'Zones', allowedRoles: ['administrator'], requiredModule: 'TRACKING' },
        },
        {
          path: 'zones/:zoneId',
          name: 'admin-zone-details',
          component: () => import('@/pages/administrator/ZoneDetailsPage.vue'),
          meta: { title: 'Détail zone', allowedRoles: ['administrator'], requiredModule: 'TRACKING' },
        },
        {
          path: 'checks',
          name: 'admin-checks',
          component: () => import('@/pages/administrator/ChecksPage.vue'),
          meta: { title: 'Contrôles', allowedRoles: ['administrator'] },
        },
        {
          path: 'missions/:missionId',
          name: 'admin-mission-details',
          component: () => import('@/pages/administrator/MissionDetailsPage.vue'),
          meta: { title: 'Détail mission', allowedRoles: ['administrator'] },
        },
        {
          path: 'missions/:missionId/edit',
          name: 'admin-mission-edit',
          component: () => import('@/pages/administrator/MissionFormPage.vue'),
          meta: { title: 'Modifier la mission', allowedRoles: ['administrator'], hasStepper: true },
        },
        {
          path: 'devices',
          name: 'admin-devices',
          component: () => import('@/pages/administrator/DevicesPage.vue'),
          meta: { title: 'Appareils', allowedRoles: ['administrator'] },
        },
        {
          path: 'devices/:deviceId',
          name: 'admin-device-details',
          component: () => import('@/pages/administrator/DeviceDetailsPage.vue'),
          meta: { title: 'Détail appareil', allowedRoles: ['administrator'] },
        },
        {
          path: 'qr-codes',
          name: 'admin-qr-codes',
          component: () => import('@/pages/administrator/QrCodesPage.vue'),
          meta: { title: 'QR codes', allowedRoles: ['administrator'] },
        },
        {
          // Module Paie : un seul écran à onglets (?tab=rates|bank-details|sheets), masqué si le module n'est pas activé.
          path: 'payroll',
          name: 'admin-payroll',
          component: () => import('@/pages/administrator/PayrollPage.vue'),
          meta: { title: 'Paie', allowedRoles: ['administrator'], requiredModule: 'PAYROLL' },
        },
        {
          path: 'audit-logs',
          name: 'admin-audit-logs',
          component: () => import('@/pages/AuditLogsPage.vue'),
          meta: { title: 'Journal d’audit', allowedRoles: ['administrator'] },
        },
        {
          path: 'settings',
          name: 'admin-settings',
          component: () => import('@/pages/SettingsPage.vue'),
          meta: { title: 'Paramètres', allowedRoles: ['administrator'] },
        },
        {
          path: 'settings/entreprise',
          name: 'admin-company-settings',
          component: () => import('@/pages/administrator/CompanySettingsPage.vue'),
          meta: { title: 'Paramètres de l’entreprise', allowedRoles: ['administrator'] },
        },
        {
          path: 'settings/droits',
          name: 'admin-supervisor-rights',
          component: () => import('@/pages/administrator/SupervisorRightsPage.vue'),
          meta: { title: 'Gestion des droits', allowedRoles: ['administrator'] },
        },
      ],
    },
    {
      path: '/supervisor',
      component: () => import('@/Components/DashboardLayout.vue'),
      meta: { requiresAuth: true },
      children: [
        {
          path: '',
          name: 'supervisor-dashboard',
          component: () => import('@/pages/supervisor/SupervisorDashboardPage.vue'),
          meta: { title: 'Dashboard', allowedRoles: ['supervisor'] },
        },
        {
          path: 'missions',
          name: 'supervisor-missions',
          component: () => import('@/pages/supervisor/SupervisorMissionsPage.vue'),
          meta: { title: 'Mes missions', allowedRoles: ['supervisor'] },
        },
        {
          path: 'missions/:missionId',
          name: 'supervisor-mission-details',
          component: () => import('@/pages/supervisor/SupervisorMissionDetailsPage.vue'),
          meta: { title: 'Détail mission', allowedRoles: ['supervisor'] },
        },
        {
          path: 'checks',
          name: 'supervisor-checks',
          component: () => import('@/pages/administrator/ChecksPage.vue'),
          meta: { title: 'Contrôles', allowedRoles: ['supervisor'] },
        },
        {
          path: 'adjustments',
          name: 'supervisor-adjustments',
          component: () => import('@/pages/administrator/AdjustmentsPage.vue'),
          meta: { title: 'Régularisations', allowedRoles: ['supervisor'] },
        },
        {
          path: 'periods',
          name: 'supervisor-periods',
          component: () => import('@/pages/administrator/PeriodsPage.vue'),
          meta: { title: 'Périodes', allowedRoles: ['supervisor'] },
        },
        {
          path: 'periods/:periodId',
          name: 'supervisor-period-details',
          component: () => import('@/pages/administrator/PeriodDetailsPage.vue'),
          meta: { title: 'Détail de la période', allowedRoles: ['supervisor'] },
        },
        {
          path: 'settings',
          name: 'supervisor-settings',
          component: () => import('@/pages/SettingsPage.vue'),
          meta: { title: 'Paramètres', allowedRoles: ['supervisor'] },
        },
      ],
    },
    {
      // Superviseur général : lecture seule, sur les missions des zones où il est désigné (filtrage fait par l'API).
      // Il n'existe que par le module « Zones et suivi en direct » (requiredModule) : module coupé, ses pages le disent.
      path: '/general-supervisor',
      component: () => import('@/Components/DashboardLayout.vue'),
      meta: { requiresAuth: true, allowedRoles: ['generalSupervisor'] },
      children: [
        { path: '', redirect: { name: 'general-supervisor-missions' } },
        {
          path: 'missions',
          name: 'general-supervisor-missions',
          component: () => import('@/pages/general-supervisor/GeneralSupervisorMissionsPage.vue'),
          meta: { title: 'Missions', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'missions/:missionId',
          name: 'general-supervisor-mission-details',
          component: () => import('@/pages/supervisor/SupervisorMissionDetailsPage.vue'),
          meta: { title: 'Détail mission', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'zones',
          name: 'general-supervisor-zones',
          component: () => import('@/pages/general-supervisor/GeneralSupervisorZonesPage.vue'),
          meta: { title: 'Zones', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'zones/:zoneId',
          name: 'general-supervisor-zone-details',
          component: () => import('@/pages/administrator/ZoneDetailsPage.vue'),
          meta: { title: 'Détail zone', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'sites',
          name: 'general-supervisor-sites',
          component: () => import('@/pages/general-supervisor/GeneralSupervisorSitesPage.vue'),
          meta: { title: 'Sites', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'teams',
          name: 'general-supervisor-teams',
          component: () => import('@/pages/general-supervisor/GeneralSupervisorTeamsPage.vue'),
          meta: { title: 'Équipes', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'planning',
          name: 'general-supervisor-planning',
          component: () => import('@/pages/general-supervisor/GeneralSupervisorPlanningPage.vue'),
          meta: { title: 'Planning', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'sessions',
          name: 'general-supervisor-sessions',
          component: () => import('@/pages/general-supervisor/GeneralSupervisorSessionsPage.vue'),
          meta: { title: 'Sessions', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'periods',
          name: 'general-supervisor-periods',
          component: () => import('@/pages/administrator/PeriodsPage.vue'),
          meta: { title: 'Périodes', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'periods/:periodId',
          name: 'general-supervisor-period-details',
          component: () => import('@/pages/administrator/PeriodDetailsPage.vue'),
          meta: { title: 'Détail de la période', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'checks',
          name: 'general-supervisor-checks',
          component: () => import('@/pages/general-supervisor/GeneralSupervisorChecksPage.vue'),
          meta: { title: 'Contrôles', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'exports',
          name: 'general-supervisor-exports',
          component: () => import('@/pages/general-supervisor/GeneralSupervisorExportsPage.vue'),
          meta: { title: 'Exports', allowedRoles: ['generalSupervisor'], requiredModule: 'TRACKING' },
        },
        {
          path: 'activity',
          name: 'general-supervisor-activity',
          component: () => import('@/pages/AuditLogsPage.vue'),
          meta: { title: 'Journal d’activité', allowedRoles: ['generalSupervisor'] },
        },
        {
          path: 'settings',
          name: 'general-supervisor-settings',
          component: () => import('@/pages/SettingsPage.vue'),
          meta: { title: 'Paramètres', allowedRoles: ['generalSupervisor'] },
        },
      ],
    },
    {
      path: '/unauthorized',
      name: 'unauthorized',
      component: () => import('@/pages/system/UnauthorizedPage.vue'),
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/pages/system/NotFoundPage.vue'),
    },
  ],
})

router.beforeEach((to) => {
  const authStore = useAuthStore()
  const requiresAuth = to.matched.some(
    (record) => record.meta.requiresAuth,
  )

  if (requiresAuth && !authStore.isAuthenticated) {
    return {
      name: 'login',
      query: { redirect: to.fullPath },
    }
  }

  if (
    to.name === 'login' &&
    authStore.isAuthenticated &&
    authStore.activeRole
  ) {
    return {
      name: dashboardRouteByRole[authStore.activeRole],
    }
  }

  const allowedRoles = to.meta.allowedRoles

  if (
    allowedRoles?.length &&
    (!authStore.activeRole ||
      !allowedRoles.includes(authStore.activeRole))
  ) {
    return { name: 'unauthorized' }
  }

  return true
})

export default router
