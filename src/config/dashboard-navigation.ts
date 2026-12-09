import dashboardIcon from '@/assets/Group 17.svg'
import buildingIcon from '@/assets/building (1).png'
import offerIcon from '@/assets/coin.png'
import type { TenantModule } from '@/types/tenant-module'
import type { NavigationItem, UserRole } from '@/types/roles'

export const dashboardNavigation: NavigationItem[] = [
  {
    title: 'Acceuil',
    routeName: 'dashboard',
    iconSrc: dashboardIcon,
    allowedRoles: ['operator'],
  },
  {
    title: 'Entreprises',
    routeName: 'companies',
    iconSrc: buildingIcon,
    allowedRoles: ['operator'],
  },
  {
    title: 'Offres',
    routeName: 'offers',
    iconSrc: offerIcon,
    allowedRoles: ['operator'],
  },
  {
    title: 'Demandes de démo',
    routeName: 'demo-requests',
    icon: 'mdi-presentation',
    allowedRoles: ['operator'],
  },
  {
    title: 'Banques',
    routeName: 'banks',
    icon: 'mdi-bank-outline',
    allowedRoles: ['operator'],
  },
  {
    title: 'Journal d’audit',
    routeName: 'audit-logs',
    icon: 'mdi-history',
    allowedRoles: ['operator'],
  },
  {
    title: 'Supervision',
    routeName: 'platform-monitoring',
    icon: 'mdi-monitor-dashboard',
    allowedRoles: ['operator'],
    prototypeOnly: true,
  },
  {
    title: 'Acceuil',
    routeName: 'admin-dashboard',
    iconSrc: dashboardIcon,
    allowedRoles: ['administrator'],
  },
  {
    title: 'Employés',
    routeName: 'admin-users',
    icon: 'mdi-account-group-outline',
    allowedRoles: ['administrator'],
  },
  {
    title: 'Équipes',
    routeName: 'admin-teams',
    icon: 'mdi-account-multiple-outline',
    allowedRoles: ['administrator'],
  },
  {
    title: 'Sites',
    routeName: 'admin-sites',
    icon: 'mdi-map-marker-radius-outline',
    allowedRoles: ['administrator'],
  },
  {
    title: 'Missions',
    routeName: 'admin-missions',
    icon: 'mdi-clipboard-text-clock-outline',
    allowedRoles: ['administrator'],
  },
  {
    title: 'Zones',
    routeName: 'admin-zones',
    icon: 'mdi-map-legend',
    allowedRoles: ['administrator'],
    // Zones et suivi en direct (carte de zone) : module optionnel TRACKING.
    requiredModule: 'TRACKING',
  },
  {
    title: 'Contrôles',
    routeName: 'admin-checks',
    icon: 'mdi-account-clock-outline',
    allowedRoles: ['administrator'],
  },
  {
    title: 'Périodes',
    routeName: 'admin-periods',
    icon: 'mdi-calendar-range',
    allowedRoles: ['administrator'],
  },
  {
    title: 'Régularisations',
    routeName: 'admin-adjustments',
    icon: 'mdi-clipboard-edit-outline',
    allowedRoles: ['administrator'],
  },
  {
    title: 'Gestion de Paie',
    routeName: 'admin-payroll',
    icon: 'mdi-cash-multiple',
    allowedRoles: ['administrator'],
    requiredModule: 'PAYROLL',
  },
  {
    title: 'Appareils',
    routeName: 'admin-devices',
    icon: 'mdi-cellphone-link',
    allowedRoles: ['administrator'],
  },
  {
    title: 'QR codes',
    routeName: 'admin-qr-codes',
    icon: 'mdi-qrcode-scan',
    allowedRoles: ['administrator'],
  },
  {
    title: 'Journal d’audit',
    routeName: 'admin-audit-logs',
    icon: 'mdi-history',
    allowedRoles: ['administrator'],
  },
  {
    title: 'Acceuil',
    routeName: 'supervisor-dashboard',
    iconSrc: dashboardIcon,
    allowedRoles: ['supervisor'],
  },
  {
    title: 'Mes missions',
    routeName: 'supervisor-missions',
    icon: 'mdi-clipboard-text-clock-outline',
    allowedRoles: ['supervisor'],
  },
  {
    title: 'Contrôles',
    routeName: 'supervisor-checks',
    icon: 'mdi-account-clock-outline',
    allowedRoles: ['supervisor'],
  },
  {
    title: 'Périodes',
    routeName: 'supervisor-periods',
    icon: 'mdi-calendar-range',
    allowedRoles: ['supervisor'],
  },
  {
    title: 'Régularisations',
    routeName: 'supervisor-adjustments',
    icon: 'mdi-clipboard-edit-outline',
    allowedRoles: ['supervisor'],
  },
  // Superviseur général : tout en lecture seule ; ni Appareils ni Programmes de contrôle.
  {
    title: 'Missions',
    routeName: 'general-supervisor-missions',
    icon: 'mdi-clipboard-text-clock-outline',
    allowedRoles: ['generalSupervisor'],
  },
  {
    title: 'Zones',
    routeName: 'general-supervisor-zones',
    icon: 'mdi-map-legend',
    allowedRoles: ['generalSupervisor'],
  },
  {
    title: 'Sites',
    routeName: 'general-supervisor-sites',
    icon: 'mdi-map-marker-radius-outline',
    allowedRoles: ['generalSupervisor'],
  },
  {
    title: 'Équipes',
    routeName: 'general-supervisor-teams',
    icon: 'mdi-account-multiple-outline',
    allowedRoles: ['generalSupervisor'],
  },
  {
    title: 'Planning',
    routeName: 'general-supervisor-planning',
    icon: 'mdi-calendar-week',
    allowedRoles: ['generalSupervisor'],
  },
  {
    title: 'Sessions',
    routeName: 'general-supervisor-sessions',
    icon: 'mdi-clock-check-outline',
    allowedRoles: ['generalSupervisor'],
  },
  {
    title: 'Périodes',
    routeName: 'general-supervisor-periods',
    icon: 'mdi-calendar-range',
    allowedRoles: ['generalSupervisor'],
  },
  {
    title: 'Contrôles',
    routeName: 'general-supervisor-checks',
    icon: 'mdi-account-clock-outline',
    allowedRoles: ['generalSupervisor'],
  },
  {
    title: 'Exports',
    routeName: 'general-supervisor-exports',
    icon: 'mdi-download-outline',
    allowedRoles: ['generalSupervisor'],
  },
  {
    title: 'Journal d’activité',
    routeName: 'general-supervisor-activity',
    icon: 'mdi-history',
    allowedRoles: ['generalSupervisor'],
  },
]

/**
 * Entrée visible pour ce profil : prototype réservé au mode démo, et module optionnel
 * présent dans la liste `modules` de l'entreprise.
 */
export function isNavigationItemVisible(
  item: NavigationItem,
  role: UserRole,
  context: { mockMode: boolean; hasModule: (module: TenantModule) => boolean },
) {
  return item.allowedRoles.includes(role)
    && (context.mockMode || !item.prototypeOnly)
    && (!item.requiredModule || context.hasModule(item.requiredModule))
}
