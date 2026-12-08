import dashboardIcon from '@/assets/Group 17.svg'
import buildingIcon from '@/assets/building (1).png'
import offerIcon from '@/assets/coin.png'
import type { NavigationItem } from '@/types/roles'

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
    title: 'Gestion de paie',
    routeName: 'admin-payroll',
    icon: 'mdi-cash-multiple',
    allowedRoles: ['administrator'],
  },
  {
    title: 'Régularisations',
    routeName: 'admin-adjustments',
    icon: 'mdi-clipboard-edit-outline',
    allowedRoles: ['administrator'],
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
