import type { CursorPage } from './platform'
import type { SiteListQuery } from './site'

/** Position GeoJSON : longitude puis latitude. */
export type GeoJsonPosition = [number, number]

/** Limites d'une commune, en GeoJSON (longitude, latitude). */
export type CommuneBoundary =
  | { type: 'Polygon'; coordinates: GeoJsonPosition[][] }
  | { type: 'MultiPolygon'; coordinates: GeoJsonPosition[][][] }

/** Référence d'une commune dans l'annuaire OpenStreetMap : seule envoyée à l'API, qui relit les limites elle-même. */
export interface CommuneRef {
  osmType: string
  osmId: number
}

/** Commune d'une zone. `boundary` n'est renvoyé que par GET /zones/{id}, pas par la liste. */
export interface ZoneCommune extends CommuneRef {
  name: string
  /** Nom complet (« Koumassi, Abidjan, Côte d’Ivoire ») : distingue les homonymes. */
  displayName: string
  boundary?: CommuneBoundary
}

/** Résultat de GET /zones/communes?query= (0 à 5). */
export interface CommuneSearchResult extends CommuneRef {
  name: string
  displayName: string
  boundary: CommuneBoundary
}

export interface CommuneSearchResponse {
  items: CommuneSearchResult[]
}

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
  /** Commune cartographiée ; absente pour une zone créée avant les communes (« non cartographiée »). */
  commune?: ZoneCommune | null
  archivedAt?: string | null
  createdAt: string
  updatedAt: string
}

/** POST /zones (ADMIN). Nom unique dans l'entreprise (409 ZONE_NAME_TAKEN). */
export interface CreateZoneRequest {
  name: string
  /** Obligatoire. 422 COMMUNE_NOT_FOUND, 503 GEOCODER_UNAVAILABLE. */
  commune: CommuneRef
  description?: string
  /** Comptes actifs portant le rôle GENERAL_SUPERVISOR (sinon 409 ZONE_SUPERVISOR_INVALID). */
  generalSupervisorUserIds?: string[]
}

/** PATCH /zones/{id} : seuls les champs modifiés. Les superviseurs passent par PUT …/general-supervisors. */
export interface UpdateZoneRequest {
  name?: string
  description?: string | null
  /** Autre commune, ou cartographie d'une zone qui n'en a pas encore. */
  commune?: CommuneRef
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
