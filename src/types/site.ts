export type ApiSiteStatus = 'ACTIVE' | 'ARCHIVED'

/** AREA : surface délimitée par un contour. SECTION : tronçon, tracé du départ à l'arrivée (voie, caniveau). */
export type SiteKind = 'AREA' | 'SECTION'

export interface SiteCoordinate {
  latitude: number
  longitude: number
}

export interface SiteResponse {
  id: string
  /** Facultative : un site peut exister sans mission et y être rattaché plus tard. */
  missionId?: string | null
  teamId?: string
  name: string
  address?: string
  locationDescription?: string
  /** Absent des anciennes réponses : le site est alors une surface. */
  kind?: SiteKind
  /** Surface : contour du site, dans l'ordre du tracé. Absent pour un tronçon. */
  area?: SiteCoordinate[]
  /** Tronçon : points du tracé, du départ (premier) à l'arrivée (dernier). Absent pour une surface. */
  path?: SiteCoordinate[]
  /** Tolérance en mètres : autour du contour, ou de chaque côté du tracé. */
  radiusM: number
  managerId?: string
  /** Zone (commune) du site, présente seulement quand elle est posée. */
  zoneId?: string | null
  status: ApiSiteStatus
  qrRotatedAt?: string
  createdAt: string
  updatedAt: string
}

export interface CreateSiteRequest {
  name: string
  address?: string
  locationDescription?: string
  /** AREA par défaut. Ne se modifie plus après la création. */
  kind?: SiteKind
  /** AREA : 3 à 50 points délimitant une surface. */
  area?: SiteCoordinate[]
  /** SECTION : 2 à 200 points, du départ à l'arrivée. */
  path?: SiteCoordinate[]
  toleranceRadius?: number
  responsibleId: string
  missionId?: string
  teamId?: string
  /**
   * Zone (commune), facultative : absente, le site n'a pas de zone. 404 zone inconnue, 409 ZONE_ARCHIVED,
   * 403 DELEGATION_OUT_OF_SCOPE pour un superviseur général qui choisit une zone qui n'est pas la sienne.
   */
  zoneId?: string
}

/**
 * missionId : rattache à une mission un site qui n'en a pas encore.
 * `kind` ne se modifie pas : une surface se redessine avec `area`, un tronçon avec `path`.
 * zoneId : change la zone du site ; on ne peut pas encore la retirer.
 */
export type UpdateSiteRequest = Partial<Omit<CreateSiteRequest, 'kind'>>

export interface SiteListQuery {
  cursor?: string
  limit?: number
  status?: ApiSiteStatus
  missionId?: string
  teamId?: string
  managerId?: string
  zoneId?: string
}

export interface SitePageResponse {
  items: SiteResponse[]
  nextCursor?: string | null
}

export interface SiteQrCodeResponse {
  siteId: string
  /** Image PNG en URI de données. */
  qrCode: string
  rotatedAt: string
}
