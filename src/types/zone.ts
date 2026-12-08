import type { CursorPage } from './platform'
import type { SiteListQuery } from './site'

/** Une zone archivée ne se modifie plus et ne montre plus rien à ses superviseurs généraux. */
export type ApiZoneStatus = 'ACTIVE' | 'ARCHIVED'

/** Regroupement de missions (ex. une commune) suivi par un ou plusieurs superviseurs généraux. */
export interface ZoneResponse {
  id: string
  name: string
  description?: string | null
  status: ApiZoneStatus
  /** Comptes portant le rôle GENERAL_SUPERVISOR désignés sur la zone. */
  generalSupervisorUserIds: string[]
  archivedAt?: string | null
  createdAt: string
  updatedAt: string
}

/** POST /zones (ADMIN). Nom unique dans l'entreprise (409 ZONE_NAME_TAKEN). */
export interface CreateZoneRequest {
  name: string
  description?: string
  /** Comptes actifs portant le rôle GENERAL_SUPERVISOR (sinon 409 ZONE_SUPERVISOR_INVALID). */
  generalSupervisorUserIds?: string[]
}

/** PATCH /zones/{id} : seuls les champs modifiés. Les superviseurs passent par PUT …/general-supervisors. */
export interface UpdateZoneRequest {
  name?: string
  description?: string | null
}

/** PUT /zones/{id}/general-supervisors : la liste complète remplace la précédente. */
export interface SetZoneGeneralSupervisorsRequest {
  userIds: string[]
}

export interface ZoneListQuery {
  cursor?: string
  /** 200 au maximum. */
  limit?: number
  status?: ApiZoneStatus
}

export type ZonePageResponse = CursorPage<ZoneResponse>

/**
 * GET /zones/{id}/sites : sites qui portent eux-mêmes ce zoneId, bornés au périmètre de l'appelant.
 * Zone inconnue : 404 ; une zone archivée reste consultable.
 */
export type ZoneSiteListQuery = Omit<SiteListQuery, 'zoneId'>
