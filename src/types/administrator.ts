import type { SiteKind } from '@/types/site'

export type EnterpriseUserRole = 'administrator' | 'supervisor' | 'generalSupervisor' | 'teamLeader' | 'agent'
export type EnterpriseUserStatus = 'active' | 'invited' | 'disabled'
export type SiteStatus = 'draft' | 'active' | 'inactive'
export type MissionStatus = 'scheduled' | 'ongoing' | 'completed' | 'cancelled'

export interface EnterpriseUser {
  id: string
  employeeNumber: string
  firstName: string
  lastName: string
  email: string
  phone: string
  role: EnterpriseUserRole
  teamId?: string
  status: EnterpriseUserStatus
  createdAt: string
  /** URL signée temporaire (5 min) : relire l'utilisateur pour en obtenir une neuve. */
  photoUrl?: string
  /** RIB ou numéro mobile money (facultatif). */
  accountNumber?: string
  /** Banque du compte, choisie dans GET /banks (facultative). */
  bankId?: string
}

export type EnterpriseUserInput = Omit<EnterpriseUser, 'id' | 'status' | 'createdAt' | 'photoUrl'> & {
  /** Photo de profil, exigée par l'API à la création d'un agent ou d'un chef d'équipe. */
  photo?: File
  password?: string
  /** Mot de passe actuel, exigé par PATCH /users/{id}/password pour en changer. */
  currentPassword?: string
}

export interface Team {
  id: string
  name: string
  leadUserId?: string
  createdAt: string
  updatedAt: string
}

export type TeamInput = { name: string; leadUserId: string }

export interface SitePoint {
  latitude: number
  longitude: number
  address?: string
}

export interface Site {
  id: string
  name: string
  address?: string
  city?: string
  latitude?: string
  longitude?: string
  radiusM?: number
  /** Surface (AREA, par défaut) ou tronçon (SECTION). */
  kind?: SiteKind
  /** Contour d'une surface, ou tracé d'un tronçon du départ à l'arrivée. */
  points?: SitePoint[]
  locationDescription?: string
  missionId?: string
  teamId?: string
  managerId?: string
  /** Zone (commune) du site, facultative. */
  zoneId?: string
  qrCode: string
  /** Image PNG (URI de données) renvoyée à la génération : l'API ne permet pas de la relire. */
  qrImage?: string
  qrRotatedAt?: string
  status: SiteStatus
  createdAt: string
}

export type SiteInput = Omit<Site, 'id' | 'qrCode' | 'qrImage' | 'qrRotatedAt' | 'status' | 'createdAt'>

export interface Mission {
  id: string
  code: string
  title: string
  startAt?: string
  endAt?: string
  supervisorUserId?: string
  zoneId?: string
  status: MissionStatus
  notes: string
  openedAt?: string
  closedAt?: string
  createdAt?: string
  updatedAt?: string
}

export type MissionInput = Pick<Mission, 'title' | 'startAt' | 'endAt' | 'notes'> & { supervisorUserId: string; zoneId?: string | null }
